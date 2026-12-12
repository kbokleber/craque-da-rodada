"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { concluirEntrada } from "@/lib/posLogin";
import { COOKIE_CONVITE, OPCOES_COOKIE_CONVITE, limparCodigo } from "@/lib/convite";

/** Recebe a sessão que veio no link do e-mail (#access_token=...) e grava nos cookies. */
export async function confirmarLink(dados: {
  accessToken: string;
  refreshToken: string;
  convite: string | null;
  redefinir: boolean;
}): Promise<string> {
  const jar = await cookies();
  const convite = limparCodigo(dados.convite) ?? limparCodigo(jar.get(COOKIE_CONVITE)?.value);

  const supabase = await createClient();
  const { data, error } =
    typeof dados.accessToken === "string" && typeof dados.refreshToken === "string"
      ? await supabase.auth.setSession({ access_token: dados.accessToken, refresh_token: dados.refreshToken })
      : { data: { user: null }, error: null };

  if (error || !data.user) {
    if (error) console.warn("[login] falha ao gravar a sessão do link:", error.code, error.message);
    if (convite) jar.set(COOKIE_CONVITE, convite, OPCOES_COOKIE_CONVITE);
    return convite ? `/login?erro=1&convite=${encodeURIComponent(convite)}` : "/login?erro=1";
  }

  const destino = await concluirEntrada(supabase, data.user, { convite, redefinir: dados.redefinir });
  jar.delete(COOKIE_CONVITE);
  return destino;
}
