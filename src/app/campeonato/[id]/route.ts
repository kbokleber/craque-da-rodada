import { NextResponse, type NextRequest } from "next/server";
import { urlSite } from "@/lib/site";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";

/**
 * Troca o campeonato que a pessoa está vendo: /campeonato/<id>?volta=/ranking
 * Só guarda a escolha; a sessão confere se ela tem acesso (senão mostra o primeiro campeonato dela).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/campeonato/[id]">) {
  const { id } = await ctx.params;
  const origin = urlSite(request);
  const volta = request.nextUrl.searchParams.get("volta");
  const destino = volta && volta.startsWith("/") && !volta.startsWith("//") ? volta : "/";
  const resposta = NextResponse.redirect(`${origin}${destino}`);
  if (/^\d+$/.test(id)) {
    resposta.cookies.set(COOKIE_CAMPEONATO, id, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
  }
  return resposta;
}
