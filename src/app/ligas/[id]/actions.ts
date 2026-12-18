"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Resultado } from "@/app/admin/actions";
import { exigirGerenciarLiga } from "@/lib/sessao";

const ok = (mensagem: string): Resultado => ({ ok: true, mensagem });
const erro = (mensagem: string): Resultado => ({ ok: false, mensagem });

function num(v: FormDataEntryValue | null) {
  return Number(String(v ?? "").replace(",", "."));
}

/** Mensagem dos avisos das funções do banco (raise exception, já em português); o resto vira a padrão. */
function mensagemDoBanco(e: { code?: string; message: string }, padrao: string) {
  return e.code === "P0001" ? e.message : padrao;
}

function dadosLiga(form: FormData) {
  const taxa = num(form.get("taxa_inscricao"));
  return {
    nome: String(form.get("nome") ?? "").trim().slice(0, 60),
    taxa_inscricao: taxa >= 0 ? taxa : NaN,
    chave_pix: String(form.get("chave_pix") ?? "").trim(),
    instrucoes_pagamento: String(form.get("instrucoes_pagamento") ?? "").trim(),
  };
}

const atualizar = (ligaId: number) => {
  revalidatePath(`/ligas/${ligaId}`);
  revalidatePath(`/ligas/${ligaId}/pagamentos`);
  revalidatePath("/ligas");
  revalidatePath("/admin/ligas");
};

export async function salvarLiga(_: Resultado, form: FormData): Promise<Resultado> {
  const id = num(form.get("id"));
  const { supabase } = await exigirGerenciarLiga(id);
  const dados = dadosLiga(form);
  if (!dados.nome || Number.isNaN(dados.taxa_inscricao)) return erro("Dê um nome e confira a taxa.");
  const { error } = await supabase.rpc("salvar_liga", {
    p_liga: id,
    p_nome: dados.nome,
    p_taxa: dados.taxa_inscricao,
    p_chave_pix: dados.chave_pix,
    p_instrucoes: dados.instrucoes_pagamento,
  });
  if (error) return erro(mensagemDoBanco(error, "Não deu para salvar. Tente de novo."));
  revalidatePath("/", "layout");
  return ok("Liga salva.");
}

/**
 * Exclui a liga (dono ou admin). Apaga em cascata participações, convites e patrocínios da liga.
 * Confere de novo, no servidor, o nome digitado na confirmação.
 * Sem `voltarPara`, fica na página atual (as listas se atualizam).
 */
export async function excluirLiga(ligaId: number, nomeDigitado: string, voltarPara?: string): Promise<Resultado> {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  const { data: liga } = await supabase.from("ligas").select("nome").eq("id", ligaId).maybeSingle();
  if (!liga) return erro("Liga não encontrada.");
  if (String(nomeDigitado ?? "").trim().toLowerCase() !== liga.nome.trim().toLowerCase())
    return erro("O nome digitado não confere com o nome da liga.");
  const { error } = await supabase.from("ligas").delete().eq("id", ligaId);
  if (error) return erro("Não deu para excluir a liga.");
  atualizar(ligaId);
  if (voltarPara) redirect(voltarPara);
  return ok("Liga excluída.");
}

export async function gerarNovoConvite(ligaId: number) {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  await supabase.rpc("gerar_novo_convite", { p_liga: ligaId });
  atualizar(ligaId);
}

export async function marcarPagamento(ligaId: number, usuarioId: string, pago: boolean) {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  await supabase.rpc("marcar_pagamento_liga", { p_liga: ligaId, p_usuario: usuarioId, p_pago: pago });
  atualizar(ligaId);
}

export async function removerDaLiga(ligaId: number, usuarioId: string) {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  await supabase.from("liga_membros").delete().eq("liga_id", ligaId).eq("usuario_id", usuarioId);
  atualizar(ligaId);
}

/** Convida alguém que já divide outra liga com a dona. A pessoa aceita ou recusa no app. */
export async function convidarConhecido(ligaId: number, usuarioId: string): Promise<Resultado | undefined> {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  const { data, error } = await supabase.rpc("convidar_para_liga", { p_liga: ligaId, p_usuario: usuarioId });
  if (error) return erro(mensagemDoBanco(error, "Não deu para convidar. Tente de novo."));
  if (data === "ja_na_liga") return erro("Essa pessoa já está na liga.");
  atualizar(ligaId);
}

/** Convida pelo e-mail exato. A resposta é a mesma tenha a pessoa conta ou não. */
export async function convidarPorEmail(_: Resultado, form: FormData): Promise<Resultado> {
  const ligaId = num(form.get("liga_id"));
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) return erro("Digite o e-mail da pessoa.");
  const { supabase } = await exigirGerenciarLiga(ligaId);
  const { error } = await supabase.rpc("convidar_para_liga", { p_liga: ligaId, p_email: email });
  if (error) return erro(mensagemDoBanco(error, "Não deu para convidar. Tente de novo."));
  atualizar(ligaId);
  return ok(
    `Convite guardado para ${email}. Quando a pessoa entrar no app com esse e-mail, o convite aparece para ela aceitar. Se ela ainda não tem conta, mande também o link de convite acima.`,
  );
}

export async function cancelarConvite(ligaId: number, usuarioId: string) {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  await supabase.from("liga_convites").delete().eq("liga_id", ligaId).eq("usuario_id", usuarioId);
  atualizar(ligaId);
}

export async function cancelarConviteEmail(ligaId: number, email: string) {
  const { supabase } = await exigirGerenciarLiga(ligaId);
  await supabase.from("liga_convites_email").delete().eq("liga_id", ligaId).eq("email", email);
  atualizar(ligaId);
}
