"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type EstadoLogin = { ok: boolean; mensagem: string } | null;

export async function enviarLink(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) return { ok: false, mensagem: "Digite um e-mail válido." };

  const h = await headers();
  const origem = process.env.SITE_URL ?? h.get("origin") ?? `https://${h.get("host")}`;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origem}/auth/callback` },
  });
  if (error) return { ok: false, mensagem: "Não deu para enviar o link. Tente de novo em instantes." };

  return { ok: true, mensagem: `Enviamos um link de acesso para ${email}. Abra no celular.` };
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
