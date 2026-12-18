import assert from "node:assert/strict";
import { test } from "node:test";
import { crc16, gerarPixCopiaECola, normalizarChavePix } from "../src/lib/pix.ts";

test("CRC do exemplo do manual do Banco Central", () => {
  const corpo =
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
  assert.equal(crc16(corpo), "1D3D");
});

test("Pix copia e cola com valor e identificador", () => {
  const pix = gerarPixCopiaECola({ chave: "Kleber@Email.com", valor: 100, nome: "Liga do Kléber!", identificador: "L12-ab_cd" });
  assert.ok(pix.startsWith("000201"));
  assert.ok(pix.includes("0014br.gov.bcb.pix0116kleber@email.com"));
  assert.ok(pix.includes("5406100.00"));
  assert.ok(pix.includes("5914LIGA DO KLEBER"));
  assert.ok(pix.includes("62110507L12abcd"));
  assert.equal(pix.slice(-4), crc16(pix.slice(0, -4)));
  assert.equal(gerarPixCopiaECola({ chave: "", valor: 100, nome: "x" }), null);
  assert.equal(gerarPixCopiaECola({ chave: "a@b.c", valor: 0, nome: "x" }), null);
});

test("formatos de chave Pix", () => {
  assert.equal(normalizarChavePix("529.982.247-25"), "52998224725");
  assert.equal(normalizarChavePix("52998224725"), "52998224725");
  assert.equal(normalizarChavePix("(11) 98765-4321"), "+5511987654321");
  assert.equal(normalizarChavePix("11987654321"), "+5511987654321");
  assert.equal(normalizarChavePix("+55 11 98765-4321"), "+5511987654321");
  assert.equal(normalizarChavePix("12.345.678/0001-95"), "12345678000195");
  assert.equal(normalizarChavePix("123E4567-E12B-12D1-A456-426655440000"), "123e4567-e12b-12d1-a456-426655440000");
  assert.equal(normalizarChavePix("abc"), null);
});
