// Chama a sincronização dentro do container.
// No Coolify (Scheduled Tasks), basta uma tarefa:
//   node scripts/sincronizar.mjs   a cada 5 minutos (cron */5 * * * *)
// Em cada chamada, para cada campeonato: calendário e prazos; scouts e parciais só quando tem jogo; elencos 1 vez
// por dia; prováveis a cada 6 horas; fotos 1 vez por dia. Cada parte só trabalha quando é a hora dela.
// Os argumentos scouts / provaveis / elencos ainda são aceitos (servem para o modo de teste).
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
