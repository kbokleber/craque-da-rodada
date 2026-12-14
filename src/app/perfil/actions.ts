"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lerUniforme } from "@/lib/uniforme";

export async function salvarPerfil(_: string | null, form: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Entre de novo.";

  const nome = String(form.get("nome") ?? "").trim().slice(0, 40);
  const nome_time = String(form.get("nome_time") ?? "").trim().slice(0, 40);
  const clube_coracao = String(form.get("clube_coracao") ?? "").trim().slice(0, 40);
  if (!nome) return "Digite seu nome.";
  if (!nome_time) return "Dê um nome ao seu time.";
  const uniforme = lerUniforme(form);
  if (typeof uniforme === "string") return uniforme;
  const { camisa, escudo } = uniforme;

  const { error } = await supabase
    .from("perfis")
    .update({ nome, nome_time, clube_coracao, camisa, escudo })
    .eq("id", user.id);
  if (error) return "Não deu para salvar.";

  revalidatePath("/", "layout");
  if (form.get("primeiro_acesso")) redirect("/");
  return "Salvo!";
}
