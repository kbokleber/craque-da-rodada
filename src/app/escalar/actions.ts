"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function salvarEscalacao(formacao: string, jogadores: number[], capitao: number) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("salvar_escalacao", {
    p_formacao: formacao,
    p_jogadores: jogadores,
    p_capitao: capitao,
  });
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/");
  return { ok: true, mensagem: "Time salvo! Boa sorte na rodada." };
}
