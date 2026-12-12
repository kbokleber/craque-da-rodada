"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MARCA_SENHA, SENHA_MINIMA } from "@/lib/senha";

export async function definirSenha(_: string | null, form: FormData): Promise<string | null> {
  const senha = String(form.get("senha") ?? "");
  const confirmacao = String(form.get("confirmacao") ?? "");
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha !== confirmacao) return "As duas senhas não são iguais.";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.auth.updateUser({ password: senha, data: { [MARCA_SENHA]: true } });
  if (error) {
    console.warn("[senha] falha ao definir senha:", error.status, error.code, error.message);
    if (error.code === "same_password") return "Essa já é a sua senha atual. Escolha outra.";
    if (error.code === "weak_password") return "Senha fraca. Use letras e números, com pelo menos 8 caracteres.";
    if (error.code === "reauthentication_needed") {
      return "Por segurança, saia, entre de novo pelo link do e-mail (Esqueci minha senha) e troque a senha logo em seguida.";
    }
    return "Não deu para salvar a senha. Tente de novo.";
  }

  // renova o token para ele já trazer a marca de senha criada (o proxy lê do token)
  await supabase.auth.refreshSession();
  redirect("/");
}
