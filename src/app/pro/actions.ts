"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirCadastrado } from "@/lib/sessao";
import {
  MESES_PRO,
  configPagamentos,
  mesesAteFimDoCampeonato,
  totalPro,
  totalProCampeonato,
  type Pagamento,
} from "@/lib/pagamentos";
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

/** "Pagar com PIX": gera (ou renova) o PIX do PRO no Mercado Pago, por 1, 3, 6 ou 12 meses. */
export async function gerarPixPro(plano: number | "campeonato") {
  if (plano !== "campeonato" && !(MESES_PRO as readonly number[]).includes(plano)) {
    return { ok: false, mensagem: "Escolha por quantos meses." };
  }
  if (!mercadoPagoAtivo()) return { ok: false, mensagem: "O pagamento automático ainda não está ligado." };
  const { perfil, camp } = await exigirCadastrado();
  const config = await configPagamentos();
  if (!config || config.pro_valor <= 0) return { ok: false, mensagem: "O PRO ainda não está à venda." };

  // campeonato inteiro: os meses até a última rodada, com o desconto do admin
  let meses: number;
  let total: number;
  if (plano === "campeonato") {
    const restantes = await mesesAteFimDoCampeonato(camp);
    if (!restantes) return { ok: false, mensagem: "O campeonato não tem rodadas marcadas pela frente." };
    meses = restantes;
    total = totalProCampeonato(config.pro_valor, meses, config.pro_desconto_campeonato);
  } else {
    meses = plano;
    total = totalPro(config.pro_valor, meses);
  }

  const db = createAdminClient();
  let pedido = await pedidoAberto(perfil.id);
  // preço ou meses mudaram desde o último PIX: começa um pedido novo. O antigo fica como está (sem recusar),
  // para ainda ser liberado se o PIX dele já tiver sido pago e o aviso estiver atrasado.
  if (pedido && (Number(pedido.valor) !== total || (pedido.meses ?? 1) !== meses)) {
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
        valor: total,
        meses,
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

/** "Trocar": descarta o PIX em aberto (ainda não pago) para escolher outro plano. */
export async function trocarPlano() {
  const { perfil } = await exigirCadastrado();
  const pedido = await pedidoAberto(perfil.id);
  if (pedido?.mp_id) {
    // já pago (aviso atrasado): libera em vez de descartar
    if (await conferirPagamentoMP(pedido.mp_id).catch(() => false)) {
      revalidatePath("/pro");
      return null;
    }
    // só some da tela: o pedido continua aberto e ainda libera se o PIX cair
    await createAdminClient().from("pagamentos").update({ pix_expira: new Date().toISOString() }).eq("id", pedido.id);
  }
  revalidatePath("/pro");
  return null;
}
