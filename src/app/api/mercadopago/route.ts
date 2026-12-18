import { ID_MP, assinaturaValida, conferirPagamentoMP } from "@/lib/mercadopago";

/**
 * Aviso do Mercado Pago (webhook, tópico Order) quando um pedido muda.
 * O site nunca confia no conteúdo do aviso: sempre confere o pedido na API antes de liberar.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  let corpo: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    corpo = await request.json();
  } catch {
    // alguns avisos vêm só com a query string
  }
  const tipo = corpo.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const id = String(url.searchParams.get("data.id") ?? corpo.data?.id ?? url.searchParams.get("id") ?? "");
  if (tipo !== "order" || !ID_MP.test(id)) return Response.json({ ok: true });

  if (!assinaturaValida(request.headers.get("x-signature"), request.headers.get("x-request-id"), id)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  try {
    await conferirPagamentoMP(id);
  } catch (e) {
    console.error("webhook Mercado Pago", e);
    // 500 faz o Mercado Pago tentar de novo mais tarde
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}
