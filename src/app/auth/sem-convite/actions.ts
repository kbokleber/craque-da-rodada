"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { codigoDoTexto } from "@/lib/convite";

/** Quem já entrou mas está sem liga cola o link (ou o código) do convite e entra na liga. */
export async function usarConvite(_: string | null, form: FormData): Promise<string | null> {
  const codigo = codigoDoTexto(form.get("convite"));
  if (!codigo) return "Cole o link de convite que mandaram para você.";

  const supabase = await createClient();
  const { data: valido } = await supabase.rpc("convite_valido", { p_codigo: codigo });
  if (!valido) return "Esse convite não existe mais. Peça um link novo a quem te convidou.";

  const { data: entrou, error } = await supabase.rpc("entrar_com_convite", { p_codigo: codigo });
  if (error || !entrou) {
    if (error) console.error("[convite] falha ao entrar:", error.code, error.message);
    return "Não deu para entrar na liga. Tente de novo.";
  }
  redirect("/");
}
