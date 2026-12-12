import { NextResponse, type NextRequest } from "next/server";
import { sincronizarCalendario } from "@/lib/sincronizar";
import { buscarScoutsRodada, importarElencos } from "@/lib/fontes";
import { createAdminClient } from "@/lib/supabase/admin";
import { atualizarProvaveis, provaveisRecentes } from "@/lib/provaveis";
import { campeonatosAtivos, type Campeonato } from "@/lib/campeonato";
import { atualizarFotos } from "@/lib/fotos";

/**
 * Chamado por um agendador (cron). Exige o cabeçalho Authorization: Bearer <CRON_SECRET>.
 * Roda para cada campeonato ativo (Brasileirão, Premier League...), um de cada vez.
 *   /api/sincronizar           → calendário e placares (football-data.org, grátis)
 *   /api/sincronizar?scouts=1  → também busca os scouts da rodada em andamento (ESPN grátis; API-Football de reserva)
 *                                e pontua a rodada sozinho quando todos os jogos terminaram. Com jogo rolando, grava as
 *                                parciais ao vivo. Pode agendar a cada 15 minutos o tempo todo: sem jogo, não faz nada
 *   /api/sincronizar?elencos=1 → também relê os elencos da ESPN (no máximo 1 vez por dia): reforços entram com
 *                                preço pela fórmula, transferidos mudam de clube e quem saiu da Série A deixa o mercado
 *   /api/sincronizar?provaveis=1 → também atualiza os prováveis da próxima rodada (suspensos, notícias via Gemini,
 *                                titulares do último jogo), no máximo a cada 6 horas
 * Em qualquer chamada, as fotos dos atletas são atualizadas no máximo 1 vez por dia (Cartola, Fantasy da Premier
 * League ou ESPN); com ?fotos=1, na hora.
 */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  const db = createAdminClient();
  let campeonatos: Campeonato[];
  try {
    campeonatos = await campeonatosAtivos(db);
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
  // cada campeonato à parte: um erro num (ex.: API fora do ar) não impede os outros
  const resultados: Record<string, unknown> = {};
  let falhou = false;
  for (const camp of campeonatos) {
    try {
      resultados[camp.nome] = await sincronizarCampeonato(db, camp, request.nextUrl.searchParams);
    } catch (e) {
      falhou = true;
      resultados[camp.nome] = { erro: (e as Error).message };
    }
  }
  return NextResponse.json(resultados, { status: falhou ? 500 : 200 });
}

async function sincronizarCampeonato(db: ReturnType<typeof createAdminClient>, camp: Campeonato, params: URLSearchParams) {
  const calendario = await sincronizarCalendario(camp);
  let scouts = null;
  if (params.get("scouts")) {
    const { data: rodada } = await db
      .from("rodadas")
      .select("numero")
      .eq("campeonato_id", camp.id)
      .eq("status", "fechada")
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle();
    // só busca quando tem jogo: algum começou nas últimas 4 horas (ou começa em 10 minutos), ou todos já
    // aconteceram e a rodada ainda espera a pontuação. Sem jogo (ex.: terça vazia), não faz nada.
    const temJogo = rodada ? await temJogoAgora(db, camp.id, rodada.numero) : false;
    if (rodada && !temJogo) scouts = { rodada: rodada.numero, semJogoAgora: true };
    if (rodada && temJogo) {
      const r = await buscarScoutsRodada(camp.id, rodada.numero);
      // todos os jogos terminaram e os scouts chegaram: pontua sozinho
      let pontuada = false;
      if (r.jogos > 0 && r.pendentes === 0 && r.jogadores > 0) {
        const { error } = await db.rpc("pontuar_rodada_sistema", { p_numero: rodada.numero, p_campeonato: camp.id });
        if (error) throw new Error(error.message);
        pontuada = true;
      } else if (r.jogadores > 0) {
        // rodada rolando: atualiza as parciais (pontos dos atletas e do técnico) para quem acompanha ao vivo
        const { error } = await db.rpc("atualizar_parciais", { p_numero: rodada.numero, p_campeonato: camp.id });
        if (error) console.warn("[parciais]", error.message);
      }
      scouts = { rodada: rodada.numero, ...r, pontuada };
    }
  }
  let elencos = null;
  if (params.get("elencos")) {
    const ultima = camp.ultima_importacao_elencos ? new Date(camp.ultima_importacao_elencos).getTime() : 0;
    if (!camp.modo_teste && Date.now() - ultima > 20 * 3600_000) {
      const r = await importarElencos(camp.id);
      await db.from("campeonatos").update({ ultima_importacao_elencos: new Date().toISOString() }).eq("id", camp.id);
      elencos = { clubes: r.clubes, jogadores: r.jogadores, ...("novosIds" in r ? { reforcos: r.novosIds.length, saidas: r.saidas } : {}) };
    }
  }
  let provaveis = null;
  if (params.get("provaveis") && !(await provaveisRecentes(camp.id, 6))) {
    provaveis = await atualizarProvaveis(camp.id);
  }
  let fotos = null;
  const ultimaFoto = camp.ultima_atualizacao_fotos ? new Date(camp.ultima_atualizacao_fotos).getTime() : 0;
  if (!camp.modo_teste && (params.get("fotos") || elencos || Date.now() - ultimaFoto > 20 * HORA)) {
    // foto é enfeite: se falhar, o resto da sincronização vale igual
    try {
      fotos = await atualizarFotos(camp.id);
    } catch (e) {
      fotos = { erro: (e as Error).message };
    }
  }
  return { calendario, scouts, elencos, provaveis, fotos };
}

const HORA = 3600_000;

/** Tem jogo da rodada começando, rolando ou recém-terminado, ou a rodada já acabou e falta pontuar? */
async function temJogoAgora(db: ReturnType<typeof createAdminClient>, campeonatoId: number, rodada: number) {
  const { data: jogos } = await db
    .from("partidas")
    .select("data_hora, status")
    .eq("campeonato_id", campeonatoId)
    .eq("rodada", rodada);
  const agora = Date.now();
  const validos = (jogos ?? []).filter((j) => j.data_hora && !["POSTPONED", "CANCELLED", "SUSPENDED"].includes(j.status));
  if (!validos.length) return false;
  const inicio = (j: { data_hora: string }) => new Date(j.data_hora).getTime();
  // começou há até 4 horas (jogo + atraso dos números) ou começa nos próximos 10 minutos
  if (validos.some((j) => inicio(j) <= agora + 10 * 60_000 && inicio(j) >= agora - 4 * HORA)) return true;
  // todos já começaram há mais de 4 horas: a rodada acabou e espera os scouts para pontuar
  return validos.every((j) => inicio(j) < agora - 4 * HORA);
}
