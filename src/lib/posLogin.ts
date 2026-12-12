import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { garantirAdminInicial } from "@/lib/adminInicial";
import { limparCodigo } from "@/lib/convite";
import { temSenha } from "@/lib/senha";
import { entrarNaLigaDoConvite } from "@/lib/conviteServidor";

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
  // campeonato da liga do convite: o app abre já nele
  const entrada = codigo ? await entrarNaLigaDoConvite(supabase, codigo) : null;
  const campeonato = entrada && entrada !== "limite" ? entrada.campeonato_id : null;
  // sem PRO e já no limite de ligas: a página do convite explica
  const inicio = entrada === "limite" && codigo ? `/convite/${encodeURIComponent(codigo)}` : "/";
  const destino = redefinir ? "/senha?redefinir=1" : temSenha(user.user_metadata) ? inicio : "/senha";
  return { destino, campeonato };
}
