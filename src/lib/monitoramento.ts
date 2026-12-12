/**
 * Envio de erros para o GlitchTip (logs.kbosolucoes.com.br), sem dados pessoais.
 *
 * O app guarda e-mail, palpites e dados de Pix de pessoas. Por isso o filtro não tenta adivinhar o que é
 * sensível: ele REMONTA o evento só com a lista permitida. Texto do erro, URL, cabeçalho, corpo, usuário,
 * IP, variável local ou campo novo não sai, porque não está na lista.
 *
 * Não usa o SDK do Sentry: monta o evento aqui e manda por fetch no formato de envelope. Assim nada é
 * instrumentado sozinho (nem banco, nem HTTP de saída) e nenhuma dependência nova entra no app.
 *
 * Ligado só com GLITCHTIP_DSN válida (https) e fora de teste. Sem ela, o instrumentation.ts nem carrega este arquivo.
 */

export const SEM_TEXTO = "[texto removido]";
const SERVICO = "craque-da-rodada";
const MAX_QUADROS = 50;
const MAX_CAUSAS = 3;
const POR_MINUTO = 30;
const REPETIDO_MS = 60_000;

const TIPOS_DE_ERRO = new Set([
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
]);
const METODOS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const TIPOS_DE_ROTA = new Set(["render", "route", "action", "middleware", "proxy"]);
const NIVEIS = new Set(["fatal", "error", "warning"]);
// Rotas do app (formato de padrão, nunca o endereço real). Qualquer outra vira "outra".
const ROTAS = new Set([
  "/", "/admin", "/admin/jogadores", "/admin/ligas", "/admin/logs", "/admin/membros", "/admin/rodadas",
  "/admin/scouts", "/admin/testes", "/api/saude", "/api/sincronizar", "/auth/callback", "/auth/sem-convite", "/campeonato/[id]",
  "/cadastro", "/convite/[codigo]", "/escalar", "/inscricao", "/ligas", "/ligas/[id]", "/ligas/nova", "/login", "/perfil", "/pontuacao", "/proxy", "/ranking", "/regras",
]);

const VERSAO = /^[\w.@+-]{1,80}$/;
const ID_EVENTO = /^[0-9a-f]{32}$/;
const COMMIT = /^[0-9a-f]{7,40}$/;
const FUNCAO = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$<][\w$<>]*){0,4}$/;
const ARQUIVO = /^[\w@.\-[\]()/ ]{1,150}$/;

export type Identidade = { ambiente: string; release: string };
export type Config = { origem: string; projeto: string; chave: string; identidade: Identidade };
type Dado = Record<string, unknown>;

// ---------------------------------------------------------------- configuração

/** Só liga com DSN https válida e fora de teste. Devolve null (desligado) em qualquer dúvida. */
export function lerConfig(env: Record<string, string | undefined>): Config | null {
  if (env.NODE_ENV === "test" || env.NODE_TEST_CONTEXT) return null;
  const dsn = (env.GLITCHTIP_DSN ?? "").trim();
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projeto = url.pathname.replace(/\/+$/, "").split("/").pop() ?? "";
    if (url.protocol !== "https:" || !url.username || !/^\d{1,10}$/.test(projeto)) return null;
    const ambiente = (env.GLITCHTIP_AMBIENTE ?? "").trim();
    const commit = (env.SOURCE_COMMIT ?? env.GIT_COMMIT ?? "").trim().toLowerCase();
    return {
      origem: url.origin,
      projeto,
      chave: decodeURIComponent(url.username),
      identidade: {
        ambiente: VERSAO.test(ambiente) ? ambiente : "production",
        release: `${SERVICO}@${COMMIT.test(commit) ? commit.slice(0, 12) : "desconhecido"}`,
      },
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- filtro (lista permitida)

function texto(valor: unknown, formato: RegExp): string | null {
  return typeof valor === "string" && formato.test(valor) ? valor : null;
}

function limpo(dados: Dado): Dado {
  return Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== null && v !== undefined));
}

/** Rota do app em formato de padrão (ex.: /convite/[codigo]); o que não for do app vira "outra". */
export function rotaNormalizada(valor: unknown): string {
  if (typeof valor !== "string") return "outra";
  let rota = valor.split("?", 1)[0].replace(/^\/app(?=\/)/, "").replace(/\/(page|route)$/, "");
  rota = rota.replace(/\/+$/, "") || "/";
  return ROTAS.has(rota) ? rota : "outra";
}

function arquivoSeguro(bruto: string): string {
  let nome = bruto.replace(/^file:\/\//, "");
  if (nome.startsWith("node:")) return "[node]";
  const corte = nome.indexOf("/.next/");
  if (corte >= 0) nome = nome.slice(corte + 1);
  else if (nome.startsWith("/app/")) nome = nome.slice(5);
  return !nome.includes("..") && !nome.startsWith("/") && texto(nome, ARQUIVO) ? nome : "[arquivo]";
}

const LINHA_DA_PILHA = /^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/;

/** Quadros da pilha: arquivo do app, função, linha e coluna. Sem o texto da mensagem e sem variáveis. */
export function quadrosDaPilha(pilha: unknown): Dado[] {
  if (typeof pilha !== "string") return [];
  const quadros: Dado[] = [];
  for (const linha of pilha.split("\n")) {
    const m = LINHA_DA_PILHA.exec(linha);
    if (!m || /^(?:https?|ftp|data):/i.test(m[2]) || m[2].includes("eval at")) continue;
    const funcao = (m[1] ?? "").replace(/^(?:async|new)\s+/, "");
    const arquivo = arquivoSeguro(m[2]);
    const doApp = arquivo.startsWith(".next/") || (!arquivo.startsWith("[") && !arquivo.includes("node_modules"));
    quadros.push(limpo({
      filename: arquivo,
      // Nome de função só de código do app; o de pacote de terceiros não sai.
      function: (doApp ? texto(funcao, FUNCAO) : null) ?? "?",
      lineno: Number(m[3]) < 1_000_000 ? Number(m[3]) : null,
      colno: Number(m[4]) < 1_000_000 ? Number(m[4]) : null,
      in_app: doApp,
    }));
  }
  return quadros.slice(0, MAX_QUADROS).reverse();
}

/** Pilha sem a 1ª parte (nome + mensagem), que pode ter várias linhas e imitar quadros. */
function semCabecalho(erro: Error): string | null {
  const pilha = erro.stack;
  if (typeof pilha !== "string") return null;
  const cabecalho = `${erro.name}: ${erro.message}`;
  if (pilha.startsWith(cabecalho)) return pilha.slice(cabecalho.length);
  if (erro.message) {
    const pos = pilha.indexOf(erro.message);
    if (pos >= 0) return pilha.slice(pos + erro.message.length);
  } else if (pilha.startsWith(erro.name)) {
    return pilha.slice(erro.name.length);
  }
  // Não deu para separar a mensagem da pilha: sem quadros é melhor que arriscar vazar texto.
  return null;
}

function excecao(erro: unknown): Dado {
  const nome = erro instanceof Error ? erro.name : null;
  return {
    type: nome && TIPOS_DE_ERRO.has(nome) ? nome : "Erro",
    value: SEM_TEXTO,
    mechanism: { type: "generic", handled: false },
    stacktrace: { frames: quadrosDaPilha(erro instanceof Error ? semCabecalho(erro) : null) },
  };
}

function cadeia(erro: unknown): Dado[] {
  const lista: Dado[] = [];
  let atual: unknown = erro;
  for (let i = 0; i < MAX_CAUSAS + 1 && atual !== undefined && atual !== null; i++) {
    lista.push(excecao(atual));
    atual = atual instanceof Error ? atual.cause : undefined;
  }
  return lista.reverse(); // a causa primeiro, o erro que chegou ao fim por último
}

/** Evento NOVO só com o permitido. Qualquer coisa fora da lista não passa. */
export function montarEvento(
  erro: unknown,
  requisicao: unknown,
  contexto: unknown,
  identidade: Identidade,
  agora: Date = new Date(),
): Dado {
  const pedido = (requisicao && typeof requisicao === "object" ? requisicao : {}) as Dado;
  const ctx = (contexto && typeof contexto === "object" ? contexto : {}) as Dado;
  const metodo = typeof pedido.method === "string" ? pedido.method.toUpperCase() : null;
  const tipo = typeof ctx.routeType === "string" && TIPOS_DE_ROTA.has(ctx.routeType) ? ctx.routeType : null;
  const id = globalThis.crypto.randomUUID().replaceAll("-", "");
  return {
    event_id: ID_EVENTO.test(id) ? id : undefined,
    timestamp: agora.getTime() / 1000,
    platform: "node",
    level: "error",
    environment: identidade.ambiente,
    release: identidade.release,
    logger: "next.onRequestError",
    tags: limpo({
      servico: SERVICO,
      rota: rotaNormalizada(ctx.routePath),
      metodo: metodo && METODOS.has(metodo) ? metodo : null,
      tipo,
    }),
    exception: { values: cadeia(erro) },
  };
}

/** Filtro final, para eventos montados por outro caminho: só deixa passar o que está na lista. */
export function filtrarEvento(evento: unknown, identidade: Identidade): Dado | null {
  try {
    if (!evento || typeof evento !== "object") return null;
    const e = evento as Dado;
    if (e.type) return null; // transações e afins
    const bruto = (e.exception as Dado | undefined)?.values;
    const excecoes = Array.isArray(bruto) ? bruto.slice(-MAX_CAUSAS - 1) : [];
    const tags = (e.tags && typeof e.tags === "object" ? e.tags : {}) as Dado;
    const metodo = typeof tags.metodo === "string" && METODOS.has(tags.metodo) ? tags.metodo : null;
    const tipo = typeof tags.tipo === "string" && TIPOS_DE_ROTA.has(tags.tipo) ? tags.tipo : null;
    return {
      event_id: texto(e.event_id, ID_EVENTO) ?? undefined,
      timestamp: typeof e.timestamp === "number" && Number.isFinite(e.timestamp) ? e.timestamp : Date.now() / 1000,
      platform: "node",
      level: typeof e.level === "string" && NIVEIS.has(e.level) ? e.level : "error",
      environment: identidade.ambiente,
      release: identidade.release,
      logger: "next.onRequestError",
      tags: limpo({ servico: SERVICO, rota: rotaNormalizada(tags.rota), metodo, tipo }),
      exception: {
        values: excecoes.map((x) => {
          const v = (x && typeof x === "object" ? x : {}) as Dado;
          const pilha = (v.stacktrace as Dado | undefined)?.frames;
          return {
            type: typeof v.type === "string" && TIPOS_DE_ERRO.has(v.type) ? v.type : "Erro",
            value: SEM_TEXTO,
            mechanism: { type: "generic", handled: false },
            stacktrace: {
              frames: (Array.isArray(pilha) ? pilha : []).slice(-MAX_QUADROS).map((q) => {
                const f = (q && typeof q === "object" ? q : {}) as Dado;
                const arquivo = typeof f.filename === "string" ? arquivoSeguro(f.filename) : null;
                const linha = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1_000_000 ? n : null);
                return limpo({
                  filename: arquivo,
                  function: texto(f.function, FUNCAO) ?? "?",
                  lineno: linha(f.lineno),
                  colno: linha(f.colno),
                  in_app: typeof f.in_app === "boolean" ? f.in_app : null,
                });
              }),
            },
          };
        }),
      },
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- envio

export type Transporte = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<unknown>;

/** Envelope no formato do Sentry: sem cabeçalho de rastreio e sem o DSN no corpo. */
export function montarEnvelope(evento: Dado, agora: Date = new Date()): string {
  const cabecalho = JSON.stringify({ event_id: evento.event_id, sent_at: agora.toISOString() });
  return `${cabecalho}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(evento)}\n`;
}

const recentes = new Map<string, number>();
let janela: number[] = [];

export function reiniciarLimites(): void {
  recentes.clear();
  janela = [];
}

function dentroDoLimite(evento: Dado, agora: number): boolean {
  janela = janela.filter((t) => agora - t < 60_000);
  if (janela.length >= POR_MINUTO) return false;
  const frames = ((evento.exception as { values: Dado[] }).values.at(-1)?.stacktrace as { frames: Dado[] }).frames;
  const rota = (evento.tags as Dado | undefined)?.rota;
  const assinatura = JSON.stringify([(evento.exception as { values: Dado[] }).values.at(-1)?.type, frames.at(-1), rota]);
  const antes = recentes.get(assinatura);
  if (antes !== undefined && agora - antes < REPETIDO_MS) return false;
  recentes.set(assinatura, agora);
  if (recentes.size > 200) recentes.clear();
  janela.push(agora);
  return true;
}

/** Manda o evento. Falha de rede, limite ou filtro nunca derrubam o app. */
export async function enviar(
  config: Config,
  evento: Dado,
  transporte: Transporte = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(3000) }),
  agora: number = Date.now(),
): Promise<boolean> {
  try {
    const limpoFinal = filtrarEvento(evento, config.identidade);
    if (!limpoFinal || !dentroDoLimite(limpoFinal, agora)) return false;
    await transporte(`${config.origem}/api/${config.projeto}/envelope/`, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${config.chave}, sentry_client=${SERVICO}-monitor/1.0`,
      },
      body: montarEnvelope(limpoFinal, new Date(agora)),
    });
    return true;
  } catch {
    return false;
  }
}

/** Chamado pelo onRequestError do Next: erro de página, rota, ação ou proxy. */
export async function capturarErroDeRequisicao(
  erro: unknown,
  requisicao: unknown,
  contexto: unknown,
  env: Record<string, string | undefined> = process.env,
  transporte?: Transporte,
): Promise<boolean> {
  const config = lerConfig(env);
  if (!config) return false;
  return enviar(config, montarEvento(erro, requisicao, contexto, config.identidade), transporte);
}
