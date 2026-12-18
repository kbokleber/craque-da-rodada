// Partes puras da integração com o Mercado Pago (testadas em tests/mercadopago.test.mjs).
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Confere a assinatura do aviso (x-signature) com a assinatura secreta do webhook.
 * Sem segredo cadastrado aceita o aviso: a confirmação sempre consulta a API do Mercado Pago antes de liberar.
 */
export function assinaturaValida(
  xSignature: string | null,
  xRequestId: string | null,
  dataId: string,
  segredo = process.env.MERCADOPAGO_WEBHOOK_SECRET,
) {
  if (!segredo) return true;
  if (!xSignature) return false;
  const partes = Object.fromEntries(
    xSignature.split(",").map((parte) => {
      const [k, ...v] = parte.split("=");
      return [k.trim(), v.join("=").trim()];
    }),
  );
  if (!partes.ts || !partes.v1) return false;
  const recebido = Buffer.from(partes.v1);
  // a documentação pede o id em minúsculas; os pedidos (ORD...) chegam em maiúsculas: aceita os dois
  return [...new Set([dataId.toLowerCase(), dataId])].some((id) => {
    let manifesto = `id:${id};`;
    if (xRequestId) manifesto += `request-id:${xRequestId};`;
    manifesto += `ts:${partes.ts};`;
    const esperado = Buffer.from(createHmac("sha256", segredo).update(manifesto).digest("hex"));
    return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
  });
}
