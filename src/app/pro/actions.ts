"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** "Já paguei o PRO": avisa o admin, que confere o PIX e libera. */
export async function informarPagamentoPro() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("informar_pagamento_pro");
  revalidatePath("/pro");
  return error ? { ok: false, mensagem: error.message } : null;
}
