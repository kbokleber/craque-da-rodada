"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MODELOS_CAMISA, type Camisa } from "@/lib/futebol";

const COR = /^#[0-9a-f]{6}$/i;

export async function salvarPerfil(_: string | null, form: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Entre de novo.";

  const nome = String(form.get("nome") ?? "").trim().slice(0, 40);
  const nome_time = String(form.get("nome_time") ?? "").trim().slice(0, 40);
  const clube_coracao = String(form.get("clube_coracao") ?? "").trim().slice(0, 40);
  const modelo = String(form.get("modelo") ?? "lisa");
  const cor1 = String(form.get("cor1") ?? "");
  const cor2 = String(form.get("cor2") ?? "");

  if (!nome) return "Digite seu nome.";
  if (!nome_time) return "Dê um nome ao seu time.";
  if (!MODELOS_CAMISA.some((m) => m.id === modelo) || !COR.test(cor1) || !COR.test(cor2)) {
    return "Escolha a camisa.";
  }
  const camisa = { modelo, cor1, cor2 } as Camisa;

  const { error } = await supabase
    .from("perfis")
    .update({ nome, nome_time, clube_coracao, camisa })
    .eq("id", user.id);
  if (error) return "Não deu para salvar.";

  revalidatePath("/", "layout");
  if (form.get("primeiro_acesso")) redirect("/");
  return "Salvo!";
}
