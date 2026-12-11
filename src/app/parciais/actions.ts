"use server";

import { revalidatePath } from "next/cache";
import { exigirMembro } from "@/lib/sessao";

export async function adicionarAmigo(amigoId: string) {
  const { supabase, perfil } = await exigirMembro();
  if (!perfil.pro) return { ok: false, mensagem: "Comparar com amigos é um recurso PRO." };
  if (amigoId === perfil.id) return { ok: false, mensagem: "Você já aparece na comparação." };
  const { error } = await supabase.from("pro_amigos").insert({ usuario_id: perfil.id, amigo_id: amigoId });
  if (error && error.code !== "23505") return { ok: false, mensagem: error.message };
  revalidatePath("/parciais");
}

export async function removerAmigo(amigoId: string) {
  const { supabase, perfil } = await exigirMembro();
  await supabase.from("pro_amigos").delete().eq("usuario_id", perfil.id).eq("amigo_id", amigoId);
  revalidatePath("/parciais");
}
