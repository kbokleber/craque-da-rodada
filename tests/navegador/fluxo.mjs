// Modelo de teste no navegador: Beto entra e salva um time. Com o site de teste no ar: node tests/navegador/fluxo.mjs
// Salva telas em /tmp/craque-telas. Copie e adapte para o fluxo que mudou.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// o Playwright não é dependência do projeto: usa o que estiver instalado na máquina
const { chromium } = createRequire(import.meta.url)("playwright");
const SITE = `http://localhost:${process.env.PORT ?? 3100}`;
const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  pagina.setDefaultTimeout(15_000);
  const erros = [];
  pagina.on("pageerror", (e) => erros.push(e.message));
  await pagina.goto(`${SITE}/login`);
  await pagina.getByLabel("Seu e-mail").fill("beto@teste.local");
  await pagina.getByLabel("Sua senha").fill("teste1234");
  await pagina.getByRole("button", { name: "Entrar", exact: true }).click();
  await pagina.waitForURL((u) => u.pathname !== "/login");
  await pagina.screenshot({ path: "/tmp/craque-telas/inicio.png" });
  await pagina.goto(`${SITE}/escalar`);
  await pagina.screenshot({ path: "/tmp/craque-telas/escalar.png", fullPage: true });
  await pagina.getByRole("button", { name: "Salvar time" }).waitFor();
  // rodando de novo no mesmo banco, o time já está lá
  const limpar = pagina.getByRole("button", { name: "Limpar time" });
  if (await limpar.isVisible()) {
    await limpar.click();
    await pagina.getByRole("button", { name: "Remover tudo" }).click();
    await pagina.getByRole("button", { name: "OK", exact: true }).click();
  }
  for (let i = 0; i < 12; i++) {
    await pagina.getByRole("button", { name: /^Escolher / }).first().click();
    await pagina.getByRole("button", { name: "Escalar", exact: true }).first().click();
  }
  await pagina.getByRole("button", { name: /, Atacante/ }).first().click();
  await pagina.getByRole("button", { name: "Capitão", exact: true }).click();
  await pagina.getByRole("button", { name: "Salvar time" }).click();
  await pagina.getByText("Time salvo!").waitFor();
  await pagina.reload();
  // recarregou: o time veio do banco, sem vaga de titular vazia
  await pagina.getByRole("button", { name: /, Atacante/ }).first().waitFor();
  assert.equal(await pagina.getByRole("button", { name: /^Escolher (?!reserva)/i }).count(), 0);
  await pagina.screenshot({ path: "/tmp/craque-telas/time-salvo.png", fullPage: true });
  assert.deepEqual(erros, []);
} finally {
  await navegador.close();
}
