"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirCadastrado } from "@/lib/sessao";
import { configPagamentos, type Pagamento } from "@/lib/pagamentos";
import { conferirPagamentoMP, garantirPix, mercadoPagoAtivo } from "@/lib/mercadopago";

/** "Já paguei o PRO": avisa o admin, que confere o PIX e libera. */
export async function informarPagamentoPro() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("informar_pagamento_pro");
  revalidatePath("/pro");
  return error ? { ok: false, mensagem: error.message } : null;
}

/** Pedido de PRO ainda não pago da pessoa (para reaproveitar o PIX). */
async function pedidoAberto(usuarioId: string) {
  const { data } = await createAdminClient()
    .from("pagamentos")
    .select("*")
    .eq("usuario_id", usuarioId)
    .eq("tipo", "pro")
    .eq("status", "aguardando")
    .not("mp_id", "is", null)
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle<Pagamento>();
  return data;
}

/** "Pagar com PIX": gera (ou renova) o PIX do PRO no Mercado Pago. */
export async function gerarPixPro() {
  if (!mercadoPagoAtivo()) return { ok: false, mensagem: "O pagamento automático ainda não está ligado." };
  const { perfil } = await exigirCadastrado();
  const config = await configPagamentos();
  if (!config || config.pro_valor <= 0) return { ok: false, mensagem: "O PRO ainda não está à venda." };

  const db = createAdminClient();
  let pedido = await pedidoAberto(perfil.id);
  // preço mudou desde o último PIX: começa um pedido novo. O antigo fica como está (sem recusar),
  // para ainda ser liberado se o PIX dele já tiver sido pago e o aviso estiver atrasado.
  if (pedido && Number(pedido.valor) !== config.pro_valor) {
    if (pedido.mp_id && (await conferirPagamentoMP(pedido.mp_id).catch(() => false))) {
      revalidatePath("/pro");
      return null;
    }
    pedido = null;
  }
  if (!pedido) {
    const { data, error } = await db
      .from("pagamentos")
      .insert({
        tipo: "pro",
        usuario_id: perfil.id,
        nome: perfil.nome || perfil.nome_time || "",
        email: perfil.email ?? "",
        valor: config.pro_valor,
      })
      .select("*")
      .single<Pagamento>();
    if (error || !data) return { ok: false, mensagem: "Não deu para criar o pedido. Tente de novo." };
    pedido = data;
  }
  try {
    await garantirPix(pedido);
  } catch (e) {
    console.error("PIX do PRO", e);
    return { ok: false, mensagem: "Não deu para gerar o PIX agora. Tente de novo em instantes." };
  }
  revalidatePath("/pro");
  return null;
}

/** "Já paguei" (PIX do Mercado Pago): confere na hora se o pagamento caiu. */
export async function conferirPixPro() {
  const { perfil } = await exigirCadastrado();
  const pedido = await pedidoAberto(perfil.id);
  if (!pedido?.mp_id) return null;
  try {
    if (await conferirPagamentoMP(pedido.mp_id)) {
      revalidatePath("/pro");
      return null;
    }
  } catch {
    return { ok: false, mensagem: "Não deu para conferir agora. Tente de novo em instantes." };
  }
  return { ok: false, mensagem: "Ainda não recebemos o PIX. Se já pagou, aguarde alguns segundos." };
}
