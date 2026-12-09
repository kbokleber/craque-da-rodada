/** Healthcheck do container (não depende do banco). */
export function GET() {
  return Response.json({ ok: true });
}
