import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerCampeonato, type Campeonato } from "@/lib/campeonato";
import { casarFotos, notaClube, palavras, type AtletaFonte, type AtletaNosso } from "@/lib/fotosCasamento";
import { chamar } from "@/lib/apiFootball";
import { mesmoTecnico } from "@/lib/tecnicos";
import type { SupabaseClient } from "@supabase/supabase-js";

// Fotos dos atletas. A ESPN (de onde vêm os elencos) só tem foto de uma parte dos jogadores, então as fotos vêm,
// nesta ordem, de:
//   1. fonte própria do campeonato, quando há (Premier League → Fantasy Premier League, grátis e sem limite)
//   2. API-Football (elenco de cada clube, com foto de quase todos; vale para qualquer campeonato que ela cubra).
//      Gasta 1 consulta por clube do limite diário, e só para clubes com atleta sem foto (no máximo 1 vez por semana)
//   3. ESPN, só se a foto existir
// Sem foto em lugar nenhum, a tela mostra o escudo do clube.
// (O Cartola FC era a fonte do Brasileirão, mas a Globo encerrou o jogo em dezembro de 2026.)

const TEMPO = 15_000;

async function json<T>(url: string): Promise<T> {
  const resp = await fetch(url, {
    cache: "no-store",
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (craque-da-rodada)" },
    signal: AbortSignal.timeout(TEMPO),
  });
  if (!resp.ok) throw new Error(`${new URL(url).host} respondeu ${resp.status}`);
  return (await resp.json()) as T;
}

/** A imagem existe? (HEAD; alguns servidores só respondem a GET) */
async function existe(url: string) {
  for (const method of ["HEAD", "GET"]) {
    try {
      const resp = await fetch(url, { method, cache: "no-store", signal: AbortSignal.timeout(TEMPO) });
      if (resp.ok && (resp.headers.get("content-type") ?? "image").startsWith("image")) return true;
      if (resp.status === 404 || resp.status === 403) return false;
    } catch {
      // tenta de novo com GET
    }
  }
  return false;
}

// ------------------------------------------------------------------ fontes por campeonato

type RespFpl = {
  teams: { id: number; name: string; short_name: string }[];
  elements: { code: number; first_name: string; second_name: string; web_name: string; team: number; element_type: number }[];
};
const bootstrapFpl = () => json<RespFpl>("https://fantasy.premierleague.com/api/bootstrap-static/");

async function fonteFantasyPremier(): Promise<AtletaFonte[]> {
  const r = await bootstrapFpl();
  const times = new Map(r.teams.map((t) => [t.id, t]));
  // o endereço das fotos mudou entre temporadas: usa o que responder
  const formatos = [
    (code: number) => `https://resources.premierleague.com/premierleague25/photos/players/110x140/${code}.png`,
    (code: number) => `https://resources.premierleague.com/premierleague/photos/players/250x250/p${code}.png`,
  ];
  const amostra = r.elements.slice(0, 5).map((e) => e.code);
  let formato: ((code: number) => string) | null = null;
  for (const f of formatos) {
    const respostas = await Promise.all(amostra.map((c) => existe(f(c))));
    if (respostas.some(Boolean)) {
      formato = f;
      break;
    }
  }
  if (!formato) throw new Error("as fotos não responderam em nenhum dos endereços conhecidos");
  const foto = formato;
  return r.elements
    .filter((e) => e.element_type !== 5) // 5 = técnico
    .map((e) => {
      const t = times.get(e.team);
      return {
        nomes: [e.web_name, `${e.first_name} ${e.second_name}`],
        clubeNome: t?.name ?? "",
        clubeSigla: t?.short_name,
        foto: foto(e.code),
      };
    });
}

const FONTES: Record<string, { nome: string; buscar: () => Promise<AtletaFonte[]> }> = {
  "eng.1": { nome: "Fantasy Premier League", buscar: fonteFantasyPremier },
};

// ------------------------------------------------------------------ API-Football

// liga da ESPN → liga e país na API-Football
const LIGA_AF: Record<string, { liga: number; pais: string }> = {
  "bra.1": { liga: 71, pais: "Brazil" },
  "eng.1": { liga: 39, pais: "England" },
  "esp.1": { liga: 140, pais: "Spain" },
  "ita.1": { liga: 135, pais: "Italy" },
  "ger.1": { liga: 78, pais: "Germany" },
  "fra.1": { liga: 61, pais: "France" },
  "por.1": { liga: 94, pais: "Portugal" },
  "arg.1": { liga: 128, pais: "Argentina" },
};
// o plano grátis só libera temporadas antigas na lista de times da liga; a busca por nome não depende da temporada
const TEMPORADA_LIVRE_AF = 2024;

type ClubeDb = { id: number; nome: string; sigla: string; af_id: number | null };
type TimeAf = { team: { id: number; name: string; code?: string | null; country?: string | null; national?: boolean } };

// o plano grátis aceita 10 consultas por minuto: uma a cada 6,5 s, e se mesmo assim reclamar, espera 1 minuto
let ultimaAf = 0;
async function chamarAf<T>(db: SupabaseClient, caminho: string, params: Record<string, string | number>): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    // reserva o horário antes de esperar: chamadas ao mesmo tempo (admin e sincronização) ficam em fila
    const horario = Math.max(Date.now(), ultimaAf + 6_500);
    ultimaAf = horario;
    if (horario > Date.now()) await new Promise((r) => setTimeout(r, horario - Date.now()));
    try {
      return await chamar<T>(db, caminho, params);
    } catch (e) {
      if (tentativa === 0 && /too many|rate ?limit|per minute/i.test((e as Error).message)) {
        await new Promise((r) => setTimeout(r, 61_000));
        continue;
      }
      throw e;
    }
  }
}

const esgotou = (e: unknown) => /limite diário/i.test((e as Error).message);

/**
 * Descobre (e salva) o id de cada clube na API-Football. Junta os erros sem parar, a não ser que o limite do dia
 * acabe: aí devolve true na hora, sem gastar mais tentativas.
 */
async function idsAf(db: SupabaseClient, camp: Campeonato, clubes: ClubeDb[], erros: string[]) {
  const af = LIGA_AF[camp.espn_liga];
  const faltam = clubes.filter((c) => !c.af_id);
  if (!af || !faltam.length) return false;
  const escolher = (c: ClubeDb, times: TimeAf[]) => {
    let melhor: TimeAf | undefined;
    let nota = 1;
    for (const t of times) {
      if (t.team.national) continue;
      const n = notaClube(c, { nome: t.team.name, sigla: t.team.code ?? undefined });
      if (n > nota) [melhor, nota] = [t, n];
    }
    return melhor;
  };
  let daLiga: TimeAf[] = [];
  try {
    daLiga = await chamarAf<TimeAf[]>(db, "/teams", { league: af.liga, season: TEMPORADA_LIVRE_AF });
  } catch (e) {
    erros.push(`times da liga: ${(e as Error).message}`);
    if (esgotou(e)) return true;
  }
  for (const c of faltam) {
    let t = escolher(c, daLiga);
    if (!t) {
      // clube que não estava na liga em 2024 (ex.: promovido): busca pela palavra mais longa do nome
      const palavra = [...palavras(c.nome)].sort((a, b) => b.length - a.length)[0];
      if (palavra && palavra.length >= 3) {
        try {
          // a API não aceita search junto com country: filtra o país na resposta
          const achados = await chamarAf<TimeAf[]>(db, "/teams", { search: palavra });
          t = escolher(c, achados.filter((x) => !x.team.country || x.team.country === af.pais));
        } catch (e) {
          erros.push(`${c.nome}: ${(e as Error).message}`);
          if (esgotou(e)) return true;
        }
      }
    }
    if (!t || clubes.some((o) => o.af_id === t.team.id)) continue;
    const { error } = await db.from("clubes").update({ af_id: t.team.id }).eq("id", c.id);
    if (!error) c.af_id = t.team.id;
  }
  return false;
}

/**
 * Elenco (com fotos) dos clubes pedidos, 1 consulta por clube. Um clube que falha não derruba os outros:
 * volta em `falharam`, e os atletas dele são procurados de novo na próxima vez.
 */
async function fonteApiFootball(db: SupabaseClient, camp: Campeonato, clubes: ClubeDb[]) {
  const atletas: AtletaFonte[] = [];
  const falharam = new Set<number>();
  const erros: string[] = [];
  if (!process.env.API_FOOTBALL_KEY || !LIGA_AF[camp.espn_liga] || !clubes.length) return { atletas, falharam, erros };
  if (await idsAf(db, camp, clubes, erros)) {
    for (const c of clubes) falharam.add(c.id);
    return { atletas, falharam, erros };
  }
  for (const c of clubes) {
    if (!c.af_id) {
      falharam.add(c.id);
      erros.push(`${c.nome}: não achei o clube na API-Football`);
      continue;
    }
    try {
      const elenco = await chamarAf<{ players: { name: string; photo?: string | null }[] }[]>(db, "/players/squads", {
        team: c.af_id,
      });
      for (const p of elenco[0]?.players ?? []) {
        if (p.photo) atletas.push({ nomes: [p.name], clubeNome: c.nome, clubeSigla: c.sigla, foto: p.photo });
      }
    } catch (e) {
      falharam.add(c.id);
      erros.push(`${c.nome}: ${(e as Error).message}`);
      // limite do dia acabou: não adianta tentar os outros clubes
      if (esgotou(e)) {
        for (const o of clubes) falharam.add(o.id);
        break;
      }
    }
  }
  return { atletas, falharam, erros };
}

/** Foto da ESPN de um atleta (nem todo atleta tem). */
export const fotoEspn = (espnId: number) => `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png`;

async function emLotes<T>(itens: T[], tamanho: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await Promise.all(itens.slice(i, i + tamanho).map(fn));
}

/**
 * Atualiza a foto dos atletas ativos de um campeonato: fonte própria do campeonato primeiro, ESPN depois.
 * A ESPN de quem não tem foto é conferida de novo no máximo uma vez por semana.
 */
export async function atualizarFotos(campeonatoId: number, forcar = false) {
  const db = createAdminClient();
  const camp = await lerCampeonato(db, campeonatoId);
  const { data, error } = await db
    .from("jogadores")
    .select("id, nome, clube_id, espn_id, foto_url, foto_verificada_em, clubes!inner(nome, sigla)")
    .eq("campeonato_id", camp.id)
    .eq("ativo", true)
    .neq("posicao", "TEC")
    .returns<
      { id: number; nome: string; clube_id: number; espn_id: number | null; foto_url: string | null; foto_verificada_em: string | null; clubes: { nome: string; sigla: string } }[]
    >();
  if (error) throw new Error(/foto_url/.test(error.message) ? "Falta rodar a migração 0027_fotos.sql no Supabase." : error.message);
  const jogadores = data ?? [];

  const nossos = (lista: typeof jogadores): AtletaNosso[] =>
    lista.map((j) => ({ id: j.id, nome: j.nome, clubeNome: j.clubes.nome, clubeSigla: j.clubes.sigla }));
  const SEMANA = 7 * 24 * 3600_000;
  const agora = Date.now();
  // sem foto e não conferido na última semana (ou pedido na hora pelo admin)
  const procurar = (j: (typeof jogadores)[number]) =>
    !j.foto_url && (forcar || !j.foto_verificada_em || agora - new Date(j.foto_verificada_em).getTime() > SEMANA);
  const novas = new Map<number, string>();
  const erros: string[] = [];

  // 1) fonte própria do campeonato
  const fonte = FONTES[camp.espn_liga];
  let daFonte = 0;
  if (fonte) {
    try {
      for (const [id, foto] of casarFotos(nossos(jogadores), await fonte.buscar())) novas.set(id, foto);
      daFonte = novas.size;
    } catch (e) {
      erros.push(`${fonte.nome}: ${(e as Error).message}`);
    }
  }

  // 2) API-Football, só para os clubes com atleta ainda sem foto
  let daApiFootball = 0;
  const falharam = new Set<number>();
  const semFoto = jogadores.filter((j) => !novas.has(j.id) && procurar(j));
  if (semFoto.length) {
    const { data: clubes } = await db.from("clubes").select("id, nome, sigla, af_id").eq("campeonato_id", camp.id).eq("ativo", true);
    const ids = new Set(semFoto.map((j) => j.clube_id));
    const r = await fonteApiFootball(db, camp, ((clubes ?? []) as ClubeDb[]).filter((c) => ids.has(c.id)));
    for (const id of r.falharam) falharam.add(id);
    if (r.erros.length) erros.push(`API-Football: ${r.erros.slice(0, 5).join("; ")}${r.erros.length > 5 ? ` (+${r.erros.length - 5})` : ""}`);
    for (const [id, foto] of casarFotos(nossos(semFoto), r.atletas, nossos(jogadores))) {
      novas.set(id, foto);
      daApiFootball++;
    }
  }
  const erroFonte = erros.length ? erros.join(" · ") : null;
  if (erroFonte) console.warn("[fotos]", erroFonte);

  // 2) ESPN para quem a fonte não tem. Quem já tem foto (de uma leitura anterior) fica com ela; quem não tem
  //    e já foi conferido na ESPN há menos de uma semana não é conferido de novo.
  const conferirEspn = jogadores.filter((j) => !novas.has(j.id) && j.espn_id && procurar(j));
  let daEspn = 0;
  await emLotes(conferirEspn, 12, async (j) => {
    const url = fotoEspn(j.espn_id!);
    if (await existe(url)) {
      novas.set(j.id, url);
      daEspn++;
    }
  });

  // 3) grava só o que mudou
  const quando = new Date().toISOString();
  const mudaram = jogadores.filter((j) => novas.has(j.id) && novas.get(j.id) !== j.foto_url);
  await emLotes(mudaram, 10, async (j) => {
    const { error } = await db.from("jogadores").update({ foto_url: novas.get(j.id), foto_verificada_em: quando }).eq("id", j.id);
    if (error) console.warn("[fotos]", j.id, error.message);
  });
  // quem foi procurado e não tem foto em lugar nenhum: só procura de novo daqui a uma semana
  // (quem é de um clube em que a API-Football falhou fica sem carimbo, para tentar de novo amanhã)
  const semNada = jogadores.filter((j) => procurar(j) && !novas.has(j.id) && !falharam.has(j.clube_id)).map((j) => j.id);
  for (let i = 0; i < semNada.length; i += 200)
    await db.from("jogadores").update({ foto_verificada_em: quando }).in("id", semNada.slice(i, i + 200));
  await db.from("campeonatos").update({ ultima_atualizacao_fotos: quando }).eq("id", camp.id);

  const comFoto = jogadores.filter((j) => novas.get(j.id) ?? j.foto_url).length;
  // técnicos: a ESPN não informa, então o elenco cria "Técnico do Clube" e aqui ele ganha o nome de verdade
  let tecnicos: Awaited<ReturnType<typeof nomearTecnicos>> | { erro: string };
  try {
    tecnicos = await nomearTecnicos(db, camp);
  } catch (e) {
    tecnicos = { erro: (e as Error).message };
  }
  return {
    tecnicos,
    atletas: jogadores.length,
    comFoto,
    daFonte,
    daApiFootball,
    daEspn,
    fonte: fonte?.nome ?? null,
    erroFonte,
  };
}

/** Resumo em uma linha do resultado de atualizarFotos (admin e logs). */
export function resumoFotos(r: Awaited<ReturnType<typeof atualizarFotos>>) {
  const partes = [
    r.fonte ? `${r.daFonte} pela ${r.fonte}` : null,
    r.daApiFootball ? `${r.daApiFootball} novas pela API-Football` : null,
    `${r.daEspn} novas pela ESPN`,
  ].filter(Boolean);
  const t = r.tecnicos;
  const tec =
    "erro" in t
      ? `; técnicos: falhou ${t.erro}`
      : `; técnicos: ${t.comNome} de ${t.total} com nome` +
        (t.nomeados ? ` (${t.nomeados} atualizados)` : "") +
        (t.vagos ? `, ${t.vagos} clubes ficaram sem técnico` : "") +
        (t.erros.length ? `, falhou ${t.erros.slice(0, 3).join("; ")}` : "");
  return `${r.comFoto} de ${r.atletas} atletas com foto (${partes.join(", ")})` + (r.erroFonte ? `; falhou ${r.erroFonte}` : "") + tec;
}

// ------------------------------------------------------------------ técnicos

/** Nome provisório que o elenco da ESPN dá ao técnico ("Técnico do Flamengo"). */
export const nomeProvisorioTecnico = (nome: string) => /^t[ée]cnico d[oae]s? /i.test(nome.trim());

type TecnicoFonte = { nome: string; foto: string | null };

/** Técnicos da Premier League pela Fantasy Premier League (element_type 5), com a foto quando existe. */
async function tecnicosFantasyPremier(clubes: { id: number; nome: string; sigla: string }[]) {
  const r = await bootstrapFpl();
  const saida = new Map<number, TecnicoFonte>();
  for (const e of r.elements.filter((x) => x.element_type === 5)) {
    const t = r.teams.find((x) => x.id === e.team);
    if (!t) continue;
    let melhor: (typeof clubes)[number] | undefined;
    let nota = 1;
    for (const c of clubes) {
      const n = notaClube(c, { nome: t.name, sigla: t.short_name });
      if (n > nota) [melhor, nota] = [c, n];
    }
    if (!melhor || saida.has(melhor.id)) continue;
    const foto = `https://resources.premierleague.com/premierleague25/photos/players/110x140/${e.code}.png`;
    const nome = `${e.first_name} ${e.second_name}`.trim() || e.web_name;
    saida.set(melhor.id, { nome, foto: (await existe(foto)) ? foto : null });
  }
  return saida;
}

type CoachAf = {
  name?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  photo?: string | null;
  career?: { team: { id: number }; start?: string | null; end?: string | null }[];
};

/** Técnico atual de um clube na API-Football (1 consulta): quem tem passagem em aberto no clube. */
async function tecnicoApiFootball(db: SupabaseClient, afId: number): Promise<TecnicoFonte | null> {
  const lista = await chamarAf<CoachAf[]>(db, "/coachs", { team: afId });
  const atuais = lista
    .map((c) => ({ c, passagem: (c.career ?? []).find((p) => p.team?.id === afId && !p.end) }))
    .filter((x) => x.passagem)
    .sort((a, b) => String(b.passagem!.start ?? "").localeCompare(String(a.passagem!.start ?? "")));
  const c = atuais[0]?.c;
  if (!c) return null;
  const nome = c.name?.trim() || [c.firstname, c.lastname].filter(Boolean).join(" ");
  return nome ? { nome, foto: c.photo ?? null } : null;
}

type TecnicoNosso = {
  id: number;
  nome: string;
  foto_url: string | null;
  foto_verificada_em: string | null;
  clube_id: number;
  clubes: ClubeDb;
  /** nome errado ou antigo que a fonte ainda devolve (ver migração 0047) */
  tecnico_ignorar?: string | null;
};

/** Trocou de técnico: a data e os jogos eram do anterior. O admin informa a estreia do novo em Jogadores. */
const semData = (t: TecnicoNosso) => ("tecnico_ignorar" in t ? { tecnico_desde: null, tecnico_ignorar: null, jogos: 0 } : {});

/**
 * Dá o nome de verdade aos técnicos (a ESPN não informa técnico). Premier League: Fantasy Premier League (grátis,
 * toda vez). Os outros (e quem a Fantasy não trouxer): API-Football, 1 consulta por clube, para técnico ainda sem
 * nome ou conferido há mais de 3 dias (para pegar troca de técnico). O registro é a vaga de técnico do clube: troca
 * de técnico só muda o nome e a foto, então escalações e pontos continuam valendo. Clube que a fonte diz estar sem
 * técnico (demitido, ninguém no lugar ainda) volta para "Técnico do Clube", sem o nome de quem saiu.
 */
export async function nomearTecnicos(db: SupabaseClient, camp: Campeonato) {
  const { data, error } = await db
    .from("jogadores")
    .select("*, clubes!inner(id, nome, sigla, af_id)")
    .eq("campeonato_id", camp.id)
    .eq("ativo", true)
    .eq("posicao", "TEC")
    .returns<TecnicoNosso[]>();
  if (error) throw new Error(error.message);
  const tecnicos = data ?? [];
  const achados = new Map<number, TecnicoFonte>();
  const erros: string[] = [];
  const conferidos = new Set<number>();

  if (camp.espn_liga === "eng.1") {
    try {
      for (const [clubeId, t] of await tecnicosFantasyPremier(tecnicos.map((t) => t.clubes))) achados.set(clubeId, t);
    } catch (e) {
      erros.push(`Fantasy Premier League: ${(e as Error).message}`);
    }
  }

  const DIA = 24 * 3600_000;
  const desde = (t: TecnicoNosso) => (t.foto_verificada_em ? Date.now() - new Date(t.foto_verificada_em).getTime() : Infinity);
  // com nome: confere a cada 3 dias. Sem nome: sempre que der (o limite da API-Football pode ter acabado), mas o
  // clube que a fonte confirmou estar sem técnico só é conferido de novo no dia seguinte
  const pendentes = tecnicos.filter(
    (t) => !achados.has(t.clube_id) && desde(t) > (nomeProvisorioTecnico(t.nome) ? DIA : 3 * DIA),
  );
  if (pendentes.length && process.env.API_FOOTBALL_KEY && LIGA_AF[camp.espn_liga]) {
    const errosAf: string[] = [];
    const acabou = await idsAf(
      db,
      camp,
      pendentes.map((t) => t.clubes),
      errosAf,
    );
    erros.push(...errosAf.map((e) => `API-Football: ${e}`));
    if (!acabou) {
      for (const t of pendentes) {
        if (!t.clubes.af_id) continue;
        try {
          const achado = await tecnicoApiFootball(db, t.clubes.af_id);
          conferidos.add(t.id);
          if (achado) achados.set(t.clube_id, achado);
        } catch (e) {
          erros.push(`API-Football ${t.clubes.nome}: ${(e as Error).message}`);
          if (esgotou(e)) break;
        }
      }
    }
  }

  const quando = new Date().toISOString();
  let nomeados = 0;
  let vagos = 0;
  for (const t of tecnicos) {
    const achado = achados.get(t.clube_id);
    // nome conferido à mão: a fonte ainda traz o antigo (ou ninguém), então fica o nosso
    if (t.tecnico_ignorar && (achado ? mesmoTecnico(achado.nome, t.tecnico_ignorar) : conferidos.has(t.id))) {
      const { error: e } = await db.from("jogadores").update({ foto_verificada_em: quando }).eq("id", t.id);
      if (e) erros.push(`${t.clubes.nome}: ${e.message}`);
      continue;
    }
    if (!achado) {
      if (!conferidos.has(t.id)) continue;
      // conferido e o clube está sem técnico: quem saiu não fica no nome (volta o provisório, sem foto)
      const vago = nomeProvisorioTecnico(t.nome) ? null : `Técnico do ${t.clubes.nome}`;
      const { error: e } = await db
        .from("jogadores")
        .update(vago ? { nome: vago, foto_url: null, foto_verificada_em: quando, ...semData(t) } : { foto_verificada_em: quando })
        .eq("id", t.id);
      if (e) erros.push(`${t.clubes.nome}: ${e.message}`);
      else if (vago) {
        t.nome = vago;
        vagos++;
      }
      continue;
    }
    const mudou = !mesmoTecnico(achado.nome, t.nome);
    const nome = mudou ? achado.nome : t.nome;
    // mesmo técnico: fica com a foto já gravada (pode ser a cópia no nosso Storage)
    const foto = mudou ? achado.foto : (t.foto_url ?? achado.foto);
    const { error: e } = await db.from("jogadores").update({ nome, foto_url: foto, foto_verificada_em: quando, ...(mudou ? semData(t) : {}) }).eq("id", t.id);
    if (e) {
      erros.push(`${t.clubes.nome}: ${e.message}`);
    } else {
      if (mudou) nomeados++;
      t.nome = nome;
    }
  }
  return {
    total: tecnicos.length,
    comNome: tecnicos.filter((t) => !nomeProvisorioTecnico(t.nome)).length,
    nomeados,
    vagos,
    erros,
  };
}


// ------------------------------------------------------------------ cópia no nosso Storage

/** Fotos copiadas para o nosso Storage: as da API-Football (o servidor dela limita quantas o navegador carrega). */
const COPIAR_DE = "https://media.api-sports.io/";
const BUCKET = "fotos";

/**
 * Baixa, devagar, as fotos que ainda apontam para a API-Football e grava no bucket `fotos` do Supabase,
 * trocando o foto_url para o endereço do nosso Storage. Roda em toda sincronização, com poucas fotos por vez;
 * se o servidor de imagens reclamar (429), para e continua na próxima.
 */
export async function copiarFotos(campeonatoId: number, limite = 40) {
  const db = createAdminClient();
  const { data } = await db
    .from("jogadores")
    .select("id, foto_url")
    .eq("campeonato_id", campeonatoId)
    .like("foto_url", `${COPIAR_DE}%`)
    .limit(limite);
  const pendentes = (data ?? []) as { id: number; foto_url: string }[];
  let copiadas = 0;
  let semFoto = 0;
  let parou: string | null = null;
  for (const j of pendentes) {
    if (copiadas + semFoto > 0) await new Promise((r) => setTimeout(r, 1_000));
    let resp: Response;
    try {
      resp = await fetch(j.foto_url, { cache: "no-store", signal: AbortSignal.timeout(TEMPO) });
    } catch (e) {
      parou = (e as Error).message;
      break;
    }
    if (resp.status === 404) {
      // a foto não existe mais: fica sem, e a tela mostra o escudo
      await db.from("jogadores").update({ foto_url: null }).eq("id", j.id);
      semFoto++;
      continue;
    }
    if (!resp.ok || !(resp.headers.get("content-type") ?? "").startsWith("image")) {
      parou = `imagens responderam ${resp.status}`;
      break;
    }
    const tipo = resp.headers.get("content-type") ?? "image/png";
    const nome = new URL(j.foto_url).pathname.replace(/^\/+/, "").replace(/[^a-zA-Z0-9._/-]/g, "_");
    const caminho = `af/${nome}`;
    const { error } = await db.storage
      .from(BUCKET)
      .upload(caminho, await resp.arrayBuffer(), { contentType: tipo, upsert: true, cacheControl: "31536000" });
    if (error) {
      parou = /bucket/i.test(error.message) ? "Falta rodar a migração 0032_fotos_storage.sql no Supabase." : error.message;
      break;
    }
    const url = db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
    await db.from("jogadores").update({ foto_url: url }).eq("id", j.id);
    copiadas++;
  }
  return { pendentes: pendentes.length, copiadas, semFoto, parou };
}
