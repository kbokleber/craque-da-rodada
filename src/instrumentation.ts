/**
 * Gancho do Next para erros de requisição. O GlitchTip só liga com GLITCHTIP_DSN; sem ela este arquivo
 * não carrega nada e o monitoramento (src/lib/monitoramento.ts) nem é importado.
 */
export async function onRequestError(erro: unknown, requisicao: unknown, contexto: unknown): Promise<void> {
  if (!process.env.GLITCHTIP_DSN) return;
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { capturarErroDeRequisicao } = await import("./lib/monitoramento");
      await capturarErroDeRequisicao(erro, requisicao, contexto);
    } catch {
      // Monitoramento nunca derruba o app.
    }
  }
}
