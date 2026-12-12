import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { urlSite } from "@/lib/site";
import { COOKIE_CONVITE, OPCOES_COOKIE_CONVITE } from "@/lib/convite";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";

/** Link de convite compartilhado no grupo: /convite/<codigo> */
export async function GET(request: NextRequest, ctx: RouteContext<"/convite/[codigo]">) {
  const { codigo } = await ctx.params;
  const origin = urlSite(request);
  const supabase = await createClient();

  const { data: valido } = await supabase.rpc("convite_valido", { p_codigo: codigo });
  if (!valido) return NextResponse.redirect(`${origin}/auth/sem-convite?invalido=1`);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    await supabase.rpc("entrar_com_convite", { p_codigo: codigo });
    // abre já no campeonato da liga do convite
    const { data: liga } = await supabase.from("ligas").select("campeonato_id").eq("codigo_convite", codigo).maybeSingle();
    const resposta = NextResponse.redirect(`${origin}/`);
    if (liga?.campeonato_id) resposta.cookies.set(COOKIE_CAMPEONATO, String(liga.campeonato_id), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
    return resposta;
  }

  // Guarda o código no cookie e na URL do login; o login manda o código junto no link do e-mail,
  // então ele chega mesmo que o e-mail seja aberto em outro navegador.
  const resposta = NextResponse.redirect(`${origin}/login?convite=${encodeURIComponent(codigo)}`);
  resposta.cookies.set(COOKIE_CONVITE, codigo, OPCOES_COOKIE_CONVITE);
  return resposta;
}
