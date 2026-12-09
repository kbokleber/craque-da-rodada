// Chama a sincronização do calendário dentro do container.
// No Coolify: Scheduled Tasks → comando `node scripts/sincronizar.mjs`.
const resp = await fetch("http://127.0.0.1:3000/api/sincronizar", {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(resp.status, await resp.text());
process.exit(resp.ok ? 0 : 1);
