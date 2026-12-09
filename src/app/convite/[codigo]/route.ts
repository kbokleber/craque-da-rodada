import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { urlSite } from "@/lib/site";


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
    return NextResponse.redirect(`${origin}/`);
  }

  // guarda o código até a pessoa confirmar o e-mail
  const resposta = NextResponse.redirect(`${origin}/login?convite=1`);
  resposta.cookies.set("convite", codigo, {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    maxAge: 60 * 60 * 24 * 7,
    path: "/",
  });
  return resposta;
}
