import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarJogosTemporada, salvarClubes } from "@/lib/sincronizar";
import { jogosDaTemporada, mapearClubes } from "@/lib/apiFootball";
import { buscarScoutsRodada, importarElencos } from "@/lib/fontes";
import { atualizarProvaveis } from "@/lib/provaveis";
import { definirPrecosIniciais } from "@/lib/precos";
import { CAMPEONATO_PADRAO, lerCampeonato } from "@/lib/campeonato";

/** Prováveis da rodada aberta da reprise; se falhar, o teste segue sem eles. */
async function provaveisDaReprise(campeonatoId: number) {
  try {
    await atualizarProvaveis(campeonatoId);
  } catch (e) {
    console.warn("[teste] prováveis indisponíveis:", (e as Error).message);
  }
}

/**
 * Reprise: carrega rodadas reais já disputadas (clubes, jogos e placares do football-data.org)
 * para jogar de novo no modo de teste. Os placares só aparecem quando o admin simula a rodada.
 * `supabase` é o cliente do admin logado (as funções de teste checam se ele é admin).
 */
export async function prepararReprise(
  supabase: SupabaseClient,
  campeonatoId: number,
  de: number,
  ate: number,
  temporadaPedida?: number,
) {
  const db = createAdminClient();
  const camp = await lerCampeonato(db, campeonatoId);
  const atual = camp.temporada ?? new Date().getFullYear();
  const temporada = temporadaPedida || atual;
  // temporadas antigas vêm da API-Football, que aqui só cobre o Brasileirão
  if (temporada !== atual && campeonatoId !== CAMPEONATO_PADRAO)
    throw new Error(`Para ${camp.nome}, a reprise só funciona com a temporada atual (${atual}).`);

  const { error: e0 } = await supabase.rpc("teste_iniciar", { p_campeonato: campeonatoId });
  if (e0) throw new Error(e0.message);

  try {
    await db.from("campeonatos").update({ temporada_teste: temporada }).eq("id", campeonatoId);

    // temporada atual: jogos do football-data (grátis); antigas: jogos da API-Football (plano grátis: 2022 a 2024)
    let partidas: Record<string, unknown>[] = [];
    let clubes = 0;
    if (temporada === atual) {
      const jogos = (await buscarJogosTemporada(camp, temporada)).filter((m) => m.matchday! >= de && m.matchday! <= ate);
      const r = await salvarClubes(db, campeonatoId, jogos);
      clubes = r.clubes;
      partidas = jogos.map((m) => ({
        id: m.id,
        campeonato_id: campeonatoId,
        rodada: m.matchday,
        mandante_id: r.porExterno.get(m.homeTeam.id),
        visitante_id: r.porExterno.get(m.awayTeam.id),
        data_hora: m.utcDate,
        real_mandante: m.score.fullTime.home,
        real_visitante: m.score.fullTime.away,
      }));
    } else {
      const jogos = (await jogosDaTemporada(temporada)).filter((j) => j.rodada >= de && j.rodada <= ate);
      const mapa = await mapearClubes(
        db,
        jogos.flatMap((j) => [j.teams.home, j.teams.away]),
      );
      clubes = new Set(mapa.values()).size;
      partidas = jogos.map((j) => ({
        id: j.fixture.id,
        campeonato_id: campeonatoId,
        rodada: j.rodada,
        mandante_id: mapa.get(j.teams.home.id),
        visitante_id: mapa.get(j.teams.away.id),
        data_hora: j.fixture.date,
        real_mandante: j.goals.home,
        real_visitante: j.goals.away,
      }));
    }
    if (partidas.length === 0) throw new Error(`Nenhum jogo encontrado entre as rodadas ${de} e ${ate} de ${temporada}.`);

    const rodadas = [...new Set(partidas.map((p) => p.rodada as number))].sort((a, b) => a - b);
    await db
      .from("rodadas")
      .insert(rodadas.map((numero, i) => ({ campeonato_id: campeonatoId, numero, status: i === 0 ? "aberta" : "planejada" })));
    const { error: e1 } = await db
      .from("partidas")
      .upsert(partidas.map((p) => ({ ...p, status: "SCHEDULED", gols_mandante: null, gols_visitante: null })));
    if (e1) throw new Error(e1.message);

    // elencos reais (ESPN, ou API-Football de reserva); clube que ficar sem elenco ganha um fictício
    let elencos = "reais";
    try {
      await importarElencos(campeonatoId);
    } catch (e) {
      console.warn("[teste] elencos reais indisponíveis:", (e as Error).message);
      elencos = "fictícios";
    }
    const { data: criados } = await supabase.rpc("teste_elencos_ficticios", { p_campeonato: campeonatoId });
    if (Number(criados) > 0 && elencos === "reais") elencos = "parte reais, parte fictícios";

    // preços pela temporada anterior à da reprise; se falhar, ficam todos com o preço padrão
    try {
      await definirPrecosIniciais(campeonatoId);
    } catch (e) {
      console.warn("[teste] preços iniciais indisponíveis:", (e as Error).message);
    }
    await provaveisDaReprise(campeonatoId);
    return { rodadas, jogos: partidas.length, clubes, elencos, temporada };
  } catch (e) {
    await supabase.rpc("teste_limpar", { p_campeonato: campeonatoId });
    throw e;
  }
}

/** Fecha o mercado, revela os placares, gera os scouts (reais da API ou sorteados) e pontua. */
export async function simularProximaRodada(supabase: SupabaseClient, campeonatoId: number) {
  const db = createAdminClient();
  const { data: rodada } = await db
    .from("rodadas")
    .select("numero")
    .eq("campeonato_id", campeonatoId)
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
    .eq("campeonato_id", campeonatoId)
    .eq("rodada", rodada.numero)
    .not("real_mandante", "is", null);
  if (count) {
    try {
      await db.from("rodadas").update({ status: "fechada" }).eq("campeonato_id", campeonatoId).eq("numero", rodada.numero);
      const r = await buscarScoutsRodada(campeonatoId, rodada.numero);
      scoutsReais = r.jogadores > 0;
    } catch (e) {
      console.warn("[teste] scouts reais indisponíveis:", (e as Error).message);
    }
  }

  const { error } = await supabase.rpc("teste_simular_rodada", { p_scouts_prontos: scoutsReais, p_campeonato: campeonatoId });
  if (error) throw new Error(error.message);
  await provaveisDaReprise(campeonatoId);
  return { rodada: rodada.numero, scoutsReais };
}
