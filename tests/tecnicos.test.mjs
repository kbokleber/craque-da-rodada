import test from "node:test";
import assert from "node:assert/strict";
import { jogosDesde, mesmoTecnico } from "../src/lib/tecnicos.ts";

test("reconhece o mesmo técnico escrito de outro jeito", () => {
  assert.ok(mesmoTecnico("S. Aluko", "Sone Aluko"));
  assert.ok(mesmoTecnico("Lacerda Rafael", "Rafael Lacerda"));
  assert.ok(mesmoTecnico("Marcao", "Marcão"));
  assert.ok(!mesmoTecnico("Gary O'Neil", "Sone Aluko"));
  assert.ok(!mesmoTecnico("Rafael Guanaes", "Rafael Lacerda"));
  assert.ok(!mesmoTecnico("Bruno Saltor", "Roberto De Zerbi"));
});

test("conta só os jogos a partir da estreia, no dia de Brasília", () => {
  const datas = ["2026-11-08T16:30:00Z", "2026-11-22T01:00:00Z", "2026-11-22T16:30:00Z", "2026-11-29T15:00:00Z"];
  assert.equal(jogosDesde(datas, "2026-11-22"), 2);
  assert.equal(jogosDesde(datas, "2026-08-01"), 4);
});
