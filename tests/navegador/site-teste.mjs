// Sobe o site inteiro na máquina, com banco descartável e dados inventados, para testar no navegador.
// Uso: node tests/navegador/site-teste.mjs  (Ctrl+C ou kill encerra tudo). Não usa nem alcança o Supabase de verdade.
// Contas: admin@, ana@ (dona da liga), beto@ (membro) e caio@teste.local (sem liga). Senha: teste1234
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const SENHA = "teste1234";
const SEGREDO = "segredo-so-do-site-de-teste-com-32-caracteres";
const BANCO = process.env.PORTA_BANCO_TESTE ?? "54329";
const [REST, FALSO, SITE] = [54330, 54331, Number(process.env.PORT ?? 3100)];
const filhos = [];
const iniciar = (cmd, args, opcoes) => {
  const f = spawn(cmd, args, { stdio: "inherit", detached: true, ...opcoes });
  f.on("exit", (c) => process.exit(c ?? 1));
  filhos.push(f);
};

// PostgREST: a mesma peça que o Supabase usa para o site conversar com o banco
const PASTA = "/tmp/craque-postgrest";
if (!existsSync(`${PASTA}/postgrest`)) {
  const r = await fetch("https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz");
  if (!r.ok) throw new Error(`Não baixou o PostgREST: HTTP ${r.status}`);
  const pacote = Buffer.from(await r.arrayBuffer());
  const soma = createHash("sha256").update(pacote).digest("hex");
  if (soma !== "9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c") throw new Error("PostgREST diferente do esperado.");
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(`${PASTA}/p.tar.xz`, pacote);
  execFileSync("tar", ["xf", `${PASTA}/p.tar.xz`, "-C", PASTA]);
}

const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function token(dados) {
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp: Math.floor(Date.now() / 1000) + 86400, ...dados })}`;
  return `${corpo}.${createHmac("sha256", SEGREDO).update(corpo).digest("base64url")}`;
}

const psql = (sql, vars = {}) =>
  execFileSync(
    "psql",
    ["-X", "-q", "-At", "-h", "127.0.0.1", "-p", BANCO, "-U", "postgres", "-d", "craque", ...Object.entries(vars).flatMap(([k, v]) => ["-v", `${k}=${v}`])],
    { input: sql, encoding: "utf8" },
  ).trim();
function usuario(campo, valor) {
  const u = psql(`select json_build_object('id', id, 'email', email, 'user_metadata', raw_user_meta_data) from auth.users where ${campo}::text = :'v'`, { v: valor });
  return u ? { aud: "authenticated", role: "authenticated", app_metadata: {}, created_at: "2027-01-01T00:00:00Z", ...JSON.parse(u) } : null;
}
const sessao = (u) => {
  const access_token = token({ sub: u.id, role: "authenticated", aud: "authenticated", email: u.email, user_metadata: u.user_metadata });
  return { access_token, token_type: "bearer", expires_in: 86400, refresh_token: u.id, user: u };
};

/** Login de mentira (/auth/v1), com o resto repassado ao PostgREST (/rest/v1). Não envia e-mail. */
async function atender(req, res) {
  const url = new URL(req.url, "http://x");
  const partes = [];
  for await (const p of req) partes.push(p);
  const corpo = Buffer.concat(partes);
  const json = (status, o) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(o));

  if (url.pathname.startsWith("/rest/v1")) {
    const headers = { ...req.headers };
    for (const h of ["host", "connection", "content-length"]) delete headers[h];
    const r = await fetch(`http://127.0.0.1:${REST}${url.pathname.slice(8)}${url.search}`, {
      method: req.method,
      headers,
      body: corpo.length ? corpo : undefined,
    });
    const saida = Object.fromEntries([...r.headers].filter(([k]) => !["transfer-encoding", "connection"].includes(k)));
    return res.writeHead(r.status, saida).end(Buffer.from(await r.arrayBuffer()));
  }
  const dados = corpo.length ? JSON.parse(corpo) : {};
  if (url.pathname === "/auth/v1/token") {
    const u = url.searchParams.get("grant_type") === "refresh_token" ? usuario("id", dados.refresh_token) : dados.password === SENHA && usuario("email", dados.email);
    return u ? json(200, sessao(u)) : json(400, { code: "invalid_credentials", message: "Invalid login credentials" });
  }
  if (url.pathname === "/auth/v1/user") {
    const sub = JSON.parse(Buffer.from((req.headers.authorization ?? "").split(".")[1] ?? "e30", "base64url")).sub;
    if (sub && req.method === "PUT" && dados.data) {
      psql("update auth.users set raw_user_meta_data = raw_user_meta_data || :'d'::jsonb where id::text = :'v'", { v: sub, d: JSON.stringify(dados.data) });
    }
    const u = sub && usuario("id", sub);
    return u ? json(200, u) : json(401, { message: "sem sessão" });
  }
  if (url.pathname === "/auth/v1/logout") return res.writeHead(204).end();
  if (["/auth/v1/otp", "/auth/v1/recover"].includes(url.pathname)) return json(200, {});
  json(404, { message: `O site de teste não tem ${url.pathname}` });
}

// primeiro a porta: se já houver um site de teste no ar, para aqui sem derrubar o banco dele
const servidor = createServer((req, res) => atender(req, res).catch((e) => res.writeHead(500).end(String(e))));
await new Promise((ok, erro) => servidor.once("error", erro).listen(FALSO, "127.0.0.1", ok));

process.on("exit", () => {
  for (const f of filhos) {
    try {
      process.kill(-f.pid);
    } catch {
      // já tinha saído
    }
  }
  execFileSync("bash", ["tests/banco/banco.sh", "parar"]);
});
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(0));

execFileSync("bash", ["tests/banco/banco.sh", "subir"], { stdio: "inherit" });
iniciar(`${PASTA}/postgrest`, [], {
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    PGRST_DB_URI: `postgres://postgres@127.0.0.1:${BANCO}/craque`,
    PGRST_DB_SCHEMAS: "public",
    PGRST_DB_ANON_ROLE: "anon",
    PGRST_JWT_SECRET: SEGREDO,
    PGRST_SERVER_HOST: "127.0.0.1",
    PGRST_SERVER_PORT: String(REST),
    PGRST_LOG_LEVEL: "crit",
  },
});
iniciar("npx", ["next", "dev", "-p", String(SITE)], {
  env: {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: "1",
    SITE_URL: `http://localhost:${SITE}`,
    SUPABASE_URL: `http://127.0.0.1:${FALSO}`,
    SUPABASE_ANON_KEY: token({ role: "anon" }),
    SUPABASE_SERVICE_ROLE_KEY: token({ role: "service_role" }),
    // vazias de propósito: ganham do .env.local, e nenhum serviço de fora é chamado
    ...Object.fromEntries(
      ["MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET", "GEMINI_API_KEY", "API_FOOTBALL_KEY", "FOOTBALL_DATA_TOKEN", "GLITCHTIP_DSN", "CRON_SECRET", "ADMIN_EMAILS"].map((k) => [k, ""]),
    ),
  },
});
