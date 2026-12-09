// Chama a sincronização dentro do container.
// No Coolify (Scheduled Tasks):
//   node scripts/sincronizar.mjs          → calendário e placares (grátis, pode rodar a cada poucos minutos)
//   node scripts/sincronizar.mjs scouts   → também busca scouts na API-Football (2 consultas por vez)
const scouts = process.argv.includes("scouts") ? "?scouts=1" : "";
const resp = await fetch(`http://127.0.0.1:3000/api/sincronizar${scouts}`, {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(resp.status, await resp.text());
process.exit(resp.ok ? 0 : 1);
