import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarJogosTemporada, salvarClubes } from "@/lib/sincronizar";
import { buscarScoutsRodada, importarElencos } from "@/lib/apiFootball";

/**
 * Reprise: carrega rodadas reais já disputadas (clubes, jogos e placares do football-data.org)
 * para jogar de novo no modo de teste. Os placares só aparecem quando o admin simula a rodada.
 * `supabase` é o cliente do admin logado (as funções de teste checam se ele é admin).
 */
export async function prepararReprise(supabase: SupabaseClient, de: number, ate: number) {
  const { error: e0 } = await supabase.rpc("teste_iniciar");
  if (e0) throw new Error(e0.message);

  const db = createAdminClient();
  const { data: config } = await db.from("configuracao").select("temporada").eq("id", 1).single();
  const temporada = config?.temporada ?? new Date().getFullYear();

  const todas = await buscarJogosTemporada(temporada);
  const jogos = todas.filter((m) => m.matchday! >= de && m.matchday! <= ate);
  if (jogos.length === 0) {
    await supabase.rpc("teste_limpar");
    throw new Error(`Nenhum jogo encontrado entre as rodadas ${de} e ${ate} de ${temporada}.`);
  }

  const { porExterno, clubes } = await salvarClubes(db, jogos);

  const rodadas = [...new Set(jogos.map((m) => m.matchday!))].sort((a, b) => a - b);
  await db.from("rodadas").insert(rodadas.map((numero, i) => ({ numero, status: i === 0 ? "aberta" : "planejada" })));

  const { error: e1 } = await db.from("partidas").upsert(
    jogos.map((m) => ({
      id: m.id,
      rodada: m.matchday,
      mandante_id: porExterno.get(m.homeTeam.id),
      visitante_id: porExterno.get(m.awayTeam.id),
      data_hora: m.utcDate,
      status: "SCHEDULED",
      gols_mandante: null,
      gols_visitante: null,
      real_mandante: m.score.fullTime.home,
      real_visitante: m.score.fullTime.away,
    })),
  );
  if (e1) throw new Error(e1.message);

  // elencos: reais pela API-Football se o plano permitir; senão, fictícios
  let elencos = "reais";
  try {
    await importarElencos();
  } catch (e) {
    console.warn("[teste] elencos reais indisponíveis:", (e as Error).message);
    elencos = "fictícios";
  }
  const { data: criados } = await supabase.rpc("teste_elencos_ficticios");
  if (Number(criados) > 0 && elencos === "reais") elencos = "parte reais, parte fictícios";

  return { rodadas, jogos: jogos.length, clubes, elencos };
}

/** Fecha o mercado, revela os placares, gera os scouts (reais da API ou sorteados) e pontua. */
export async function simularProximaRodada(supabase: SupabaseClient) {
  const db = createAdminClient();
  const { data: rodada } = await db
    .from("rodadas")
    .select("numero")
    .in("status", ["aberta", "fechada"])
    .order("numero")
    .limit(1)
    .maybeSingle();
  if (!rodada) throw new Error("Não há rodada para simular.");

  // na reprise, tenta os scouts reais daquela rodada
  let scoutsReais = false;
  const { count } = await db
    .from("partidas")
    .select("id", { count: "exact", head: true })
    .eq("rodada", rodada.numero)
    .not("real_mandante", "is", null);
  if (count && process.env.API_FOOTBALL_KEY) {
    try {
      await db.from("rodadas").update({ status: "fechada" }).eq("numero", rodada.numero);
      const r = await buscarScoutsRodada(rodada.numero);
      scoutsReais = r.jogadores > 0;
    } catch (e) {
      console.warn("[teste] scouts reais indisponíveis:", (e as Error).message);
    }
  }

  const { error } = await supabase.rpc("teste_simular_rodada", { p_scouts_prontos: scoutsReais });
  if (error) throw new Error(error.message);
  return { rodada: rodada.numero, scoutsReais };
}
