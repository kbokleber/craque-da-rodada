"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createEmailClient } from "@/lib/supabase/email";
import { garantirAdminInicial } from "@/lib/adminInicial";
import { COOKIE_CONVITE, limparCodigo } from "@/lib/convite";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";
import { cobraInscricao, entrarNaLigaDoConvite, situacaoNaLiga } from "@/lib/conviteServidor";

export type EstadoLogin = { ok: boolean; mensagem: string } | null;

async function origemDoSite() {
  const h = await headers();
  return process.env.SITE_URL ?? h.get("origin") ?? `https://${h.get("host")}`;
}

function lerEmail(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  return email.includes("@") ? email : null;
}

function limiteDeEnvio(error: { status?: number; message: string }) {
  return error.status === 429 || /rate limit/i.test(error.message);
}

/** Primeiro acesso (convite) ou quem ainda não tem senha: link de acesso por e-mail. */
export async function enviarLink(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = lerEmail(form);
  if (!email) return { ok: false, mensagem: "Digite um e-mail válido." };

  const origem = await origemDoSite();

  // O código do convite vai junto no link do e-mail (e nos dados de quem está se cadastrando),
  // para a pessoa entrar na liga mesmo abrindo o e-mail em outra aba ou navegador.
  const convite =
    limparCodigo(form.get("convite")) ?? limparCodigo((await cookies()).get(COOKIE_CONVITE)?.value);
  const retorno = new URL(`${origem}/auth/callback`);
  if (convite) retorno.searchParams.set("convite", convite);

  const { error } = await createEmailClient().auth.signInWithOtp({
    email,
    options: { emailRedirectTo: retorno.toString(), data: convite ? { convite } : undefined },
  });
  if (error) {
    console.error("[login] falha ao enviar link:", error.status, error.code, error.message);
    return {
      ok: false,
      mensagem: limiteDeEnvio(error)
        ? "Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo."
        : "Não deu para enviar o link. Tente de novo em instantes.",
    };
  }

  return { ok: true, mensagem: `Enviamos um link de acesso para ${email}. Abra no celular.` };
}

/** Entrada do dia a dia: e-mail e senha. */
export async function entrarComSenha(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = lerEmail(form);
  const senha = String(form.get("senha") ?? "");
  if (!email) return { ok: false, mensagem: "Digite um e-mail válido." };
  if (!senha) return { ok: false, mensagem: "Digite sua senha." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error || !data.user) {
    if (error) console.warn("[login] falha no login com senha:", error.status, error.code, error.message);
    if (error && error.status === 429) {
      return { ok: false, mensagem: "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo." };
    }
    return {
      ok: false,
      mensagem:
        "E-mail ou senha incorretos. Se você ainda não criou uma senha, entre pelo link do e-mail ou use \"Esqueci minha senha\".",
    };
  }

  await garantirAdminInicial(data.user);

  // quem já tem conta e abriu um link de convite entra na liga do convite
  const jar = await cookies();
  const convite = limparCodigo(form.get("convite")) ?? limparCodigo(jar.get(COOKIE_CONVITE)?.value);
  if (convite) {
    jar.delete(COOKIE_CONVITE);
    const liga = await entrarNaLigaDoConvite(supabase, convite);
    // sem PRO e já no limite de ligas: a página do convite explica
    if (liga === "limite") redirect(`/convite/${encodeURIComponent(convite)}`);
    if (liga) {
      // abre já no campeonato da liga do convite
      if (liga.campeonato_id) jar.set(COOKIE_CAMPEONATO, String(liga.campeonato_id), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
      // liga paga: mostra o Pix na página do convite
      if (cobraInscricao(liga) && !(await situacaoNaLiga(liga.id, data.user.id)).paga) {
        redirect(`/convite/${encodeURIComponent(convite)}?entrou=1`);
      }
    }
  }

  redirect("/");
}

/** Manda o e-mail para criar uma senha nova. */
export async function esqueciSenha(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = lerEmail(form);
  if (!email) return { ok: false, mensagem: "Digite um e-mail válido." };

  const origem = await origemDoSite();
  // quem esqueceu a senha no meio de um convite entra na liga quando abrir o link
  const convite =
    limparCodigo(form.get("convite")) ?? limparCodigo((await cookies()).get(COOKIE_CONVITE)?.value);
  const retorno = new URL(`${origem}/auth/callback`);
  retorno.searchParams.set("redefinir", "1");
  if (convite) retorno.searchParams.set("convite", convite);
  const { error } = await createEmailClient().auth.resetPasswordForEmail(email, {
    redirectTo: retorno.toString(),
  });
  if (error) {
    console.error("[login] falha ao enviar redefinição de senha:", error.status, error.code, error.message);
    if (limiteDeEnvio(error)) {
      return { ok: false, mensagem: "Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo." };
    }
  }

  // mesma resposta exista ou não a conta, para não revelar quem está cadastrado
  return {
    ok: true,
    mensagem: `Se ${email} tiver conta, enviamos um link para criar uma senha nova. Abra no celular.`,
  };
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
