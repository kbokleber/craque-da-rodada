import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { assinaturaValida } from "../src/lib/mercadopagoUtil.ts";

const segredo = "segredo-de-teste";
const assinar = (manifesto) => createHmac("sha256", segredo).update(manifesto).digest("hex");

test("assinatura do webhook", () => {
  const v1 = assinar("id:123456;request-id:abc-1;ts:1700000000;");
  assert.equal(assinaturaValida(`ts=1700000000,v1=${v1}`, "abc-1", "123456", segredo), true);
  assert.equal(assinaturaValida(`ts=1700000000,v1=${v1}`, "abc-2", "123456", segredo), false);
  assert.equal(assinaturaValida(`ts=1700000001,v1=${v1}`, "abc-1", "123456", segredo), false);
  assert.equal(assinaturaValida(null, "abc-1", "123456", segredo), false);
  assert.equal(assinaturaValida("lixo", "abc-1", "123456", segredo), false);
  // sem segredo cadastrado aceita (a confirmação sempre consulta a API)
  assert.equal(assinaturaValida(null, null, "1", ""), true);
});


test("assinatura com id de pedido (ORD...) em maiúsculas ou minúsculas", () => {
  const baixo = assinar("id:ord01abc;request-id:r1;ts:1;");
  const alto = assinar("id:ORD01ABC;request-id:r1;ts:1;");
  assert.equal(assinaturaValida(`ts=1,v1=${baixo}`, "r1", "ORD01ABC", segredo), true);
  assert.equal(assinaturaValida(`ts=1,v1=${alto}`, "r1", "ORD01ABC", segredo), true);
});

test("preço dos planos do PRO (12 meses com desconto)", async () => {
  const { totalPro, precoPlano } = await import("../src/lib/pagamentosUtil.ts");
  assert.equal(totalPro(9.9, 3), 29.7);
  assert.equal(precoPlano(10, 6, 20), 60);
  assert.equal(precoPlano(10, 12, 20), 96);
  assert.equal(precoPlano(10, 12, 0), 120);
  assert.equal(precoPlano(0.01, 12, 50), 0.06);
});
