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

test("preço do PRO por meses e pelo campeonato com desconto", async () => {
  const { totalPro, totalProCampeonato } = await import("../src/lib/pagamentosUtil.ts");
  assert.equal(totalPro(9.9, 3), 29.7);
  assert.equal(totalPro(0.01, 12), 0.12);
  assert.equal(totalProCampeonato(10, 8, 20), 64);
  assert.equal(totalProCampeonato(10, 8, 0), 80);
  assert.equal(totalProCampeonato(0.01, 1, 50), 0.01);
});

test("meses de calendário até a última rodada", async () => {
  const { mesesAte } = await import("../src/lib/pagamentosUtil.ts");
  const d = (s) => new Date(s);
  // 60 dias, mas 2 meses de calendário só chegam a 01/03: precisa de 3
  assert.equal(mesesAte(d("2027-01-01T12:00:00Z"), d("2027-03-02T12:00:00Z")), 3);
  assert.equal(mesesAte(d("2027-01-01T12:00:00Z"), d("2027-03-01T12:00:00Z")), 2);
  assert.equal(mesesAte(d("2027-01-31T12:00:00Z"), d("2027-02-28T12:00:00Z")), 1);
  assert.equal(mesesAte(d("2027-05-01T12:00:00Z"), d("2028-12-01T12:00:00Z")), 12);
  assert.equal(mesesAte(d("2027-05-01T12:00:00Z"), d("2027-04-01T12:00:00Z")), null);
});
