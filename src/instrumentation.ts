// Diagnóstico temporário: testa o acesso à ESPN a partir do servidor e escreve no log.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const caminho = "/apis/site/v2/sports/soccer/bra.1/scoreboard?dates=2026&limit=500";
  const hosts = ["https://site.api.espn.com", "https://site.web.api.espn.com"];
  const uas = [undefined, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"];
  setTimeout(async () => {
    for (const h of hosts)
      for (const ua of uas) {
        try {
          const r = await fetch(h + caminho, { headers: ua ? { "user-agent": ua, accept: "application/json" } : {} });
          const corpo = (await r.text()).slice(0, 120).replace(/\s+/g, " ");
          console.log(`[espn-diag] ${h} ua=${ua ? "browser" : "padrao"} → ${r.status} ${corpo}`);
        } catch (e) {
          console.log(`[espn-diag] ${h} ua=${ua ? "browser" : "padrao"} → erro ${(e as Error).message}`);
        }
      }
  }, 3000);
}
