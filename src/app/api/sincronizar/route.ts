import { NextResponse, type NextRequest } from "next/server";
import { sincronizarCalendario } from "@/lib/sincronizar";
import { buscarScoutsRodada, importarElencos } from "@/lib/fontes";
import { createAdminClient } from "@/lib/supabase/admin";
import { atualizarProvaveis, provaveisRecentes } from "@/lib/provaveis";

/**
 * Chamado por um agendador (cron). Exige o cabeçalho Authorization: Bearer <CRON_SECRET>.
 *   /api/sincronizar           → calendário e placares (football-data.org, grátis)
 *   /api/sincronizar?scouts=1  → também busca os scouts da rodada em andamento (ESPN grátis; API-Football de reserva)
 *                                e pontua a rodada sozinho quando todos os jogos terminaram. Com jogo rolando, grava as
 *                                parciais ao vivo. Pode agendar a cada 15 minutos o tempo todo: sem jogo, não faz nada
 *   /api/sincronizar?elencos=1 → também relê os elencos da ESPN (no máximo 1 vez por dia): reforços entram com
 *                                preço pela fórmula, transferidos mudam de clube e quem saiu da Série A deixa o mercado
 *   /api/sincronizar?provaveis=1 → também atualiza os prováveis da próxima rodada (suspensos, notícias via Gemini,
 *                                titulares do último jogo), no máximo a cada 6 horas
 */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  try {
    const calendario = await sincronizarCalendario();
    let scouts = null;
    if (request.nextUrl.searchParams.get("scouts")) {
      const db = createAdminClient();
      const { data: rodada } = await db
        .from("rodadas")
        .select("numero")
        .eq("status", "fechada")
        .order("numero", { ascending: false })
        .limit(1)
        .maybeSingle();
      // só busca quando tem jogo: algum começou nas últimas 4 horas (ou começa em 10 minutos), ou todos já
      // aconteceram e a rodada ainda espera a pontuação. Sem jogo (ex.: terça vazia), não faz nada.
      const temJogo = rodada ? await temJogoAgora(db, rodada.numero) : false;
      if (rodada && !temJogo) scouts = { rodada: rodada.numero, semJogoAgora: true };
      if (rodada && temJogo) {
        const r = await buscarScoutsRodada(rodada.numero);
        // todos os jogos terminaram e os scouts chegaram: pontua sozinho
        let pontuada = false;
        if (r.jogos > 0 && r.pendentes === 0 && r.jogadores > 0) {
          const { error } = await db.rpc("pontuar_rodada_sistema", { p_numero: rodada.numero });
          if (error) throw new Error(error.message);
          pontuada = true;
        } else if (r.jogadores > 0) {
          // rodada rolando: atualiza as parciais (pontos dos atletas e do técnico) para quem acompanha ao vivo
          const { error } = await db.rpc("atualizar_parciais", { p_numero: rodada.numero });
          if (error) console.warn("[parciais]", error.message);
        }
        scouts = { rodada: rodada.numero, ...r, pontuada };
      }
    }
    let elencos = null;
    if (request.nextUrl.searchParams.get("elencos")) {
      const db = createAdminClient();
      const { data: cfg } = await db.from("configuracao").select("*").eq("id", 1).single();
      const ultima = cfg?.ultima_importacao_elencos ? new Date(cfg.ultima_importacao_elencos).getTime() : 0;
      if (!cfg?.modo_teste && Date.now() - ultima > 20 * 3600_000) {
        const r = await importarElencos();
        await db.from("configuracao").update({ ultima_importacao_elencos: new Date().toISOString() }).eq("id", 1);
        elencos = { clubes: r.clubes, jogadores: r.jogadores, ...("novosIds" in r ? { reforcos: r.novosIds.length, saidas: r.saidas } : {}) };
      }
    }
    let provaveis = null;
    if (request.nextUrl.searchParams.get("provaveis") && !(await provaveisRecentes(6))) {
      provaveis = await atualizarProvaveis();
    }
    return NextResponse.json({ calendario, scouts, elencos, provaveis });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

const HORA = 3600_000;

/** Tem jogo da rodada começando, rolando ou recém-terminado, ou a rodada já acabou e falta pontuar? */
async function temJogoAgora(db: ReturnType<typeof createAdminClient>, rodada: number) {
  const { data: jogos } = await db.from("partidas").select("data_hora, status").eq("rodada", rodada);
  const agora = Date.now();
  const validos = (jogos ?? []).filter((j) => j.data_hora && !["POSTPONED", "CANCELLED", "SUSPENDED"].includes(j.status));
  if (!validos.length) return false;
  const inicio = (j: { data_hora: string }) => new Date(j.data_hora).getTime();
  // começou há até 4 horas (jogo + atraso dos números) ou começa nos próximos 10 minutos
  if (validos.some((j) => inicio(j) <= agora + 10 * 60_000 && inicio(j) >= agora - 4 * HORA)) return true;
  // todos já começaram há mais de 4 horas: a rodada acabou e espera os scouts para pontuar
  return validos.every((j) => inicio(j) < agora - 4 * HORA);
}
