import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Pagamento } from "@/lib/pagamentos";
import { textoMeses } from "@/lib/pagamentosUtil";

export { assinaturaValida } from "@/lib/mercadopagoUtil";

// API de Orders (a de Payments vai ser descontinuada)
const API = "https://api.mercadopago.com/v1/orders";
// tempo para pagar o PIX gerado (mínimo do Mercado Pago: 30 min); depois disso a página gera outro
const VALIDADE_MIN = 30;

/** O pagamento automático só liga com o Access Token de produção cadastrado no servidor. */
export function mercadoPagoAtivo() {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN);
}

type PedidoMP = {
  id: string; // ORD01...
  // action_required (esperando o PIX), processed (pago), canceled, failed, refunded...
  status: string;
  status_detail: string; // accredited quando o dinheiro caiu
  external_reference: string | null;
  total_amount: string;
  total_paid_amount?: string;
  transactions?: {
    payments?: { payment_method?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string } }[];
  };
};

/** Número do pedido no Mercado Pago (ORD...). */
export const ID_MP = /^[A-Za-z0-9]{1,64}$/;

async function chamar<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Mercado Pago respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()) as T;
}

/** Texto da venda no Mercado Pago: "Assinatura PRO · 3 meses" ou "Patrocínio · Empresa". */
function descricaoPadrao(p: Pagamento) {
  return p.tipo === "pro" ? `Craque da Rodada · Assinatura PRO · ${textoMeses(p.meses ?? 1)}` : "Craque da Rodada · Patrocínio";
}

/**
 * Garante um PIX válido para o pedido: reaproveita o que ainda não venceu, senão gera outro no Mercado Pago.
 * Devolve o pedido atualizado.
 */
export async function garantirPix(p: Pagamento, descricao = descricaoPadrao(p)): Promise<Pagamento> {
  if (p.status !== "aguardando" && p.status !== "informado") return p;
  if (p.mp_id && p.pix_copia_cola && p.pix_expira && new Date(p.pix_expira).getTime() > Date.now() + 60_000) return p;

  const db = createAdminClient();
  const salvar = async (novo: Partial<Pagamento>) => {
    const { error } = await db.from("pagamentos").update(novo).eq("id", p.id);
    if (error) throw new Error(error.message);
    return { ...p, ...novo };
  };

  // pedido criado, mas o Mercado Pago ainda estava gerando o PIX: busca de novo o mesmo pedido
  if (p.mp_id && !p.pix_copia_cola && p.pix_expira && new Date(p.pix_expira).getTime() > Date.now() + 60_000) {
    const mp = await chamar<PedidoMP>(`${API}/${encodeURIComponent(p.mp_id)}`);
    const dados = mp.transactions?.payments?.[0]?.payment_method;
    if (!dados?.qr_code) return p;
    return salvar({ pix_copia_cola: dados.qr_code, pix_qr: dados.qr_code_base64 ?? null });
  }

  const expira = new Date(Date.now() + VALIDADE_MIN * 60_000);
  const valor = Number(p.valor).toFixed(2);
  const mp = await chamar<PedidoMP>(API, {
    method: "POST",
    headers: { "X-Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      type: "online",
      processing_mode: "automatic",
      total_amount: valor,
      external_reference: p.id,
      // aparece no detalhe da venda no Mercado Pago (o extrato só mostra "Venda com Pix")
      description: descricao.slice(0, 250),
      items: [{ title: descricao.slice(0, 250), unit_price: valor, quantity: 1 }],
      transactions: {
        payments: [
          { amount: valor, payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: `PT${VALIDADE_MIN}M` },
        ],
      },
      payer: { email: p.email || "pagador@craquedarodada.com.br", first_name: p.nome || undefined },
    }),
  });
  // o QR code pode ainda não ter vindo (o Mercado Pago gera em segundo plano): guarda o pedido e busca depois
  const dados = mp.transactions?.payments?.[0]?.payment_method;
  return salvar({
    mp_id: String(mp.id),
    pix_copia_cola: dados?.qr_code ?? null,
    pix_qr: dados?.qr_code_base64 ?? null,
    pix_expira: expira.toISOString(),
  });
}

/**
 * Confere na API do Mercado Pago se o PIX foi pago e, se foi, libera (PRO ou logo).
 * É o único caminho de confirmação automática: o aviso do webhook só diz "olhe o pagamento X".
 * Devolve true se o pedido ficou confirmado.
 */
export async function conferirPagamentoMP(mpId: string): Promise<boolean> {
  if (!mercadoPagoAtivo() || !ID_MP.test(mpId)) return false;
  const mp = await chamar<PedidoMP>(`${API}/${encodeURIComponent(mpId)}`);
  if (mp.status !== "processed" || mp.status_detail !== "accredited" || !mp.external_reference) return false;

  const db = createAdminClient();
  const { data: p, error: erroBusca } = await db
    .from("pagamentos")
    .select("id, valor, status, mp_id")
    .eq("id", mp.external_reference)
    .maybeSingle<Pick<Pagamento, "id" | "valor" | "status" | "mp_id">>();
  // falha do banco: erro (o webhook responde 500 e o Mercado Pago tenta de novo)
  if (erroBusca) throw new Error(erroBusca.message);
  if (!p) return false;
  if (p.status === "confirmado") return true;
  // pedido pago com valor menor que o pedido não libera (fica para o admin olhar)
  if (Number(mp.total_paid_amount ?? mp.total_amount) + 0.001 < Number(p.valor)) return false;

  // o pedido pode ter gerado outro PIX depois (o anterior venceu, mas foi pago): vale o que foi pago
  if (p.mp_id !== String(mp.id)) {
    const { error } = await db.from("pagamentos").update({ mp_id: String(mp.id) }).eq("id", p.id);
    if (error) throw new Error(error.message);
  }
  const { error } = await db.rpc("confirmar_pagamento_mercadopago", { p_pagamento: p.id, p_mp_id: String(mp.id) });
  if (error) throw new Error(error.message);
  return true;
}
