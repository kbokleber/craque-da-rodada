import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const ROTAS_PUBLICAS = ["/login", "/auth", "/convite", "/api/sincronizar"];

async function proxyInterno(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Renova a sessão (se o token venceu) e confere a assinatura localmente, sem ir ao Supabase Auth.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims.sub;

  const publica = ROTAS_PUBLICAS.some((r) => request.nextUrl.pathname.startsWith(r));
  if (!user && !publica) {
    const base = process.env.SITE_URL ?? request.nextUrl.origin;
    return NextResponse.redirect(new URL("/login", base));
  }

  return response;
}

/** O Next 16 não chama o onRequestError para erros do proxy em Node; reporta aqui e relança. */
export async function proxy(request: NextRequest) {
  try {
    return await proxyInterno(request);
  } catch (erro) {
    if (process.env.GLITCHTIP_DSN) {
      try {
        const { capturarErroDeRequisicao } = await import("./lib/monitoramento");
        await capturarErroDeRequisicao(erro, { method: request.method }, { routePath: "/proxy", routeType: "proxy" });
      } catch {
        // Monitoramento nunca derruba o app.
      }
    }
    throw erro;
  }
}

export const config = {
  matcher: [
    "/((?!api/saude|_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
