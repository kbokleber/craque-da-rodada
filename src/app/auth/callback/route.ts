import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { urlSite } from "@/lib/site";
import { garantirAdminInicial } from "@/lib/adminInicial";
import { COOKIE_CONVITE, OPCOES_COOKIE_CONVITE, limparCodigo } from "@/lib/convite";
import { temSenha } from "@/lib/senha";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = urlSite(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type") as EmailOtpType | null;
  // o convite vem na URL do link do e-mail; o cookie só existe se for o mesmo navegador
  const conviteUrl = limparCodigo(searchParams.get("convite"));
  const conviteCookie = limparCodigo(request.cookies.get(COOKIE_CONVITE)?.value);
  // link de "esqueci minha senha": depois de entrar, vai direto criar a senha nova
  const redefinir = searchParams.get("redefinir") === "1" || tipo === "recovery";

  const supabase = await createClient();
  let user = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) console.warn("[login] falha ao trocar o código:", error.code, error.message);
    else user = data.user;
  } else if (tokenHash && tipo) {
    // link no formato token_hash funciona em qualquer navegador (não depende do PKCE)
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
    if (error) console.warn("[login] falha ao verificar o link:", error.code, error.message);
    else user = data.user;
  }

  if (user) {
    await garantirAdminInicial(user);
    const convite = conviteUrl ?? conviteCookie ?? limparCodigo(user.user_metadata?.convite);
    if (convite) {
      const { error } = await supabase.rpc("entrar_com_convite", { p_codigo: convite });
      if (error) console.error("[convite] falha ao entrar:", error.code, error.message);
    }
    // primeiro acesso (ou quem ainda não tem senha): cria a senha antes de seguir
    const destino = redefinir ? "/senha?redefinir=1" : temSenha(user.user_metadata) ? "/" : "/senha";
    const resposta = NextResponse.redirect(`${origin}${destino}`);
    resposta.cookies.delete(COOKIE_CONVITE);
    return resposta;
  }

  // O link do e-mail foi aberto em outro navegador (o PKCE só vale no navegador que pediu)
  // ou já venceu. Guarda o convite neste navegador para o próximo link funcionar daqui.
  const convite = conviteUrl ?? conviteCookie;
  const destino = new URL(`${origin}/login`);
  destino.searchParams.set("erro", "1");
  if (convite) destino.searchParams.set("convite", convite);
  const resposta = NextResponse.redirect(destino);
  if (convite) resposta.cookies.set(COOKIE_CONVITE, convite, OPCOES_COOKIE_CONVITE);
  return resposta;
}
