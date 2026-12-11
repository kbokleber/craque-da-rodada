import { NextResponse, type NextRequest } from "next/server";
import { sincronizarCalendario } from "@/lib/sincronizar";
import { buscarScoutsRodada } from "@/lib/fontes";
import { createAdminClient } from "@/lib/supabase/admin";
import { atualizarProvaveis, provaveisRecentes } from "@/lib/provaveis";

/**
 * Chamado por um agendador (cron). Exige o cabeçalho Authorization: Bearer <CRON_SECRET>.
 *   /api/sincronizar           → calendário e placares (football-data.org, grátis)
 *   /api/sincronizar?scouts=1  → também busca os scouts da rodada em andamento (ESPN grátis; API-Football de reserva)
 *                                e pontua a rodada sozinho quando todos os jogos terminaram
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
      if (rodada) {
        const r = await buscarScoutsRodada(rodada.numero);
        // todos os jogos terminaram e os scouts chegaram: pontua sozinho
        let pontuada = false;
        if (r.jogos > 0 && r.pendentes === 0) {
          const { error } = await db.rpc("pontuar_rodada_sistema", { p_numero: rodada.numero });
          if (error) throw new Error(error.message);
          pontuada = true;
        }
        scouts = { rodada: rodada.numero, ...r, pontuada };
      }
    }
    let provaveis = null;
    if (request.nextUrl.searchParams.get("provaveis") && !(await provaveisRecentes(6))) {
      provaveis = await atualizarProvaveis();
    }
    return NextResponse.json({ calendario, scouts, provaveis });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}
