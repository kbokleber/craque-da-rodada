import assert from "node:assert/strict";
import { test } from "node:test";
import { casarFotos, notaClube, notaNome } from "../src/lib/fotosCasamento.ts";

const cartola = [
  { nomes: ["Pedro", "Pedro Guilherme Abreu dos Santos"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "f/pedro-fla" },
  { nomes: ["Pedro Rocha", "Pedro Rocha Neves"], clubeNome: "Coritiba", clubeSigla: "CFC", foto: "f/rocha" },
  { nomes: ["Pedro", "Pedro Henrique"], clubeNome: "Bahia", clubeSigla: "BAH", foto: "f/pedro-bah" },
  { nomes: ["Mendoza", "Stiven Mendoza"], clubeNome: "Athletico-PR", clubeSigla: "CAP", foto: "f/mendoza" },
  { nomes: ["Erick", "Erick Castro"], clubeNome: "Vitória", clubeSigla: "VIT", foto: "f/erick-vit" },
  { nomes: ["Erick", "Erick Pulga"], clubeNome: "Bahia", clubeSigla: "BAH", foto: "f/erick-bah" },
  { nomes: ["Arrascaeta", "Giorgian de Arrascaeta"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "f/arrasca" },
];

test("nomes", () => {
  assert.equal(notaNome("Pedro", ["Pedro"]), 3);
  assert.equal(notaNome("Stiven Mendoza", ["Mendoza", "Stiven Mendoza"]), 3);
  assert.equal(notaNome("Gabriel Magalhães", ["Gabriel", "Gabriel dos Santos Magalhães"]), 2);
  assert.equal(notaNome("Pedro", ["Pedro Rocha"]), 0);
});

test("clubes", () => {
  assert.ok(notaClube({ nome: "Manchester City", sigla: "MNC" }, { nome: "Man City", sigla: "MCI" }) >= 2);
  assert.equal(notaClube({ nome: "Flamengo", sigla: "FLA" }, { nome: "Fluminense", sigla: "FLU" }), 0);
  assert.equal(notaClube({ nome: "Red Bull Bragantino", sigla: "RBB" }, { nome: "Bragantino", sigla: "RBB" }), 2);
});

test("casa pelo nome e clube, sem confundir homônimos", () => {
  const r = casarFotos(
    [
      { id: 1, nome: "Pedro", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 2, nome: "Pedro Rocha", clubeNome: "Coritiba", clubeSigla: "CFC" },
      { id: 3, nome: "Stiven Mendoza", clubeNome: "Athletico-PR", clubeSigla: "CAP" },
      { id: 4, nome: "Erick", clubeNome: "Vitória", clubeSigla: "VIT" },
      { id: 5, nome: "Erick Pulga", clubeNome: "Bahia", clubeSigla: "BAH" },
      { id: 6, nome: "Giorgian de Arrascaeta", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 7, nome: "Pedro", clubeNome: "Grêmio", clubeSigla: "GRE" },
    ],
    cartola,
  );
  assert.equal(r.get(1), "f/pedro-fla");
  assert.equal(r.get(2), "f/rocha");
  assert.equal(r.get(3), "f/mendoza");
  assert.equal(r.get(4), "f/erick-vit");
  assert.equal(r.get(5), "f/erick-bah");
  assert.equal(r.get(6), "f/arrasca");
  assert.equal(r.has(7), false);
});

test("nome completo único casa mesmo com clube diferente (transferido)", () => {
  const r = casarFotos([{ id: 1, nome: "Pedro Rocha", clubeNome: "Remo", clubeSigla: "REM" }], cartola);
  assert.equal(r.get(1), "f/rocha");
});

test("mesma foto para dois atletas: nenhum fica com ela", () => {
  const r = casarFotos(
    [
      { id: 1, nome: "Pedro Rocha", clubeNome: "Remo", clubeSigla: "REM" },
      { id: 2, nome: "Pedro Rocha", clubeNome: "Santos", clubeSigla: "SAN" },
    ],
    cartola,
  );
  assert.equal(r.size, 0);
});

test("nome abreviado da API-Football", () => {
  assert.equal(notaNome("Giorgian de Arrascaeta", ["G. de Arrascaeta"]), 2);
  assert.equal(notaNome("Carlos Vinícius", ["C. Vinícius"]), 2);
  assert.equal(notaNome("Gabriel Barbosa", ["G. Arrascaeta"]), 0);
  assert.equal(notaNome("Pedro", ["P. Rocha"]), 0);
  const r = casarFotos(
    [{ id: 1, nome: "Giorgian de Arrascaeta", clubeNome: "Flamengo", clubeSigla: "FLA" }],
    [{ nomes: ["G. de Arrascaeta"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "af/1" }],
  );
  assert.equal(r.get(1), "af/1");
});

test("só o primeiro nome casa no mesmo clube, se for o único com esse nome", () => {
  const fonte = [
    { nomes: ["Saúl"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "af/saul" },
    { nomes: ["Gabriel"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "af/gabriel" },
  ];
  const r = casarFotos(
    [
      { id: 1, nome: "Saúl Ñíguez", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 2, nome: "Gabriel Werneck", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 3, nome: "Gabriel Amancio", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 4, nome: "Saúl Ñíguez", clubeNome: "Santos", clubeSigla: "SAN" },
    ],
    fonte,
  );
  assert.equal(r.get(1), "af/saul");
  assert.equal(r.has(2), false);
  assert.equal(r.has(3), false);
  assert.equal(r.has(4), false);
});

test("primeiro nome não casa se outro do clube (já com foto) tem o mesmo", () => {
  const r = casarFotos(
    [{ id: 2, nome: "Gabriel Werneck", clubeNome: "Flamengo", clubeSigla: "FLA" }],
    [{ nomes: ["Gabriel"], clubeNome: "Flamengo", clubeSigla: "FLA", foto: "af/gabi" }],
    [
      { id: 1, nome: "Gabriel Barbosa", clubeNome: "Flamengo", clubeSigla: "FLA" },
      { id: 2, nome: "Gabriel Werneck", clubeNome: "Flamengo", clubeSigla: "FLA" },
    ],
  );
  assert.equal(r.size, 0);
});
