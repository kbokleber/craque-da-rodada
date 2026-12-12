"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { limparCodigo } from "@/lib/convite";

/** Quem já entrou mas está sem liga cola o link (ou o código) do convite e entra na liga. */
export async function usarConvite(_: string | null, form: FormData): Promise<string | null> {
  const texto = String(form.get("convite") ?? "").trim();
  // aceita o link inteiro (.../convite/<código>) ou só o código
  const codigo = limparCodigo(texto.replace(/[?#].*$/, "").split("/").filter(Boolean).at(-1));
  if (!codigo) return "Cole o link de convite que o admin mandou no grupo.";

  const supabase = await createClient();
  const { data: valido } = await supabase.rpc("convite_valido", { p_codigo: codigo });
  if (!valido) return "Esse convite não existe mais. Peça um link novo ao admin.";

  const { data: entrou, error } = await supabase.rpc("entrar_com_convite", { p_codigo: codigo });
  if (error || !entrou) {
    if (error) console.error("[convite] falha ao entrar:", error.code, error.message);
    return "Não deu para entrar na liga. Tente de novo.";
  }
  redirect("/");
}
