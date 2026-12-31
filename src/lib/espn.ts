import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Posicao } from "@/lib/futebol";
import { lerCampeonato, temporadaEfetiva, type Campeonato } from "@/lib/campeonato";
import { jogosDesde } from "@/lib/tecnicos";

// ESPN (site.api.espn.com): gratuita, sem chave e sem limite diário conhecido.
// Não é uma API oficial, então tudo aqui é defensivo: se algo mudar, cai na API-Football.
// O host "site.api" bloqueia (403) IPs de servidores; o "site.web.api" responde igual e libera.
const HOSTS = ["https://site.web.api.espn.com", "https://site.api.espn.com"];
/** Caminho da API de um campeonato na ESPN (ex.: bra.1, eng.1). */
const baseDa = (liga: string) => `/apis/site/v2/sports/soccer/${liga}`;

export class ErroEspn extends Error {}

type TimeEspn = {
  id: string;
  abbreviation?: string;
  displayName?: string;
  shortDisplayName?: string;
  name?: string;
  location?: string;
  logos?: { href: string }[];
};

type Evento = {
  id: string;
  date: string;
  season?: { year?: number };
  competitions: {
    status: { type: { name: string; completed: boolean; state: string } };
    competitors: { homeAway: "home" | "away"; score?: string; team: TimeEspn }[];
  }[];
};

type Estatistica = { name: string; value: number };
type Lance = { clock?: { displayValue?: string }; substitution?: boolean; redCard?: boolean };
type Atleta = {
  starter: boolean;
  subbedIn?: boolean;
  subbedOut?: boolean;
  athlete: { id: string; displayName: string; shortName?: string; fullName?: string };
  position?: { abbreviation?: string; name?: string };
  stats?: Estatistica[];
  plays?: Lance[];
};
type Resumo = {
  rosters?: { homeAway: "home" | "away"; team: { id: string }; roster: Atleta[] }[];
  keyEvents?: { type: { text: string }; team?: { id: string }; participants?: { athlete: { id: string } }[] }[];
  header?: { competitions?: { status?: { type?: { completed?: boolean } } }[] };
};

// status em que o jogo não acontece nesta rodada (adiado, cancelado...) e não segura a pontuação
const FORA_DA_RODADA = ["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_ABANDONED", "STATUS_FORFEIT", "STATUS_SUSPENDED"];

async function get<T>(caminho: string, base: string): Promise<T> {
  let ultimo: unknown;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    for (const host of HOSTS) {
      try {
        const resp = await fetch(`${host}${base}${caminho}`, { cache: "no-store", headers: { accept: "application/json" } });
        if (!resp.ok) throw new ErroEspn(`ESPN respondeu ${resp.status} em ${caminho.split("?")[0]}.`);
        return (await resp.json()) as T;
      } catch (e) {
        ultimo = e;
      }
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw ultimo instanceof ErroEspn ? ultimo : new ErroEspn(`Não consegui falar com a ESPN: ${(ultimo as Error)?.message}`);
}

type Contexto = { db: SupabaseClient; camp: Campeonato; temporada: number; preco: number; base: string };

async function contexto(campeonatoId: number): Promise<Contexto> {
  const db = createAdminClient();
  const { data: config, error } = await db.from("configuracao").select("*").eq("id", 1).single();
  if (error || !config) throw new ErroEspn(`Não consegui ler a configuração do jogo: ${error?.message ?? "vazia"}`);
  const camp = await lerCampeonato(db, campeonatoId);
  return { db, camp, temporada: temporadaEfetiva(camp), preco: Number(config.preco_inicial ?? 5), base: baseDa(camp.espn_liga) };
}

// ------------------------------------------------------------------ clubes

function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// palavras que não ajudam a identificar o clube
const GENERICAS = new Set(["fc", "ec", "sc", "se", "cr", "ca", "cf", "ac", "rb", "clube", "esporte", "futebol", "de", "da", "do", "regatas", "sport", "club", "fbpa"]);
function palavras(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !GENERICAS.has(p));
}

type Clube = { id: number; nome: string; sigla: string; espn_id: number | null };

function parecido(c: Clube, t: TimeEspn) {
  const nomes = [t.displayName, t.shortDisplayName, t.name, t.location].filter(Boolean) as string[];
  if (nomes.some((n) => normalizar(n) === normalizar(c.nome))) return 3;
  const nossas = palavras(c.nome);
  if (nossas.length && nomes.some((n) => nossas.every((p) => palavras(n).includes(p)))) return 2;
  if (t.abbreviation && t.abbreviation.toUpperCase() === c.sigla.toUpperCase()) return 1;
  return 0;
}

const SIGLA_AJUSTE: Record<string, string> = { BRA: "RBB", REMO: "REM" };

function parecidoNome(a: Clube, b: Clube) {
  const pa = palavras(a.nome);
  const pb = palavras(b.nome);
  return normalizar(a.nome) === normalizar(b.nome) || pa.some((p) => pb.includes(p));
}

/**
 * Liga nossos clubes aos times da ESPN: pelo id já salvo, depois pelo nome, depois pela sigla.
 * Quem sobrar é descoberto pelos jogos (o adversário de um clube já ligado, no mesmo horário).
 */
async function mapearClubes(ctx: Contexto, eventos: Evento[]) {
  const { db, camp } = ctx;
  const { data, error } = await db
    .from("clubes")
    .select("id, nome, sigla, espn_id")
    .eq("teste", false)
    .eq("campeonato_id", camp.id);
  if (error) {
    throw new ErroEspn(
      /espn_id/.test(error.message) ? "Falta rodar a migração 0013_espn.sql no Supabase." : error.message,
    );
  }
  const clubes = (data ?? []) as Clube[];
  const times = new Map<string, TimeEspn>();
  for (const e of eventos) for (const c of e.competitions[0]?.competitors ?? []) times.set(c.team.id, c.team);

  const { data: partidas } = await db
    .from("partidas")
    .select("mandante_id, visitante_id, data_hora")
    .eq("campeonato_id", camp.id);
  const noCalendario = new Set((partidas ?? []).flatMap((p) => [p.mandante_id, p.visitante_id]));

  const porEspn = new Map<number, number>(); // id ESPN → nosso clube
  for (const c of clubes) {
    // um clube fora do calendário não segura o id da ESPN se houver um igual no calendário
    if (c.espn_id && (noCalendario.has(c.id) || !clubes.some((o) => o.id !== c.id && noCalendario.has(o.id) && parecidoNome(o, c))))
      porEspn.set(c.espn_id, c.id);
  }
  const livres = () => clubes.filter((c) => ![...porEspn.values()].includes(c.id));

  for (let nivel = 3; nivel >= 1; nivel--) {
    for (const t of times.values()) {
      if (porEspn.has(Number(t.id))) continue;
      let candidatos = livres().filter((c) => parecido(c, t) === nivel);
      // nome repetido (ex.: clube criado por outra fonte): fica o que está no calendário
      if (candidatos.length > 1) candidatos = candidatos.filter((c) => noCalendario.has(c.id));
      if (candidatos.length === 1) porEspn.set(Number(t.id), candidatos[0].id);
    }
  }

  // pelos jogos: se um lado já está ligado, o outro é o adversário no mesmo jogo do nosso calendário
  for (let volta = 0; volta < 3; volta++) {
    for (const e of eventos) {
      const comp = e.competitions[0];
      const casa = comp?.competitors.find((c) => c.homeAway === "home")?.team;
      const fora = comp?.competitors.find((c) => c.homeAway === "away")?.team;
      if (!casa || !fora) continue;
      const mc = porEspn.get(Number(casa.id));
      const mf = porEspn.get(Number(fora.id));
      if ((mc && mf) || (!mc && !mf)) continue;
      const quando = new Date(e.date).getTime();
      const jogo = (partidas ?? []).find(
        (p) =>
          p.data_hora &&
          Math.abs(new Date(p.data_hora).getTime() - quando) < 6 * 3600_000 &&
          (mc ? p.mandante_id === mc : p.visitante_id === mf),
      );
      if (!jogo) continue;
      const outro = mc ? jogo.visitante_id : jogo.mandante_id;
      if (outro && livres().some((c) => c.id === outro)) porEspn.set(Number(mc ? fora.id : casa.id), outro);
    }
  }

  // siglas oficiais (as da ESPN, com os ajustes de costume no Brasil)
  for (const [espn, id] of porEspn) {
    const time = times.get(String(espn));
    const clube = clubes.find((c) => c.id === id);
    const sigla = time?.abbreviation ? (SIGLA_AJUSTE[time.abbreviation] ?? time.abbreviation).toUpperCase() : null;
    if (!clube || !sigla || clube.sigla === sigla) continue;
    const dono = clubes.find((c) => c.sigla === sigla);
    if (dono) {
      dono.sigla = `${sigla}${dono.id}`;
      await db.from("clubes").update({ sigla: dono.sigla }).eq("id", dono.id);
    }
    const { error } = await db.from("clubes").update({ sigla }).eq("id", id);
    if (!error) clube.sigla = sigla;
  }

  for (const [espn, id] of porEspn) {
    const clube = clubes.find((c) => c.id === id);
    if (clube && clube.espn_id !== espn) {
      // solta o id de quem estiver com ele (ex.: clube rebaixado) antes de gravar
      await db.from("clubes").update({ espn_id: null }).eq("campeonato_id", camp.id).eq("espn_id", espn).neq("id", id);
      await db.from("clubes").update({ espn_id: espn }).eq("id", id);
    }
  }
  return porEspn;
}

/**
 * Todos os jogos de uma temporada na ESPN. A ESPN não aceita mais intervalo de datas no /scoreboard (responde 400),
 * só o ano: no Brasileirão basta o ano da temporada; no europeu (agosto a maio) junta os 2 anos e fica com os jogos
 * da temporada pedida (o ano de 2026 traz o fim de 2025-26 e o começo de 2026-27).
 */
async function eventosDaTemporada(base: string, viradaAno: boolean, temporada: number) {
  if (!viradaAno) {
    const r = await get<{ events?: Evento[] }>(`/scoreboard?dates=${temporada}&limit=500`, base);
    return r.events ?? [];
  }
  const [a, b] = await Promise.all(
    [temporada, temporada + 1].map((ano) => get<{ events?: Evento[] }>(`/scoreboard?dates=${ano}&limit=500`, base)),
  );
  const inicio = Date.parse(`${temporada}-07-01T00:00:00Z`);
  const fim = Date.parse(`${temporada + 1}-07-01T00:00:00Z`);
  const vistos = new Set<string>();
  return [...(a.events ?? []), ...(b.events ?? [])].filter((e) => {
    if (vistos.has(e.id)) return false;
    vistos.add(e.id);
    if (e.season?.year != null) return e.season.year === temporada;
    const t = Date.parse(e.date);
    return t >= inicio && t < fim;
  });
}

/** Todos os jogos da temporada do campeonato na ESPN. */
async function jogosDaTemporada(ctx: Contexto) {
  const eventos = await eventosDaTemporada(ctx.base, ctx.camp.virada_ano, ctx.temporada);
  if (!eventos.length) throw new ErroEspn(`A ESPN não tem jogos de ${ctx.camp.nome} ${ctx.temporada}.`);
  return eventos;
}

// ------------------------------------------------------------------ posições e minutos

function posicaoEmCampo(abrev?: string, nome?: string): Posicao | null {
  const a = (abrev ?? "").toUpperCase();
  const n = (nome ?? "").toLowerCase();
  if (!a || a === "SUB") return null;
  if (a === "G" || n.includes("goalkeeper")) return "GOL";
  if (/^(LB|RB|LWB|RWB)/.test(a) || n.includes("back")) return "LAT";
  if (a.startsWith("CD") || a === "D" || n.includes("defender")) return "ZAG";
  if (/(^|-)(F|CF|LF|RF|ST)(-|$)/.test(a) || n.includes("forward") || n.includes("striker")) return "ATA";
  return "MEI";
}

const POSICAO_ELENCO: Record<string, Posicao> = { G: "GOL", D: "ZAG", M: "MEI", F: "ATA" };

function minuto(l?: Lance) {
  const m = parseInt(l?.clock?.displayValue ?? "", 10);
  return Number.isFinite(m) ? m : null;
}

/** Minutos em campo a partir da escalação, substituições e expulsão. */
function minutosJogados(a: Atleta) {
  const subs = (a.plays ?? []).filter((p) => p.substitution).map(minuto).filter((m): m is number => m !== null);
  const vermelho = minuto((a.plays ?? []).find((p) => p.redCard));
  let entrou: number | null = a.starter ? 0 : null;
  if (!a.starter && a.subbedIn) entrou = subs[0] ?? 75;
  if (entrou === null) return 0;
  let saiu = 90;
  if (a.subbedOut) saiu = (a.starter ? subs[0] : subs[1]) ?? 90;
  if (vermelho !== null) saiu = Math.min(saiu, vermelho);
  return Math.max(saiu - entrou, 1);
}

// ------------------------------------------------------------------ jogadores

type JogadorDb = { id: number; nome: string; clube_id: number; posicao: string; espn_id: number | null; ativo: boolean };

/** Chaves de nome: completo e "inicial + sobrenome" (ex.: "Agustín Giay" e "A. Giay" viram "agiay"). */
function chavesNome(nome: string) {
  const partes = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const chaves = [partes.join("")];
  if (partes.length > 1) chaves.push(`${partes[0][0]}${partes[partes.length - 1]}`);
  return chaves;
}

/**
 * Acha o jogador da ESPN no nosso banco. Procura pelo id da ESPN e pelo nome no clube
 * Se achar os dois e forem registros diferentes,
 * junta o duplicado no original, levando scouts e escalações.
 */
class IndiceJogadores {
  private lista: JogadorDb[];
  constructor(
    private db: SupabaseClient,
    jogadores: JogadorDb[],
  ) {
    this.lista = jogadores;
  }

  private porNome(clubeId: number, nomes: string[], espnId: number) {
    const chaves = new Set(nomes.flatMap(chavesNome));
    for (const clube of [clubeId]) {
      const achados = this.lista.filter(
        (j) =>
          j.clube_id === clube &&
          // sem vínculo e fora do mercado é a sobra de uma fusão que não deu para apagar: não serve
          (j.espn_id === null ? j.ativo : j.espn_id === espnId) &&
          chavesNome(j.nome).some((k) => chaves.has(k)),
      );
      // nome completo bate primeiro; abreviação só vale se for única
      const exato = achados.find((j) => chavesNome(j.nome)[0] === chavesNome(nomes[0])[0]);
      if (exato) return exato;
      if (achados.length === 1) return achados[0];
    }
    return undefined;
  }

  async achar(clubeId: number, espnId: number, nomes: string[]) {
    const porId = this.lista.find((j) => j.espn_id === espnId);
    const porNome = this.porNome(clubeId, nomes.filter(Boolean), espnId);
    let jogador = porNome ?? porId;
    if (!jogador) return undefined;

    if (porNome && porId && porNome.id !== porId.id) {
      await this.fundir(porNome, porId);
    }
    const mudanca: Record<string, unknown> = {};
    if (jogador.espn_id !== espnId) mudanca.espn_id = espnId;
    if (jogador.clube_id !== clubeId) mudanca.clube_id = clubeId; // transferência
    if (Object.keys(mudanca).length) {
      const { error } = await this.db.from("jogadores").update(mudanca).eq("id", jogador.id);
      if (!error) jogador = Object.assign(jogador, mudanca);
    }
    return jogador;
  }

  /** Quem estava fora do mercado quando o índice foi lido. */
  inativos() {
    return this.lista.filter((j) => !j.ativo).map((j) => j.id);
  }

  adicionar(j: JogadorDb) {
    this.lista.push(j);
  }

  /** Junta o registro duplicado no original e apaga o duplicado. */
  private async fundir(original: JogadorDb, dup: JogadorDb) {
    const db = this.db;
    const { data: rodadasOrig } = await db.from("scouts").select("rodada").eq("jogador_id", original.id);
    const ocupadas = (rodadasOrig ?? []).map((r) => r.rodada as number);
    if (ocupadas.length) await db.from("scouts").delete().eq("jogador_id", dup.id).in("rodada", ocupadas);
    await db.from("scouts").update({ jogador_id: original.id }).eq("jogador_id", dup.id);
    await db.from("escalacoes").update({ capitao_id: original.id }).eq("capitao_id", dup.id);
    await db.from("escalacao_jogadores").update({ jogador_id: original.id }).eq("jogador_id", dup.id);
    const { error } = await db.from("jogadores").delete().eq("id", dup.id);
    if (error) {
      // se não deu para apagar (ex.: escalado duas vezes no mesmo time), só solta o vínculo
      await db.from("jogadores").update({ espn_id: null, ativo: false }).eq("id", dup.id);
    }
    this.lista = this.lista.filter((j) => j.id !== dup.id);
  }
}

async function indiceJogadores(ctx: Contexto) {
  const { db } = ctx;
  const { data: jogadores } = await db
    .from("jogadores")
    .select("id, nome, clube_id, posicao, espn_id, ativo")
    .eq("teste", false)
    .eq("campeonato_id", ctx.camp.id)
    .range(0, 9999);
  return new IndiceJogadores(db, (jogadores ?? []) as JogadorDb[]);
}

// ------------------------------------------------------------------ scouts

/** Jogos da ESPN que correspondem às partidas de uma rodada (mesmo mandante e visitante, data mais próxima). */
async function eventosDaRodada(ctx: Contexto, rodada: number) {
  const { data: partidas } = await ctx.db
    .from("partidas")
    .select("mandante_id, visitante_id, data_hora, status")
    .eq("campeonato_id", ctx.camp.id)
    .eq("rodada", rodada);
  if (!partidas?.length) return { daRodada: [] as Evento[], pendentes: 0, porEspn: new Map<number, number>(), aoVivo: [] as Evento[] };

  const eventos = await jogosDaTemporada(ctx);
  const porEspn = await mapearClubes(ctx, eventos);
  const espnDoClube = new Map([...porEspn].map(([espn, id]) => [id, espn]));

  // acha o jogo da ESPN de cada partida da rodada (mesmo mandante e visitante, data mais próxima)
  const daRodada: Evento[] = [];
  const aoVivo: Evento[] = [];
  let pendentes = 0;
  for (const p of partidas) {
    const casa = espnDoClube.get(p.mandante_id);
    const fora = espnDoClube.get(p.visitante_id);
    const candidatos = eventos.filter((e) => {
      const cs = e.competitions[0]?.competitors ?? [];
      return (
        Number(cs.find((c) => c.homeAway === "home")?.team.id) === casa &&
        Number(cs.find((c) => c.homeAway === "away")?.team.id) === fora
      );
    });
    const alvo = p.data_hora ? new Date(p.data_hora).getTime() : 0;
    const evento = candidatos.sort(
      (a, b) => Math.abs(new Date(a.date).getTime() - alvo) - Math.abs(new Date(b.date).getTime() - alvo),
    )[0];
    const status = evento?.competitions[0]?.status.type;
    if (evento && status?.completed && !FORA_DA_RODADA.includes(status.name)) daRodada.push(evento);
    else if (!FORA_DA_RODADA.includes(status?.name ?? "") && !["POSTPONED", "CANCELLED", "SUSPENDED"].includes(p.status)) {
      pendentes++;
      // jogo rolando (ou no intervalo): a ESPN já traz os números parciais de cada atleta
      if (evento && status?.state === "in") aoVivo.push(evento);
    }
  }
  return { daRodada, pendentes, porEspn, aoVivo };
}

/**
 * Busca os scouts dos jogos encerrados de uma rodada na ESPN.
 * Custa 1 consulta pelo calendário + 1 por jogo, sem limite diário.
 */
export async function buscarScoutsRodadaEspn(campeonatoId: number, rodada: number) {
  const ctx = await contexto(campeonatoId);
  const { db, preco } = ctx;

  const { daRodada: encerrados, pendentes, porEspn, aoVivo } = await eventosDaRodada(ctx, rodada);
  // jogos encerrados e, para as parciais, os que estão rolando agora
  const daRodada = [...encerrados, ...aoVivo];
  if (daRodada.length === 0) return { jogos: 0, jogadores: 0, pendentes, aoVivo: 0 };

  const indice = await indiceJogadores(ctx);

  const linhas = new Map<number, { rodada: number; jogador_id: number; titular: boolean; api: Record<string, number> }>();

  for (const evento of daRodada) {
    const resumo = await get<Resumo>(`/summary?event=${evento.id}`, ctx.base);
    const encerrado = encerrados.includes(evento);
    const placar = new Map(
      evento.competitions[0].competitors.map((c) => [Number(c.team.id), Number(c.score ?? 0)]),
    );
    const timesDoJogo = [...placar.keys()];

    // pênaltis perdidos e defendidos aparecem nos lances do jogo
    const perdeu = new Map<string, number>();
    const defendeuContra = new Map<number, number>(); // time que teve o pênalti defendido
    for (const k of resumo.keyEvents ?? []) {
      const tipo = k.type.text.toLowerCase();
      if (!tipo.startsWith("penalty") || tipo.includes("scored")) continue;
      const batedor = k.participants?.[0]?.athlete.id;
      if (batedor) perdeu.set(batedor, (perdeu.get(batedor) ?? 0) + 1);
      if (tipo.includes("saved") && k.team?.id) {
        defendeuContra.set(Number(k.team.id), (defendeuContra.get(Number(k.team.id)) ?? 0) + 1);
      }
    }

    for (const equipe of resumo.rosters ?? []) {
      const timeId = Number(equipe.team.id);
      const clubeId = porEspn.get(timeId);
      if (!clubeId) continue;
      const adversario = timesDoJogo.find((t) => t !== timeId) ?? 0;
      const sofridos = placar.get(adversario) ?? 0;
      const penaltisDefendidos = defendeuContra.get(adversario) ?? 0;
      // goleiro que estava em campo (o titular, ou quem entrou no lugar dele)
      const goleiroEmCampo = equipe.roster
        .filter((a) => minutosJogados(a) > 0 && posicaoEmCampo(a.position?.abbreviation, a.position?.name) === "GOL")
        .sort((a, b) => minutosJogados(b) - minutosJogados(a))[0]?.athlete.id;

      for (const a of equipe.roster) {
        const minutos = minutosJogados(a);
        if (minutos <= 0) continue;
        const espnId = Number(a.athlete.id);
        const emCampo = posicaoEmCampo(a.position?.abbreviation, a.position?.name);

        let jogador = await indice.achar(clubeId, espnId, [
          a.athlete.displayName,
          a.athlete.fullName ?? "",
          a.athlete.shortName ?? "",
        ]);
        if (!jogador) {
          // jogador novo (ex.: contratado no meio do campeonato): entra no mercado com o preço inicial
          const { data } = await db
            .from("jogadores")
            .upsert(
              { nome: a.athlete.displayName, clube_id: clubeId, posicao: emCampo ?? "MEI", preco, espn_id: espnId },
              { onConflict: "nome,clube_id" },
            )
            .select("id, nome, clube_id, posicao, espn_id, ativo")
            .single();
          if (!data) continue;
          jogador = data as JogadorDb;
          indice.adicionar(jogador);
        }
        // a ESPN do elenco não separa lateral de zagueiro; em campo ela separa
        if (jogador.posicao === "ZAG" && emCampo === "LAT") {
          await db.from("jogadores").update({ posicao: "LAT" }).eq("id", jogador.id);
          jogador.posicao = "LAT";
        }

        const st = Object.fromEntries((a.stats ?? []).map((s) => [s.name, Number(s.value) || 0]));
        const posicao = jogador.posicao as Posicao;
        const gols = st.totalGoals ?? 0;
        const r: Record<string, number> = {
          G: gols,
          A: st.goalAssists ?? 0,
          FD: Math.max((st.shotsOnTarget ?? 0) - gols, 0),
          FF: Math.max((st.totalShots ?? 0) - (st.shotsOnTarget ?? 0), 0),
          FS: st.foulsSuffered ?? 0,
          FC: st.foulsCommitted ?? 0,
          CA: st.yellowCards ?? 0,
          CV: st.redCards ?? 0,
          I: st.offsides ?? 0,
          GC: st.ownGoals ?? 0,
          PP: perdeu.get(a.athlete.id) ?? 0,
        };
        if (posicao === "GOL") {
          r.DE = st.saves ?? 0;
          r.GS = st.goalsConceded ?? 0;
          if (a.athlete.id === goleiroEmCampo) r.DP = penaltisDefendidos;
        }
        // sem sofrer gol só conta com o jogo encerrado (nas parciais ainda pode levar gol)
        if (["GOL", "ZAG", "LAT"].includes(posicao) && sofridos === 0 && minutos >= 60 && encerrado) r.SG = 1;

        linhas.set(jogador.id, {
          rodada,
          jogador_id: jogador.id,
          titular: Boolean(a.starter),
          api: Object.fromEntries(Object.entries(r).filter(([, v]) => v > 0)),
        });
      }
    }
  }

  if (linhas.size) {
    // só a coluna `api` é enviada: o que o admin corrigiu à mão (manuais) fica intacto
    const { error } = await db.from("scouts").upsert([...linhas.values()], { onConflict: "rodada,jogador_id" });
    if (error) throw new ErroEspn(error.message);
  }
  return { jogos: encerrados.length, jogadores: linhas.size, pendentes, aoVivo: aoVivo.length };
}

/**
 * Quem começou jogando em cada jogo real da rodada (só jogos já disputados).
 * Usado nos prováveis da reprise do modo de teste: a escalação real daquela rodada vira o "provável".
 * Não cria jogadores; só devolve os que já existem no banco.
 */
export async function titularesDaRodadaEspn(campeonatoId: number, rodada: number) {
  const ctx = await contexto(campeonatoId);
  const { daRodada, porEspn } = await eventosDaRodada(ctx, rodada);
  const indice = await indiceJogadores(ctx);
  const titulares = new Set<number>();
  for (const evento of daRodada) {
    const resumo = await get<Resumo>(`/summary?event=${evento.id}`, ctx.base);
    for (const equipe of resumo.rosters ?? []) {
      const clubeId = porEspn.get(Number(equipe.team.id));
      if (!clubeId) continue;
      for (const a of equipe.roster) {
        if (!a.starter) continue;
        const j = await indice.achar(clubeId, Number(a.athlete.id), [
          a.athlete.displayName,
          a.athlete.fullName ?? "",
          a.athlete.shortName ?? "",
        ]);
        if (j) titulares.add(j.id);
      }
    }
  }
  return { jogos: daRodada.length, titulares };
}

// ------------------------------------------------------------------ temporada anterior (preço inicial)

export type EstatisticaTemporada = {
  jogos: number;
  titular: number;
  stats: Record<string, number>;
  /** jogos sem sofrer gol do time do atleta e total de jogos do time */
  timeSemSofrer: number;
  timeJogos: number;
};

/**
 * Números de cada atleta numa temporada inteira, pelos elencos daquela temporada na ESPN.
 * `liga` = "bra.1" (Série A) ou "bra.2" (Série B). Chave: id do atleta na ESPN.
 * Custa 1 consulta pelo calendário + 1 por time (cerca de 21).
 */
export async function estatisticasDaTemporadaEspn(temporada: number, liga: string, viradaAno = false) {
  const base = baseDa(liga);
  const eventos = await eventosDaTemporada(base, viradaAno, temporada);
  const semSofrer = new Map<string, number>();
  const jogosTime = new Map<string, number>();
  for (const e of eventos) {
    const c = e.competitions[0];
    if (!c?.status.type.completed) continue;
    for (const t of c.competitors) {
      const outro = c.competitors.find((x) => x.team.id !== t.team.id);
      jogosTime.set(t.team.id, (jogosTime.get(t.team.id) ?? 0) + 1);
      if (Number(outro?.score ?? 1) === 0) semSofrer.set(t.team.id, (semSofrer.get(t.team.id) ?? 0) + 1);
    }
  }
  const saida = new Map<number, EstatisticaTemporada>();
  for (const [timeId, timeJogos] of jogosTime) {
    let elenco: { athletes?: { id: string; statistics?: { splits?: { categories?: { stats?: { name: string; value: number | null }[] }[] } } }[] };
    try {
      elenco = await get(`/teams/${timeId}/roster?season=${temporada}`, base);
    } catch {
      continue;
    }
    for (const a of elenco.athletes ?? []) {
      const stats: Record<string, number> = {};
      for (const c of a.statistics?.splits?.categories ?? [])
        for (const st of c.stats ?? []) stats[st.name] = Number(st.value) || 0;
      const jogos = Math.round(stats.appearances ?? 0);
      if (jogos <= 0) continue;
      const atual = saida.get(Number(a.id));
      // quem jogou por dois times na temporada: fica com o time em que jogou mais
      if (atual && atual.jogos >= jogos) continue;
      saida.set(Number(a.id), {
        jogos,
        titular: Math.max(jogos - Math.round(stats.subIns ?? 0), 0),
        stats,
        timeSemSofrer: semSofrer.get(timeId) ?? 0,
        timeJogos,
      });
    }
  }
  return saida;
}

// ------------------------------------------------------------------ elencos

/**
 * Importa os elencos atuais dos clubes da ESPN (1 consulta por clube). A ESPN não informa técnico:
 * cada clube sem técnico ganha um "Técnico do Clube", que pontua pelo resultado do time.
 * Laterais são descobertos pelo último jogo de cada time.
 */
/** Jogos disputados na temporada, pelas estatísticas do elenco da ESPN (0 quando não há). */
function jogosNaTemporada(estatisticas?: { splits?: { categories?: { stats?: { name: string; value: number }[] }[] } }) {
  for (const c of estatisticas?.splits?.categories ?? [])
    for (const st of c.stats ?? []) if (st.name === "appearances") return Math.max(0, Math.round(Number(st.value) || 0));
  return 0;
}

export async function importarElencosEspn(campeonatoId: number) {
  const ctx = await contexto(campeonatoId);
  const { db, preco } = ctx;
  const eventos = await jogosDaTemporada(ctx);
  const porEspn = await mapearClubes(ctx, eventos);

  const { data: clubes } = await db.from("clubes").select("id, nome, sigla").eq("teste", false).eq("campeonato_id", ctx.camp.id);
  const nomeClube = new Map((clubes ?? []).map((c) => [c.id, c.nome as string]));

  // laterais: quem jogou de lateral no último jogo encerrado de cada time
  const laterais = new Set<number>();
  const ultimo = new Map<string, Evento>();
  // datas dos jogos encerrados de cada time: o técnico conta só os que ele comandou
  const jogosDoTime = new Map<number, string[]>();
  for (const e of eventos) {
    const status = e.competitions[0]?.status.type;
    if (!status?.completed) continue;
    for (const c of e.competitions[0].competitors) {
      if (!FORA_DA_RODADA.includes(status.name)) {
        jogosDoTime.set(Number(c.team.id), [...(jogosDoTime.get(Number(c.team.id)) ?? []), e.date]);
      }
      const atual = ultimo.get(c.team.id);
      if (!atual || new Date(e.date) > new Date(atual.date)) ultimo.set(c.team.id, e);
    }
  }
  for (const e of new Set(ultimo.values())) {
    try {
      const resumo = await get<Resumo>(`/summary?event=${e.id}`, ctx.base);
      for (const eq of resumo.rosters ?? [])
        for (const a of eq.roster)
          if (posicaoEmCampo(a.position?.abbreviation, a.position?.name) === "LAT") laterais.add(Number(a.athlete.id));
    } catch {
      // sem o resumo, os laterais ficam como zagueiros e se ajustam nos jogos
    }
  }

  const indice = await indiceJogadores(ctx);
  let quantosClubes = 0;
  let jogadores = 0;
  const novosIds: number[] = [];
  const vistos = new Set<number>();
  const desativados = new Set<number>();
  for (const [espnTime, clubeId] of porEspn) {
    const elenco = await get<{
      athletes?: {
        id: string;
        displayName: string;
        shortName?: string;
        fullName?: string;
        position?: { abbreviation?: string };
        statistics?: { splits?: { categories?: { stats?: { name: string; value: number }[] }[] } };
      }[];
    }>(`/teams/${espnTime}/roster`, ctx.base);
    const atletas = elenco.athletes ?? [];
    if (!atletas.length) continue;

    const novos = [];
    const jogosExistentes: { id: number; jogos: number }[] = [];
    for (const a of atletas) {
      const espnId = Number(a.id);
      const jogos = jogosNaTemporada(a.statistics);
      let posicao: Posicao = POSICAO_ELENCO[a.position?.abbreviation ?? ""] ?? "MEI";
      if (posicao === "ZAG" && laterais.has(espnId)) posicao = "LAT";
      const existente = await indice.achar(clubeId, espnId, [a.displayName, a.fullName ?? "", a.shortName ?? ""]);
      if (existente) {
        vistos.add(existente.id);
        // quem já existe só ganha o vínculo, os jogos (e vira lateral se for o caso); preço fica como está
        jogosExistentes.push({ id: existente.id, jogos });
        if (existente.posicao === "ZAG" && posicao === "LAT") {
          await db.from("jogadores").update({ posicao: "LAT" }).eq("id", existente.id);
          existente.posicao = "LAT";
        }
      } else {
        novos.push({ nome: a.displayName, clube_id: clubeId, posicao, preco, espn_id: espnId, jogos });
      }
    }
    if (jogosExistentes.length) {
      const { error } = await db.rpc("definir_jogos", { p_jogos: jogosExistentes });
      if (error) throw new ErroEspn(error.message);
    }
    if (novos.length) {
      const unicos = [...new Map(novos.map((n) => [n.nome, n])).values()];
      // jogador que trocou de clube: solta o vínculo antigo antes de criar no clube novo
      await db
        .from("jogadores")
        .update({ espn_id: null })
        .eq("campeonato_id", ctx.camp.id)
        .in("espn_id", unicos.map((n) => n.espn_id));
      const { data: criados, error } = await db.from("jogadores").upsert(unicos, { onConflict: "nome,clube_id" }).select("id");
      if (error) throw new ErroEspn(error.message);
      novosIds.push(...(criados ?? []).map((c) => c.id as number));
    }

    // janela de transferências: quem tinha vínculo com a ESPN neste clube e saiu do elenco deixa o mercado
    // (se foi para outro clube da Série A, o elenco do clube novo o traz de volta, já com o clube trocado)
    const noElenco = atletas.map((a) => Number(a.id));
    const { data: sairam } = await db
      .from("jogadores")
      // saiu do clube: deixa de ser provável também
      .update({ ativo: false, status: null, status_motivo: null })
      .eq("clube_id", clubeId)
      .eq("ativo", true)
      .not("espn_id", "is", null)
      .not("espn_id", "in", `(${noElenco.join(",")})`)
      .select("id");
    for (const j of sairam ?? []) desativados.add(j.id as number);
    const { count: tecnicos } = await db
      .from("jogadores")
      .select("id", { count: "exact", head: true })
      .eq("clube_id", clubeId)
      .eq("posicao", "TEC");
    if (!tecnicos) {
      await db
        .from("jogadores")
        .upsert(
          { nome: `Técnico do ${nomeClube.get(clubeId) ?? "clube"}`, clube_id: clubeId, posicao: "TEC", preco },
          { onConflict: "nome,clube_id" },
        );
    }
    // o elenco da ESPN não traz o técnico: conta os jogos do time desde que ele assumiu (sem a data, não conta)
    const { data: comData, error: erroTecnico } = await db
      .from("jogadores")
      .select("id, tecnico_desde")
      .eq("clube_id", clubeId)
      .eq("posicao", "TEC")
      .not("tecnico_desde", "is", null);
    if (erroTecnico) console.warn("[elencos] jogos do técnico:", erroTecnico.message);
    for (const t of comData ?? []) {
      const jogos = jogosDesde(jogosDoTime.get(espnTime) ?? [], t.tecnico_desde as string);
      const { error } = await db.from("jogadores").update({ jogos }).eq("id", t.id);
      if (error) console.warn("[elencos] jogos do técnico:", error.message);
    }
    quantosClubes++;
    jogadores += atletas.length;
  }
  if (quantosClubes === 0) throw new ErroEspn("Não achei nenhum elenco na ESPN.");
  // quem saiu de um clube já lido e apareceu no elenco de outro (transferência dentro da Série A) volta ao mercado
  const transferidos = [...desativados].filter((id) => vistos.has(id));
  // e quem tinha saído numa janela anterior e voltou a um elenco (fim de empréstimo, contratado de volta) também
  const voltaram = indice.inativos().filter((id) => vistos.has(id) && !desativados.has(id));
  const reativar = [...transferidos, ...voltaram];
  if (reativar.length) await db.from("jogadores").update({ ativo: true }).in("id", reativar);
  return {
    clubes: quantosClubes,
    jogadores,
    novosIds,
    saidas: desativados.size - transferidos.length,
    voltaram: voltaram.length,
  };
}
