import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// football-data.org (plano gratuito inclui o Brasileirão Série A, código BSA)
const API = "https://api.football-data.org/v4";

type TimeApi = { id: number; name: string; shortName?: string; tla?: string; crest?: string };
export type PartidaApi = {
  id: number;
  utcDate: string;
  status: string;
  matchday: number | null;
  homeTeam: TimeApi;
  awayTeam: TimeApi;
  score: { fullTime: { home: number | null; away: number | null } };
};

type Db = ReturnType<typeof createAdminClient>;

/** Busca todos os jogos da temporada no football-data.org (1 consulta). */
export async function buscarJogosTemporada(temporada: number) {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) throw new Error("Falta configurar FOOTBALL_DATA_TOKEN.");
  const resp = await fetch(`${API}/competitions/BSA/matches?season=${temporada}`, {
    headers: { "X-Auth-Token": token },
    cache: "no-store",
  });
  if (!resp.ok) throw new Error(`football-data.org respondeu ${resp.status}`);
  const { matches } = (await resp.json()) as { matches: PartidaApi[] };
  return matches.filter((m) => m.matchday);
}

/** Cria ou atualiza os clubes dos jogos. Devolve o mapa id do football-data → id do clube. */
export async function salvarClubes(db: Db, partidas: PartidaApi[]) {
  const times = new Map<number, TimeApi>();
  for (const m of partidas) {
    times.set(m.homeTeam.id, m.homeTeam);
    times.set(m.awayTeam.id, m.awayTeam);
  }
  const { data: existentes } = await db.from("clubes").select("id, nome, externo_id");
  const porExterno = new Map<number, number>(
    (existentes ?? []).filter((c) => c.externo_id).map((c) => [c.externo_id as number, c.id as number]),
  );
  const porNome = new Map((existentes ?? []).map((c) => [normalizar(c.nome), c.id as number]));

  for (const t of times.values()) {
    const nome = t.shortName || t.name;
    const sigla = (t.tla || nome.slice(0, 3)).toUpperCase();
    const id = porExterno.get(t.id) ?? porNome.get(normalizar(nome)) ?? porNome.get(normalizar(t.name));
    if (id) {
      await db.from("clubes").update({ externo_id: t.id, escudo_url: t.crest ?? null }).eq("id", id);
      porExterno.set(t.id, id);
    } else {
      const { data } = await db
        .from("clubes")
        .insert({ nome, sigla, externo_id: t.id, escudo_url: t.crest ?? null })
        .select("id")
        .single();
      if (data) porExterno.set(t.id, data.id);
    }
  }
  return { porExterno, clubes: times.size };
}

/** Busca jogos do Brasileirão e atualiza clubes, partidas, rodadas e prazos. */
export async function sincronizarCalendario() {
  const db = createAdminClient();
  const { data: config } = await db.from("configuracao").select("temporada, modo_teste").eq("id", 1).single();
  // no modo de teste o relógio é do admin: o calendário real não mexe em nada
  if (config?.modo_teste) return { partidas: 0, clubes: 0, modoTeste: true };
  const temporada = config?.temporada ?? new Date().getFullYear();

  const partidas = await buscarJogosTemporada(temporada);
  const { porExterno, clubes } = await salvarClubes(db, partidas);

  // 2) partidas
  const { error } = await db.from("partidas").upsert(
    partidas.map((m) => ({
      id: m.id,
      rodada: m.matchday,
      mandante_id: porExterno.get(m.homeTeam.id),
      visitante_id: porExterno.get(m.awayTeam.id),
      data_hora: m.utcDate,
      status: m.status,
      gols_mandante: m.score.fullTime.home,
      gols_visitante: m.score.fullTime.away,
    })),
  );
  if (error) throw new Error(error.message);

  // só os clubes que disputam a temporada aparecem para escolha e escalação
  const naTemporada = [
    ...new Set(partidas.flatMap((m) => [porExterno.get(m.homeTeam.id), porExterno.get(m.awayTeam.id)]).filter((id): id is number => !!id)),
  ];
  if (naTemporada.length >= 10) {
    await db.from("clubes").update({ ativo: false }).eq("teste", false).not("id", "in", `(${naTemporada.join(",")})`);
    await db.from("clubes").update({ ativo: true }).in("id", naTemporada);
  }

  // 3) rodadas e prazos
  await db.rpc("recalcular_prazos");
  await db.rpc("atualizar_rodadas");
  await db.from("configuracao").update({ ultima_sincronizacao: new Date().toISOString() }).eq("id", 1);

  return { partidas: partidas.length, clubes };
}

function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
