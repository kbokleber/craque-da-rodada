"use server";

import { revalidatePath } from "next/cache";
import { exigirMembro } from "@/lib/sessao";

export async function salvarEscalacao(
  formacao: string,
  jogadores: number[],
  capitao: number,
  reservas: number[],
  luxo: number | null,
) {
  // o campeonato vem da sessão (o que a pessoa está vendo), não da tela
  const { supabase, camp } = await exigirMembro();
  const { error } = await supabase.rpc("salvar_escalacao", {
    p_formacao: formacao,
    p_jogadores: jogadores,
    p_capitao: capitao,
    p_reservas: reservas,
    p_luxo: luxo,
    p_campeonato: camp,
  });
  if (error) return { ok: false, mensagem: error.message };
  revalidatePath("/");
  return { ok: true, mensagem: "Time salvo! Boa sorte na rodada." };
}
