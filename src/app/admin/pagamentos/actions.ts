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
  const desconto = Math.round(num(form.get("pro_desconto_campeonato") || "0"));
  if (!(pro >= 0) || !(patrocinio >= 0)) {
    return { ok: false, mensagem: "Confira os valores." };
  }
  if (!(desconto >= 0 && desconto <= 90)) {
    return { ok: false, mensagem: "O desconto do campeonato vai de 0 a 90%." };
  }
  const { error } = await supabase
    .from("configuracao")
    .update({
      pro_valor: pro,
      patrocinio_valor: patrocinio,
      pro_desconto_campeonato: desconto,
    })
    .eq("id", 1);
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/admin/pagamentos");
  revalidatePath("/pro");
  revalidatePath("/patrocinar");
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
