import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerCampeonato } from "@/lib/campeonato";
import { casarFotos, type AtletaFonte, type AtletaNosso } from "@/lib/fotosCasamento";

// Fotos dos atletas. A ESPN (de onde vêm os elencos) só tem foto de uma parte dos jogadores, então cada
// campeonato tem uma fonte própria, que cobre quase todo o elenco:
//   Brasileirão (bra.1)    → API do Cartola FC
//   Premier League (eng.1) → API do Fantasy Premier League
// Quem a fonte não tiver (ou campeonato sem fonte própria) fica com a foto da ESPN, mas só se ela existir.
// Sem foto em lugar nenhum, a tela mostra o escudo do clube.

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

async function fonteCartola(): Promise<AtletaFonte[]> {
  type Resp = {
    clubes: Record<string, { nome: string; abreviacao?: string; nome_fantasia?: string }>;
    atletas: { apelido?: string; apelido_abreviado?: string; nome?: string; foto?: string | null; clube_id: number; posicao_id?: number }[];
  };
  const r = await json<Resp>("https://api.cartola.globo.com/atletas/mercado");
  const lista: AtletaFonte[] = [];
  for (const a of r.atletas ?? []) {
    // posicao_id 6 = técnico
    if (!a.foto || a.posicao_id === 6) continue;
    const clube = r.clubes?.[String(a.clube_id)];
    if (!clube) continue;
    lista.push({
      nomes: [a.apelido, a.nome, a.apelido_abreviado].filter(Boolean) as string[],
      clubeNome: clube.nome_fantasia || clube.nome,
      clubeSigla: clube.abreviacao,
      foto: a.foto.replace("FORMATO", "220x220").replace(/^http:/, "https:"),
    });
  }
  return lista;
}

async function fonteFantasyPremier(): Promise<AtletaFonte[]> {
  type Resp = {
    teams: { id: number; name: string; short_name: string }[];
    elements: { code: number; first_name: string; second_name: string; web_name: string; team: number; element_type: number }[];
  };
  const r = await json<Resp>("https://fantasy.premierleague.com/api/bootstrap-static/");
  const times = new Map(r.teams.map((t) => [t.id, t]));
  // o endereço das fotos mudou entre temporadas: usa o que responder
  const formatos = [
    (code: number) => `https://resources.premierleague.com/premierleague25/photos/players/110x140/${code}.png`,
    (code: number) => `https://resources.premierleague.com/premierleague/photos/players/250x250/p${code}.png`,
  ];
  const amostra = r.elements.slice(0, 5).map((e) => e.code);
  let formato = formatos[0];
  for (const f of formatos) {
    const respostas = await Promise.all(amostra.map((c) => existe(f(c))));
    if (respostas.some(Boolean)) {
      formato = f;
      break;
    }
  }
  return r.elements
    .filter((e) => e.element_type !== 5) // 5 = técnico
    .map((e) => {
      const t = times.get(e.team);
      return {
        nomes: [e.web_name, `${e.first_name} ${e.second_name}`],
        clubeNome: t?.name ?? "",
        clubeSigla: t?.short_name,
        foto: formato(e.code),
      };
    });
}

const FONTES: Record<string, { nome: string; buscar: () => Promise<AtletaFonte[]> }> = {
  "bra.1": { nome: "Cartola", buscar: fonteCartola },
  "eng.1": { nome: "Fantasy Premier League", buscar: fonteFantasyPremier },
};

/** Foto da ESPN de um atleta (nem todo atleta tem). */
export const fotoEspn = (espnId: number) => `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png`;

async function emLotes<T>(itens: T[], tamanho: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await Promise.all(itens.slice(i, i + tamanho).map(fn));
}

/**
 * Atualiza a foto dos atletas ativos de um campeonato: fonte própria do campeonato primeiro, ESPN depois.
 * A ESPN de quem não tem foto é conferida de novo no máximo uma vez por semana.
 */
export async function atualizarFotos(campeonatoId: number) {
  const db = createAdminClient();
  const camp = await lerCampeonato(db, campeonatoId);
  const { data, error } = await db
    .from("jogadores")
    .select("id, nome, espn_id, foto_url, foto_verificada_em, clubes!inner(nome, sigla)")
    .eq("campeonato_id", camp.id)
    .eq("ativo", true)
    .neq("posicao", "TEC")
    .returns<
      { id: number; nome: string; espn_id: number | null; foto_url: string | null; foto_verificada_em: string | null; clubes: { nome: string; sigla: string } }[]
    >();
  if (error) throw new Error(/foto_url/.test(error.message) ? "Falta rodar a migração 0027_fotos.sql no Supabase." : error.message);
  const jogadores = data ?? [];

  // 1) fonte do campeonato
  const novas = new Map<number, string>();
  const fonte = FONTES[camp.espn_liga];
  let daFonte = 0;
  let erroFonte: string | null = null;
  if (fonte) {
    try {
      const atletas = await fonte.buscar();
      const nossos: AtletaNosso[] = jogadores.map((j) => ({ id: j.id, nome: j.nome, clubeNome: j.clubes.nome, clubeSigla: j.clubes.sigla }));
      for (const [id, foto] of casarFotos(nossos, atletas)) novas.set(id, foto);
      daFonte = novas.size;
    } catch (e) {
      erroFonte = `${fonte.nome}: ${(e as Error).message}`;
      console.warn("[fotos]", erroFonte);
    }
  }

  // 2) ESPN para quem a fonte não tem. Quem já tem foto (de uma leitura anterior) fica com ela; quem não tem
  //    e já foi conferido na ESPN há menos de uma semana não é conferido de novo.
  const SEMANA = 7 * 24 * 3600_000;
  const agora = Date.now();
  const conferirEspn = jogadores.filter(
    (j) =>
      !novas.has(j.id) &&
      !j.foto_url &&
      j.espn_id &&
      (!j.foto_verificada_em || agora - new Date(j.foto_verificada_em).getTime() > SEMANA),
  );
  const semFotoNaEspn: number[] = [];
  let daEspn = 0;
  await emLotes(conferirEspn, 12, async (j) => {
    const url = fotoEspn(j.espn_id!);
    if (await existe(url)) {
      novas.set(j.id, url);
      daEspn++;
    } else semFotoNaEspn.push(j.id);
  });

  // 3) grava só o que mudou
  const quando = new Date().toISOString();
  const mudaram = jogadores.filter((j) => novas.has(j.id) && novas.get(j.id) !== j.foto_url);
  await emLotes(mudaram, 10, async (j) => {
    const { error } = await db.from("jogadores").update({ foto_url: novas.get(j.id), foto_verificada_em: quando }).eq("id", j.id);
    if (error) console.warn("[fotos]", j.id, error.message);
  });
  for (let i = 0; i < semFotoNaEspn.length; i += 200)
    await db.from("jogadores").update({ foto_verificada_em: quando }).in("id", semFotoNaEspn.slice(i, i + 200));
  await db.from("campeonatos").update({ ultima_atualizacao_fotos: quando }).eq("id", camp.id);

  const comFoto = jogadores.filter((j) => novas.get(j.id) ?? j.foto_url).length;
  return {
    atletas: jogadores.length,
    comFoto,
    daFonte,
    daEspn,
    fonte: fonte?.nome ?? null,
    erroFonte,
  };
}
