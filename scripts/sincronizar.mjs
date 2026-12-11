// Chama a sincronização dentro do container.
// No Coolify (Scheduled Tasks):
//   node scripts/sincronizar.mjs          → calendário e placares (grátis, pode rodar a cada poucos minutos)
//   node scripts/sincronizar.mjs scouts   → também busca scouts da rodada (ESPN), com as parciais dos jogos rolando.
//                                          Agende a cada 15 minutos: sem jogo acontecendo, não faz nada
//   node scripts/sincronizar.mjs elencos   → também relê os elencos (janela de transferências; no máximo 1 vez por dia)
//   node scripts/sincronizar.mjs provaveis → também atualiza os prováveis (no máximo a cada 6 horas; 20 pedidos ao Gemini)
const params = new URLSearchParams();
if (process.argv.includes("scouts")) params.set("scouts", "1");
if (process.argv.includes("provaveis")) params.set("provaveis", "1");
if (process.argv.includes("elencos")) params.set("elencos", "1");
const qs = params.size ? `?${params}` : "";
const resp = await fetch(`http://127.0.0.1:3000/api/sincronizar${qs}`, {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(resp.status, await resp.text());
process.exit(resp.ok ? 0 : 1);
