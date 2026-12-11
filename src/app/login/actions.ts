"use server";

import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_CONVITE, limparCodigo } from "@/lib/convite";

export type EstadoLogin = { ok: boolean; mensagem: string } | null;

export async function enviarLink(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) return { ok: false, mensagem: "Digite um e-mail válido." };

  const h = await headers();
  const origem = process.env.SITE_URL ?? h.get("origin") ?? `https://${h.get("host")}`;

  // O código do convite vai junto no link do e-mail (e nos dados de quem está se cadastrando),
  // para a pessoa entrar na liga mesmo abrindo o e-mail em outra aba ou navegador.
  const convite =
    limparCodigo(form.get("convite")) ?? limparCodigo((await cookies()).get(COOKIE_CONVITE)?.value);
  const retorno = new URL(`${origem}/auth/callback`);
  if (convite) retorno.searchParams.set("convite", convite);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: retorno.toString(), data: convite ? { convite } : undefined },
  });
  if (error) {
    console.error("[login] falha ao enviar link:", error.status, error.code, error.message);
    const limite = error.status === 429 || /rate limit/i.test(error.message);
    return {
      ok: false,
      mensagem: limite
        ? "Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo."
        : "Não deu para enviar o link. Tente de novo em instantes.",
    };
  }

  return { ok: true, mensagem: `Enviamos um link de acesso para ${email}. Abra no celular.` };
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
