import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import process from "node:process";
import { test, beforeEach } from "node:test";
import {
  SEM_TEXTO, capturarErroDeRequisicao, enviar, filtrarEvento, lerConfig, montarEnvelope, montarEvento,
  quadrosDaPilha, reiniciarLimites, rotaNormalizada,
} from "../src/lib/monitoramento.ts";
import { onRequestError } from "../src/instrumentation.ts";

const DSN = "https://chavepublica123@logs.exemplo.com.br/7";
const ENV = { GLITCHTIP_DSN: DSN, SOURCE_COMMIT: "ABCDEF1234567890ABCDEF1234567890ABCDEF12" };
const ID = { ambiente: "production", release: "craque-da-rodada@abcdef123456" };

beforeEach(() => reiniciarLimites());

// ---------------------------------------------------------------- liga só com DSN, fora de teste

test("sem GLITCHTIP_DSN fica desligado", () => {
  assert.equal(lerConfig({}), null);
  assert.equal(lerConfig({ GLITCHTIP_DSN: "   " }), null);
});

test("DSN inválida ou sem https fica desligada", () => {
  for (const dsn of ["lixo", "http://k@logs.exemplo.com.br/7", "https://logs.exemplo.com.br/7", "https://k@logs.exemplo.com.br/abc", "https://k@logs.exemplo.com.br/"]) {
    assert.equal(lerConfig({ GLITCHTIP_DSN: dsn }), null, dsn);
  }
});

test("durante os testes não liga, mesmo com DSN", () => {
  assert.equal(lerConfig({ ...ENV, NODE_ENV: "test" }), null);
  assert.equal(lerConfig({ ...ENV, NODE_TEST_CONTEXT: "child-v8" }), null);
  // O próprio runner de testes do Node marca o ambiente: o código de produção também fica desligado aqui.
  assert.equal(lerConfig({ ...ENV, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT }), process.env.NODE_TEST_CONTEXT ? null : lerConfig(ENV));
});

test("com DSN válida liga, com versão e ambiente só no formato permitido", () => {
  const c = lerConfig({ ...ENV, GLITCHTIP_AMBIENTE: "staging" });
  assert.equal(c.origem, "https://logs.exemplo.com.br");
  assert.equal(c.projeto, "7");
  assert.deepEqual(c.identidade, { ambiente: "staging", release: "craque-da-rodada@abcdef123456" });
  assert.equal(lerConfig({ GLITCHTIP_DSN: DSN, GLITCHTIP_AMBIENTE: "a b<script>" }).identidade.ambiente, "production");
  assert.equal(lerConfig({ GLITCHTIP_DSN: DSN, SOURCE_COMMIT: "../../x" }).identidade.release, "craque-da-rodada@desconhecido");
});

test("sem a variável, o gancho do Next não envia nada nem carrega o monitoramento", async () => {
  const antes = process.env.GLITCHTIP_DSN;
  delete process.env.GLITCHTIP_DSN;
  let chamou = false;
  const original = globalThis.fetch;
  globalThis.fetch = () => { chamou = true; return Promise.resolve(new Response("")); };
  try {
    assert.equal(await onRequestError(new Error("x"), {}, {}), undefined);
  } finally {
    globalThis.fetch = original;
    if (antes !== undefined) process.env.GLITCHTIP_DSN = antes;
  }
  assert.equal(chamou, false);
});

test("capturarErroDeRequisicao sem DSN devolve falso e não chama o transporte", async () => {
  let chamou = false;
  const ok = await capturarErroDeRequisicao(new Error("x"), {}, {}, {}, () => { chamou = true; });
  assert.equal(ok, false);
  assert.equal(chamou, false);
});

// ---------------------------------------------------------------- o filtro

const SEGREDOS = ["fulano@exemplo.com", "pix-chave-secreta", "Bearer abc", "cookie-de-sessao", "192.168.7.7", "senha123", "Guilhermina", "/home/kleber"];

function erroSujo() {
  class ErroDoSupabase extends Error { constructor(m) { super(m); this.name = "ErroDoSupabase"; } }
  const e = new ErroDoSupabase("falha com fulano@exemplo.com e pix-chave-secreta");
  e.stack = [
    "ErroDoSupabase: falha com fulano@exemplo.com",
    "    at salvarPalpite (/app/.next/server/chunks/ssr/[root-of-the-server]__abc._.js:10:20)",
    "    at async Object.executar (file:///app/.next/server/app/escalar/page.js:5:6)",
    "    at ler (/home/kleber/projeto/src/lib/dados.ts:3:4)",
    "    at http (https://exemplo.com/?token=senha123:1:1)",
    "    at Guilhermina (/app/node_modules/pacote/index.js:8:9)",
  ].join("\n");
  e.cause = new TypeError("Bearer abc");
  e.email = "fulano@exemplo.com";
  return e;
}

const REQ = {
  method: "post",
  path: "/convite/Guilhermina?email=fulano@exemplo.com",
  headers: { authorization: "Bearer abc", cookie: "cookie-de-sessao", "x-forwarded-for": "192.168.7.7" },
};
const CTX = { routerKind: "App Router", routePath: "/convite/[codigo]", routeType: "render", renderSource: "pix-chave-secreta", revalidateReason: "senha123" };

test("o evento montado não carrega nenhum dado pessoal", () => {
  const evento = montarEvento(erroSujo(), REQ, CTX, ID, new Date("2026-12-11T12:00:00Z"));
  const json = JSON.stringify(evento);
  for (const s of SEGREDOS) assert.ok(!json.includes(s), `vazou: ${s}`);
  assert.ok(!json.includes("ErroDoSupabase"));
  assert.ok(!/http|\?token|email|authorization|cookie|headers/i.test(json));
});

test("só as chaves da lista permitida saem", () => {
  const evento = montarEvento(erroSujo(), REQ, CTX, ID);
  assert.deepEqual(
    Object.keys(evento).sort(),
    ["environment", "event_id", "exception", "level", "logger", "platform", "release", "tags", "timestamp"],
  );
  assert.deepEqual(evento.tags, { servico: "craque-da-rodada", rota: "/convite/[codigo]", metodo: "POST", tipo: "render" });
  assert.match(evento.event_id, /^[0-9a-f]{32}$/);
  assert.equal(evento.platform, "node");
  const [causa, erro] = evento.exception.values;
  assert.equal(causa.type, "TypeError");
  assert.equal(erro.type, "Erro", "classe com nome próprio vira Erro");
  for (const v of evento.exception.values) {
    assert.equal(v.value, SEM_TEXTO);
    assert.deepEqual(Object.keys(v).sort(), ["mechanism", "stacktrace", "type", "value"]);
  }
});

test("pilha: só arquivo do app, função, linha e coluna", () => {
  const quadros = quadrosDaPilha(erroSujo().stack);
  const arquivos = quadros.map((q) => q.filename);
  assert.ok(arquivos.includes(".next/server/chunks/ssr/[root-of-the-server]__abc._.js"));
  assert.ok(arquivos.includes(".next/server/app/escalar/page.js"));
  assert.ok(arquivos.includes("[arquivo]"), "caminho fora do app (/home/...) vira [arquivo]");
  assert.ok(!arquivos.some((a) => a.includes("kleber") || a.includes("http")));
  assert.ok(!quadros.some((q) => q.function === "Guilhermina"), "nome de função de pacote de terceiros não sai");
  for (const q of quadros) assert.deepEqual(Object.keys(q).filter((k) => !["filename", "function", "lineno", "colno", "in_app"].includes(k)), []);
  // quadro de URL (http) nunca entra
  assert.equal(quadros.length, 4);
});

test("rota fora da lista do app vira outra; valores reais nunca passam", () => {
  assert.equal(rotaNormalizada("/escalar"), "/escalar");
  assert.equal(rotaNormalizada("/app/convite/[codigo]/page"), "/convite/[codigo]");
  assert.equal(rotaNormalizada("/convite/Guilhermina"), "outra");
  assert.equal(rotaNormalizada("/admin/ligas/123?x=1"), "outra");
  assert.equal(rotaNormalizada(undefined), "outra");
});

test("método e tipo de rota fora da lista são descartados", () => {
  const evento = montarEvento(new Error("x"), { method: "PIX" }, { routeType: "pix-chave-secreta", routePath: "/x" }, ID);
  assert.deepEqual(evento.tags, { servico: "craque-da-rodada", rota: "outra" });
});

test("filtrarEvento remonta: campo desconhecido, usuário, URL e variáveis não passam", () => {
  const sujo = {
    event_id: "a".repeat(32), timestamp: 1_800_000_000, level: "error", platform: "javascript",
    message: "fulano@exemplo.com", user: { email: "fulano@exemplo.com", ip_address: "192.168.7.7" },
    request: { url: "https://x/?senha=senha123", headers: { cookie: "cookie-de-sessao" }, data: "pix-chave-secreta" },
    contexts: { device: "pix-chave-secreta" }, extra: { a: "Guilhermina" }, breadcrumbs: [{ message: "Bearer abc" }],
    server_name: "/home/kleber", modules: { a: "1" }, sdk: { name: "x" }, environment: "outro", release: "outro@1",
    tags: { rota: "/convite/Guilhermina", metodo: "GET", tipo: "action", extra: "senha123" },
    exception: { values: [{
      type: "Guilhermina", value: "fulano@exemplo.com", module: "x", vars: { s: "senha123" },
      mechanism: { type: "x", data: "pix-chave-secreta" },
      stacktrace: { frames: [{ filename: "/home/kleber/a.ts", function: "Bearer abc", lineno: 5, colno: -1, vars: { s: "senha123" }, context_line: "pix-chave-secreta" }] },
    }] },
  };
  const saida = filtrarEvento(sujo, ID);
  const json = JSON.stringify(saida);
  for (const s of SEGREDOS) assert.ok(!json.includes(s), `vazou: ${s}`);
  assert.equal(saida.environment, "production");
  assert.equal(saida.release, ID.release);
  assert.deepEqual(saida.tags, { servico: "craque-da-rodada", rota: "outra", metodo: "GET", tipo: "action" });
  assert.deepEqual(saida.exception.values[0].stacktrace.frames, [{ filename: "[arquivo]", function: "?", lineno: 5 }]);
  assert.equal(saida.exception.values[0].type, "Erro");
});

test("filtrarEvento descarta transação e entrada inválida", () => {
  assert.equal(filtrarEvento({ type: "transaction" }, ID), null);
  assert.equal(filtrarEvento("texto", ID), null);
  assert.equal(filtrarEvento(null, ID), null);
});

// ---------------------------------------------------------------- o envio

test("envia ao endereço do projeto, com a chave só no cabeçalho de autenticação", async () => {
  const config = lerConfig(ENV);
  const chamadas = [];
  const ok = await enviar(config, montarEvento(erroSujo(), REQ, CTX, config.identidade), async (url, init) => { chamadas.push([url, init]); });
  assert.equal(ok, true);
  const [url, init] = chamadas[0];
  assert.equal(url, "https://logs.exemplo.com.br/api/7/envelope/");
  assert.equal(init.method, "POST");
  assert.match(init.headers["x-sentry-auth"], /sentry_key=chavepublica123/);
  assert.ok(!init.body.includes("chavepublica123") && !init.body.includes("logs.exemplo.com.br"), "o DSN não vai no corpo");
  for (const s of SEGREDOS) assert.ok(!init.body.includes(s), `vazou: ${s}`);
  const [cab, item, carga] = init.body.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(Object.keys(cab).sort(), ["event_id", "sent_at"]);
  assert.deepEqual(item, { type: "event" });
  assert.equal(carga.event_id, cab.event_id);
  assert.ok(!("trace" in cab));
});

test("falha de rede não derruba o app", async () => {
  const config = lerConfig(ENV);
  const ok = await enviar(config, montarEvento(new Error("x"), {}, {}, config.identidade), async () => { throw new Error("rede"); });
  assert.equal(ok, false);
});

test("erro repetido em seguida e enxurrada de erros são contidos", async () => {
  const config = lerConfig(ENV);
  let enviados = 0;
  const transporte = async () => { enviados++; };
  const igual = () => montarEvento(erroSujo(), REQ, CTX, config.identidade);
  assert.equal(await enviar(config, igual(), transporte, 1_000), true);
  assert.equal(await enviar(config, igual(), transporte, 2_000), false, "mesmo erro em menos de 1 minuto");
  assert.equal(await enviar(config, igual(), transporte, 70_000), true, "passado 1 minuto, envia de novo");
  reiniciarLimites();
  enviados = 0;
  for (let i = 0; i < 40; i++) {
    const e = new RangeError("x");
    e.stack = `RangeError: x\n    at f${i} (/app/.next/server/a${i}.js:${i + 1}:1)`;
    await enviar(config, montarEvento(e, {}, {}, config.identidade), transporte, 5_000);
  }
  assert.equal(enviados, 30, "no máximo 30 por minuto");
});

test("o envelope é montado em três linhas", () => {
  const linhas = montarEnvelope({ event_id: "b".repeat(32), x: 1 }, new Date("2026-12-11T12:00:00Z")).split("\n");
  assert.equal(linhas.length, 4);
  assert.equal(linhas[3], "");
});

// ---------------------------------------------------------------- C2: mensagem com quebra de linha imitando a pilha

function enviado(erro, contexto = { routePath: "/ranking", routeType: "render" }) {
  const chamadas = [];
  return capturarErroDeRequisicao(erro, { method: "GET" }, contexto, ENV, async (url, init) => {
    chamadas.push({ url, init });
  }).then((ok) => ({ ok, chamadas }));
}

test("mensagem com quebra de linha no formato de quadro não vaza para arquivo nem função", async () => {
  const casos = [
    new Error("falhou para\n    at fulano (fulano.qa@exemplo.test:1:1)"),
    new Error("x\n    at Object.cpf_00011122233 (dados/joao-silva.txt:12:3)"),
    new TypeError("y\n    at maria.silva@exemplo.test:9:9"),
  ];
  for (const erro of casos) {
    reiniciarLimites();
    const { ok, chamadas } = await enviado(erro);
    assert.equal(ok, true);
    const corpo = chamadas[0].init.body;
    for (const marca of ["fulano", "qa@exemplo", "cpf_000", "joao-silva", "maria", "exemplo.test"]) {
      assert.ok(!corpo.includes(marca), `vazou: ${marca}`);
    }
  }
});

test("quadros reais depois da mensagem multilinha continuam saindo", async () => {
  const erro = new Error("a\n    at falso (falso.txt:1:1)");
  erro.stack = `Error: a\n    at falso (falso.txt:1:1)\n    at tratar (/app/.next/server/app/ranking/page.js:10:5)`;
  const evento = montarEvento(erro, { method: "GET" }, { routePath: "/ranking", routeType: "render" }, ID);
  const quadros = evento.exception.values[0].stacktrace.frames;
  assert.equal(quadros.length, 1);
  assert.equal(quadros[0].filename, ".next/server/app/ranking/page.js");
  assert.equal(quadros[0].function, "tratar");
});

test("se a mensagem não for encontrada na pilha, não sai nenhum quadro", () => {
  const erro = new Error("segredo\n    at ninguem (ninguem@exemplo.test:1:1)");
  erro.stack = "outra coisa\n    at ninguem (ninguem@exemplo.test:1:1)";
  const evento = montarEvento(erro, { method: "GET" }, { routePath: "/ranking", routeType: "render" }, ID);
  assert.deepEqual(evento.exception.values[0].stacktrace.frames, []);
  assert.ok(!JSON.stringify(evento).includes("ninguem"));
});

// ---------------------------------------------------------------- C1: erros do proxy

test("erro do proxy é enviado com tipo proxy e rota /proxy, sem dados pessoais", async () => {
  const erro = new TypeError("Invalid supabaseUrl: https://segredo.supabase.co/?email=a@b.test");
  const { ok, chamadas } = await enviado(erro, { routePath: "/proxy", routeType: "proxy" });
  assert.equal(ok, true);
  const corpo = chamadas[0].init.body;
  const evento = JSON.parse(corpo.split("\n")[2]);
  assert.equal(evento.tags.tipo, "proxy");
  assert.equal(evento.tags.rota, "/proxy");
  assert.ok(!corpo.includes("segredo") && !corpo.includes("a@b.test"));
});

test("erro do proxy sem GLITCHTIP_DSN não envia nada", async () => {
  const chamadas = [];
  const ok = await capturarErroDeRequisicao(new Error("x"), { method: "GET" }, { routePath: "/proxy", routeType: "proxy" }, {}, async (u, i) => { chamadas.push([u, i]); });
  assert.equal(ok, false);
  assert.equal(chamadas.length, 0);
});

test("src/proxy.ts relata o erro (só com DSN, importando sob demanda) e relança", () => {
  const fonte = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(fonte, /catch \(erro\)/);
  assert.match(fonte, /if \(process\.env\.GLITCHTIP_DSN\)/);
  assert.match(fonte, /await import\("\.\/lib\/monitoramento"\)/);
  assert.match(fonte, /routeType: "proxy"/);
  assert.match(fonte, /throw erro;/);
  assert.doesNotMatch(fonte, /^import .*monitoramento/m);
});

// ---------------------------------------------------------------- O2 e O4

test("mesmo erro em rotas diferentes não é tratado como repetição", async () => {
  const fazer = () => { const e = new Error("x"); e.stack = "Error: x\n    at f (/app/.next/server/a.js:1:1)"; return e; };
  const a = await enviado(fazer(), { routePath: "/ranking", routeType: "render" });
  const b = await enviado(fazer(), { routePath: "/regras", routeType: "render" });
  const c = await enviado(fazer(), { routePath: "/regras", routeType: "render" });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(c.ok, false);
});

test("/proxy é rota conhecida", () => {
  assert.equal(rotaNormalizada("/proxy"), "/proxy");
});
