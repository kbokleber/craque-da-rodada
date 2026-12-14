"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Resultado } from "@/app/admin/actions";
import { exigirLogadoParaCriarLiga } from "@/lib/sessao";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";

function num(v: FormDataEntryValue | null) {
  return Number(String(v ?? "").replace(",", "."));
}

/** Qualquer pessoa com conta cria uma liga e vira dona dela (no primeiro acesso, o perfil nasce junto). */
export async function criarLiga(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, perfil } = await exigirLogadoParaCriarLiga();
  const nome = String(form.get("nome") ?? "").trim();
  const taxa = num(form.get("taxa_inscricao"));
  const campeonato = num(form.get("campeonato_id"));
  if (!nome || !(taxa >= 0)) return { ok: false, mensagem: "Dê um nome e confira a taxa." };
  if (!Number.isInteger(campeonato) || campeonato <= 0) return { ok: false, mensagem: "Escolha o campeonato." };

  const { data: id, error } = await supabase.rpc("criar_liga", {
    p_nome: nome,
    p_campeonato: campeonato,
    p_taxa: taxa,
    p_chave_pix: String(form.get("chave_pix") ?? ""),
    p_instrucoes: String(form.get("instrucoes_pagamento") ?? ""),
  });
  if (error || !id) {
    if (error) console.error("[liga] falha ao criar:", error.code, error.message);
    return { ok: false, mensagem: error?.code === "P0001" ? error.message : "Não deu para criar a liga. Tente de novo." };
  }

  // abre o app no campeonato da liga nova
  (await cookies()).set(COOKIE_CAMPEONATO, String(campeonato), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
  revalidatePath("/", "layout");
  // primeiro acesso: monta o time e escolhe o uniforme antes (o app leva sozinho), depois cai na liga
  redirect(perfil ? `/ligas/${id}?nova=1` : "/cadastro");
}
