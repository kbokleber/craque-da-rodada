import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { urlSite } from "@/lib/site";
import { concluirEntrada } from "@/lib/posLogin";
import { COOKIE_CONVITE, OPCOES_COOKIE_CONVITE, limparCodigo } from "@/lib/convite";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";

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

  // Link no fluxo implícito: a sessão vem depois do "#" do endereço, que o servidor não enxerga.
  // Manda para a página que lê o "#" no navegador (o navegador mantém o "#" no redirecionamento).
  if (!code && !(tokenHash && tipo)) {
    const destino = new URL(`${origin}/auth/confirmar`);
    if (conviteUrl) destino.searchParams.set("convite", conviteUrl);
    if (redefinir) destino.searchParams.set("redefinir", "1");
    return NextResponse.redirect(destino);
  }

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
    const { destino, campeonato } = await concluirEntrada(supabase, user, {
      convite: conviteUrl ?? conviteCookie,
      redefinir,
    });
    const resposta = NextResponse.redirect(`${origin}${destino}`);
    resposta.cookies.delete(COOKIE_CONVITE);
    if (campeonato) resposta.cookies.set(COOKIE_CAMPEONATO, String(campeonato), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
    return resposta;
  }

  // O link já venceu ou foi usado. Guarda o convite neste navegador para o próximo link funcionar daqui.
  const convite = conviteUrl ?? conviteCookie;
  const destino = new URL(`${origin}/login`);
  destino.searchParams.set("erro", "1");
  if (convite) destino.searchParams.set("convite", convite);
  const resposta = NextResponse.redirect(destino);
  if (convite) resposta.cookies.set(COOKIE_CONVITE, convite, OPCOES_COOKIE_CONVITE);
  return resposta;
}
