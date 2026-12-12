import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Campeonato } from "@/lib/campeonato";

// football-data.org: o plano gratuito inclui o Brasileirão (BSA), Premier League (PL), La Liga (PD), Serie A (SA),
// Bundesliga (BL1), Ligue 1 (FL1), Eredivisie (DED), Primeira Liga (PPL), Championship (ELC) e Champions (CL)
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
export async function buscarJogosTemporada(camp: Pick<Campeonato, "fd_codigo">, temporada: number) {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) throw new Error("Falta configurar FOOTBALL_DATA_TOKEN.");
  // temporada europeia: o football-data usa o ano em que ela começa (2026 = 2026/27), igual ao nosso
  const resp = await fetch(`${API}/competitions/${camp.fd_codigo}/matches?season=${temporada}`, {
    headers: { "X-Auth-Token": token },
    cache: "no-store",
  });
  if (!resp.ok) throw new Error(`football-data.org respondeu ${resp.status}`);
  const { matches } = (await resp.json()) as { matches: PartidaApi[] };
  return matches.filter((m) => m.matchday);
}

/** Cria ou atualiza os clubes dos jogos. Devolve o mapa id do football-data → id do clube. */
export async function salvarClubes(db: Db, campeonatoId: number, partidas: PartidaApi[]) {
  const times = new Map<number, TimeApi>();
  for (const m of partidas) {
    times.set(m.homeTeam.id, m.homeTeam);
    times.set(m.awayTeam.id, m.awayTeam);
  }
  const { data: existentes } = await db.from("clubes").select("id, nome, sigla, externo_id").eq("campeonato_id", campeonatoId);
  const porExterno = new Map<number, number>(
    (existentes ?? []).filter((c) => c.externo_id).map((c) => [c.externo_id as number, c.id as number]),
  );
  const porNome = new Map((existentes ?? []).map((c) => [normalizar(c.nome), c.id as number]));

  for (const t of times.values()) {
    const nome = t.shortName || t.name;
    let sigla = (t.tla || nome.slice(0, 3)).toUpperCase();
    if ((existentes ?? []).some((c) => c.sigla === sigla)) sigla = `${sigla}${t.id % 100}`;
    const id = porExterno.get(t.id) ?? porNome.get(normalizar(nome)) ?? porNome.get(normalizar(t.name));
    if (id) {
      await db.from("clubes").update({ externo_id: t.id, escudo_url: t.crest ?? null }).eq("id", id);
      porExterno.set(t.id, id);
    } else {
      const { data } = await db
        .from("clubes")
        .insert({ campeonato_id: campeonatoId, nome, sigla, externo_id: t.id, escudo_url: t.crest ?? null })
        .select("id")
        .single();
      if (data) porExterno.set(t.id, data.id);
    }
  }
  return { porExterno, clubes: times.size };
}

/** Busca os jogos de um campeonato e atualiza clubes, partidas, rodadas e prazos. */
/** `forcar`: busca o calendário inteiro agora (botão do admin), sem esperar a hora dele. */
export async function sincronizarCalendario(camp: Campeonato, forcar = false) {
  const db = createAdminClient();
  // no modo de teste o relógio é do admin: o calendário real não mexe em nada
  if (camp.modo_teste) return { partidas: 0, clubes: 0, modoTeste: true };
  const temporada = camp.temporada ?? new Date().getFullYear();

  const motivo = forcar ? "pedido pelo admin" : await motivoCalendarioCompleto(db, camp);
  if (!motivo) {
    // só o relógio: abre e fecha o mercado pelos prazos já gravados (consulta ao banco, nenhuma API)
    await db.rpc("atualizar_rodadas", { p_campeonato: camp.id });
    const { count } = await db
      .from("clubes")
      .select("id", { count: "exact", head: true })
      .eq("campeonato_id", camp.id)
      .eq("ativo", true);
    return { partidas: 0, clubes: count ?? 0, rapido: true as const };
  }

  const partidas = await buscarJogosTemporada(camp, temporada);
  const { porExterno, clubes } = await salvarClubes(db, camp.id, partidas);

  // 2) partidas
  const { error } = await db.from("partidas").upsert(
    partidas.map((m) => ({
      id: m.id,
      campeonato_id: camp.id,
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
    await db
      .from("clubes")
      .update({ ativo: false })
      .eq("campeonato_id", camp.id)
      .eq("teste", false)
      .not("id", "in", `(${naTemporada.join(",")})`);
    await db.from("clubes").update({ ativo: true }).in("id", naTemporada);
  }

  // 3) rodadas e prazos
  await db.rpc("recalcular_prazos", { p_campeonato: camp.id });
  await db.rpc("atualizar_rodadas", { p_campeonato: camp.id });
  await db.from("campeonatos").update({ ultima_sincronizacao: new Date().toISOString() }).eq("id", camp.id);

  return { partidas: partidas.length, clubes, motivo };
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

/**
 * O calendário inteiro (football-data.org) não precisa vir a cada 5 minutos: datas mudam pouco. Busca de novo quando:
 *   - passaram 6 horas desde a última vez (ou nunca veio);
 *   - o mercado fecha nas próximas 3 horas: a cada 30 minutos, para pegar jogo remarcado antes do fechamento;
 *   - tem jogo rolando ou recém-terminado (começou nas últimas 3 horas): a cada 15 minutos, pelos placares.
 * Devolve o motivo, ou null quando basta conferir o relógio.
 */
async function motivoCalendarioCompleto(db: ReturnType<typeof createAdminClient>, camp: Campeonato) {
  const ultima = camp.ultima_sincronizacao ? new Date(camp.ultima_sincronizacao).getTime() : 0;
  const agora = Date.now();
  const desde = agora - ultima;
  if (desde >= 6 * HORA) return "6 horas desde a última";

  if (desde >= 30 * MINUTO) {
    const { data: aberta } = await db
      .from("rodadas")
      .select("fecha_em")
      .eq("campeonato_id", camp.id)
      .eq("status", "aberta")
      .not("fecha_em", "is", null)
      .order("fecha_em")
      .limit(1)
      .maybeSingle();
    const fecha = aberta?.fecha_em ? new Date(aberta.fecha_em).getTime() : null;
    if (fecha !== null && fecha > agora && fecha - agora <= 3 * HORA) return "mercado fecha em menos de 3 horas";
  }

  if (desde >= 15 * MINUTO) {
    const { count } = await db
      .from("partidas")
      .select("id", { count: "exact", head: true })
      .eq("campeonato_id", camp.id)
      .gte("data_hora", new Date(agora - 3 * HORA).toISOString())
      .lte("data_hora", new Date(agora).toISOString());
    if ((count ?? 0) > 0) return "jogo rolando";
  }
  return null;
}

function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
