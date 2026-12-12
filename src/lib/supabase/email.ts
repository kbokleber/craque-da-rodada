import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente só para mandar os e-mails de acesso (link de entrada e "esqueci minha senha").
 * Usa o fluxo implícito: o link do e-mail volta com a sessão no endereço (#access_token=...),
 * então funciona em qualquer navegador ou app de e-mail. No PKCE (padrão do @supabase/ssr) o
 * link só funcionava no mesmo navegador que pediu.
 */
export function createEmailClient() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
