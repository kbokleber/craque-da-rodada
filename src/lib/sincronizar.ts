import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// football-data.org (plano gratuito inclui o Brasileirão Série A, código BSA)
const API = "https://api.football-data.org/v4";

type TimeApi = { id: number; name: string; shortName?: string; tla?: string; crest?: string };
type PartidaApi = {
  id: number;
  utcDate: string;
  status: string;
  matchday: number | null;
  homeTeam: TimeApi;
  awayTeam: TimeApi;
  score: { fullTime: { home: number | null; away: number | null } };
};

/** Busca jogos do Brasileirão e atualiza clubes, partidas, rodadas e prazos. */
export async function sincronizarCalendario() {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) throw new Error("Falta configurar FOOTBALL_DATA_TOKEN.");

  const db = createAdminClient();
  const { data: config } = await db.from("configuracao").select("temporada").eq("id", 1).single();
  const temporada = config?.temporada ?? new Date().getFullYear();

  const resp = await fetch(`${API}/competitions/BSA/matches?season=${temporada}`, {
    headers: { "X-Auth-Token": token },
    cache: "no-store",
  });
  if (!resp.ok) throw new Error(`football-data.org respondeu ${resp.status}`);
  const { matches } = (await resp.json()) as { matches: PartidaApi[] };
  const partidas = matches.filter((m) => m.matchday);

  // 1) clubes
  const times = new Map<number, TimeApi>();
  for (const m of partidas) {
    times.set(m.homeTeam.id, m.homeTeam);
    times.set(m.awayTeam.id, m.awayTeam);
  }
  const { data: existentes } = await db.from("clubes").select("id, nome, externo_id");
  const porExterno = new Map((existentes ?? []).filter((c) => c.externo_id).map((c) => [c.externo_id, c.id]));
  const porNome = new Map((existentes ?? []).map((c) => [normalizar(c.nome), c.id]));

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

  // 3) rodadas e prazos
  await db.rpc("recalcular_prazos");
  await db.rpc("atualizar_rodadas");
  await db.from("configuracao").update({ ultima_sincronizacao: new Date().toISOString() }).eq("id", 1);

  return { partidas: partidas.length, clubes: times.size };
}

function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
