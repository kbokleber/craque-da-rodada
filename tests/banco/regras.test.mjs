import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, ANA, BETO, CAIO, TITULARES, bancoNovo, escalar } from "./apoio.mjs";

test("escalação: salva o time e recusa o que fere a regra", (t) => {
  const b = bancoNovo(t);
  b.como(BETO, escalar({ reservas: [115] }));
  assert.equal(b.sistema("select custo from escalacoes"), "96.00");
  assert.equal(b.sistema("select count(*) filter (where reserva), count(*) from escalacao_jogadores"), "1|13");

  assert.throws(() => b.como(BETO, escalar({ formacao: "4-4-2" })), /A formação 4-4-2 pede/);
  assert.throws(() => b.como(BETO, escalar({ capitao: 112 })), /Escolha um capitão/);
  assert.throws(() => b.como(BETO, escalar({ jogadores: TITULARES.slice(1) })), /Escale 11 jogadores/);
  assert.throws(() => b.como(CAIO, escalar()), /inscrição ainda não foi liberada/);
  b.sistema("update jogadores set preco = 20 where id = 109");
  assert.throws(() => b.como(BETO, escalar()), /Time custa 108.00 e você tem 100/);
});

test("escalação: fecha no prazo, mesmo com a rodada ainda marcada como aberta", (t) => {
  const b = bancoNovo(t);
  b.sistema("update rodadas set fecha_em = now() - interval '1 minute' where numero = 1");
  assert.throws(() => b.como(BETO, escalar()), /O prazo para escalar esta rodada já acabou/);
});

test("pontuação: capitão vale 1,5x, reserva entra por quem não jogou e o preço muda", (t) => {
  const b = bancoNovo(t);
  b.como(BETO, escalar({ capitao: 109, reservas: [115] }));
  // 109 (capitão) fez gol = 8; 110 não jogou; 115 (reserva) deu assistência = 5; 101 e os do clube 2 só entraram
  b.sistema(`
    update rodadas set status = 'fechada' where numero = 1;
    update partidas set gols_mandante = 1, gols_visitante = 0, status = 'FINISHED' where id = 1;
    insert into scouts (rodada, jogador_id, api) values
      (1, 109, '{"G": 1}'), (1, 115, '{"A": 1}'), (1, 101, '{}'), (1, 201, '{}');
    select pontuar_rodada_sistema(1, 1)`);
  // técnico = média de 8, 5 e 0 = 4,33. Total: 8 x 1,5 + 5 + 0 + 4,33
  assert.equal(b.sistema("select pontos from escalacoes"), "21.33");
  assert.equal(b.sistema("select entrou from escalacao_jogadores where jogador_id = 115"), "t");
  assert.equal(b.sistema("select entrou from escalacao_jogadores where jogador_id = 110"), "f");
  // mínimo para valorizar de quem custa 8 é 2,7: 8 + (8 - 2,7) x 0,25
  assert.equal(b.sistema("select preco from jogadores where id = 109"), "9.33");
  assert.throws(() => b.sistema("select pontuar_rodada_sistema(1, 1)"), /já foi pontuada/);
});

test("ligas: sem PRO só cabe uma, e quem está de fora não vê os membros", (t) => {
  const b = bancoNovo(t);
  const criar = "select criar_liga('Outra liga', 1, 0, '', '')";
  assert.throws(() => b.como(BETO, criar), /Sem o PRO você participa de 1 liga/);
  b.sistema(`update perfis set pro = true, pro_ate = now() + interval '1 day' where id = '${BETO}'`);
  b.como(BETO, criar);
  assert.equal(b.como(ANA, "select count(*) from liga_membros where liga_id = 1"), "2");
  assert.equal(b.como(CAIO, "select count(*) from liga_membros"), "0");
});

test("PIX: o aviso repetido libera o PRO uma vez só, e a pessoa não se libera sozinha", (t) => {
  const b = bancoNovo(t);
  const pg = "11111111-1111-1111-1111-111111111111";
  b.sistema(`insert into pagamentos (id, tipo, usuario_id, valor, meses, mp_id) values ('${pg}', 'pro', '${BETO}', 30, 3, 'ORD1')`);
  const confirmar = `select confirmar_pagamento_mercadopago('${pg}', 'ORD1')`;

  assert.throws(() => b.como(BETO, confirmar), /permission denied/);
  assert.throws(() => b.como(BETO, `select confirmar_pagamento('${pg}')`), /Só o admin/);
  b.como(BETO, `update perfis set pro = true, pro_ate = now() + interval '1 year' where id = '${BETO}'`);
  assert.equal(b.sistema(`select pro, pro_ate is null from perfis where id = '${BETO}'`), "f|t");

  b.sistema(confirmar);
  b.sistema(confirmar);
  b.como(ADMIN, `select confirmar_pagamento('${pg}')`);
  assert.equal(
    b.sistema(`select pro, pro_ate between now() + interval '3 months' - interval '1 day' and now() + interval '3 months' from perfis where id = '${BETO}'`),
    "t|t",
  );
});
