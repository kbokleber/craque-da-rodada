import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { garantirAdminInicial } from "@/lib/adminInicial";
import { limparCodigo } from "@/lib/convite";
import { temSenha } from "@/lib/senha";

/**
 * Depois que a pessoa entrou pelo link do e-mail: admin inicial, entra na liga do convite
 * e decide para onde vai (criar senha ou início).
 */
export async function concluirEntrada(
  supabase: SupabaseClient,
  user: User,
  { convite, redefinir }: { convite?: string | null; redefinir?: boolean },
) {
  await garantirAdminInicial(user);
  const codigo = limparCodigo(convite) ?? limparCodigo(user.user_metadata?.convite);
  if (codigo) {
    const { error } = await supabase.rpc("entrar_com_convite", { p_codigo: codigo });
    if (error) console.error("[convite] falha ao entrar:", error.code, error.message);
  }
  if (redefinir) return "/senha?redefinir=1";
  return temSenha(user.user_metadata) ? "/" : "/senha";
}
