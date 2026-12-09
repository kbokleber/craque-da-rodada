import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const convite = request.cookies.get("convite")?.value;
      if (convite) await supabase.rpc("entrar_com_convite", { p_codigo: convite });
      const resposta = NextResponse.redirect(`${origin}/`);
      resposta.cookies.delete("convite");
      return resposta;
    }
  }

  return NextResponse.redirect(`${origin}/login?erro=1`);
}
