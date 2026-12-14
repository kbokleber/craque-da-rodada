"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import type { Resultado } from "../actions";

/** "19,90", "1.234,50" ou "19.9" (como o banco devolve). */
function num(v: FormDataEntryValue | null) {
  const texto = String(v ?? "").trim();
  return Number(texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto);
}

export async function salvarPrecos(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const pro = num(form.get("pro_valor"));
  const patrocinio = num(form.get("patrocinio_valor"));
  const dias = Math.round(num(form.get("patrocinio_dias")));
  if (!(pro >= 0) || !(patrocinio >= 0) || !(dias >= 1 && dias <= 3650)) {
    return { ok: false, mensagem: "Confira os valores." };
  }
  const { error } = await supabase
    .from("configuracao")
    .update({
      chave_pix: String(form.get("chave_pix") ?? "").trim().slice(0, 140),
      pro_valor: pro,
      patrocinio_valor: patrocinio,
      patrocinio_dias: dias,
    })
    .eq("id", 1);
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/admin/pagamentos");
  return { ok: true, mensagem: "Salvo." };
}

export async function confirmarPagamento(id: string): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.rpc("confirmar_pagamento", { p_pagamento: id });
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/", "layout");
  return null;
}

export async function recusarPagamento(id: string): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase
    .from("pagamentos")
    .update({ status: "recusado", resolvido_em: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["aguardando", "informado"]);
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/", "layout");
  return null;
}
