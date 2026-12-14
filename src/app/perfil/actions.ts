"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  FORMATOS_ESCUDO,
  MODELOS_CAMISA,
  PADROES_ESCUDO,
  SIMBOLOS_ESCUDO,
  type Camisa,
  type Escudo,
} from "@/lib/futebol";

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

  const escudo = {
    formato: String(form.get("escudo_formato") ?? ""),
    padrao: String(form.get("escudo_padrao") ?? ""),
    simbolo: String(form.get("escudo_simbolo") ?? ""),
    cor1: String(form.get("escudo_cor1") ?? ""),
    cor2: String(form.get("escudo_cor2") ?? ""),
    cor3: String(form.get("escudo_cor3") ?? ""),
    sigla: String(form.get("escudo_sigla") ?? "")
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 3)
      .toUpperCase(),
  } as Escudo;
  if (
    !FORMATOS_ESCUDO.some((f) => f.id === escudo.formato) ||
    !PADROES_ESCUDO.some((p) => p.id === escudo.padrao) ||
    !SIMBOLOS_ESCUDO.some((s) => s.id === escudo.simbolo) ||
    ![escudo.cor1, escudo.cor2, escudo.cor3].every((c) => COR.test(c))
  ) {
    return "Monte o escudo.";
  }

  const { error } = await supabase
    .from("perfis")
    .update({ nome, nome_time, clube_coracao, camisa, escudo })
    .eq("id", user.id);
  if (error) return "Não deu para salvar.";

  revalidatePath("/", "layout");
  if (form.get("primeiro_acesso")) redirect("/");
  return "Salvo!";
}
