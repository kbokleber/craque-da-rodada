import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { limparCodigo } from "@/lib/convite";

export type LigaDoConvite = {
  id: number;
  nome: string;
  taxa_inscricao: number | string | null;
  chave_pix: string | null;
  instrucoes_pagamento: string | null;
  campeonato_id: number | null;
  campeonatos: { nome: string } | null;
};

/**
 * Liga de um código de convite, para mostrar o nome e o campeonato antes da pessoa entrar.
 * Usa a chave de serviço porque quem abre o convite ainda não faz parte da liga (nem tem login).
 */
export async function buscarLigaDoConvite(codigo: unknown): Promise<LigaDoConvite | null> {
  const c = limparCodigo(codigo);
  if (!c) return null;
  const { data } = await createAdminClient()
    .from("ligas")
    .select("id, nome, taxa_inscricao, chave_pix, instrucoes_pagamento, campeonato_id, campeonatos(nome)")
    .eq("codigo_convite", c)
    .maybeSingle<LigaDoConvite>();
  return data ?? null;
}

/** Erro do banco quando a pessoa sem PRO já chegou no limite de ligas do campeonato. */
export function ehLimiteDeLigas(error: { hint?: string | null } | null | undefined) {
  return error?.hint === "limite_ligas";
}

/**
 * Entra a pessoa logada na liga do convite. Devolve a liga (para abrir o app já no campeonato dela),
 * "limite" se ela já chegou no limite de ligas sem PRO, ou null se o convite não vale mais.
 */
export async function entrarNaLigaDoConvite(
  supabase: SupabaseClient,
  codigo: unknown,
): Promise<LigaDoConvite | "limite" | null> {
  const c = limparCodigo(codigo);
  if (!c) return null;
  const { data: entrou, error } = await supabase.rpc("entrar_com_convite", { p_codigo: c });
  if (ehLimiteDeLigas(error)) return "limite";
  if (error) console.error("[convite] falha ao entrar:", error.code, error.message);
  if (error || !entrou) return null;
  return buscarLigaDoConvite(c);
}

/** A pessoa já está nesta liga? E com a inscrição paga? */
export async function situacaoNaLiga(ligaId: number, usuarioId: string) {
  const { data } = await createAdminClient()
    .from("liga_membros")
    .select("inscricao_paga")
    .eq("liga_id", ligaId)
    .eq("usuario_id", usuarioId)
    .maybeSingle<{ inscricao_paga: boolean }>();
  return data ? { membro: true, paga: data.inscricao_paga } : { membro: false, paga: false };
}

export function cobraInscricao(liga: Pick<LigaDoConvite, "taxa_inscricao">) {
  return Number(liga.taxa_inscricao) > 0;
}
