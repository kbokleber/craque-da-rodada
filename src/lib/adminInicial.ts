import "server-only";
import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

/** E-mails que são admin desde o início (variável ADMIN_EMAILS, separados por vírgula). */
export function ehAdminInicial(email: string | undefined) {
  if (!email) return false;
  const lista = (process.env.ADMIN_EMAILS ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return lista.includes(email.toLowerCase());
}

/** Cria/atualiza o perfil de um admin inicial: entra sem convite e sem pagar. */
export async function garantirAdminInicial(user: User) {
  if (!ehAdminInicial(user.email)) return false;
  const db = createAdminClient();
  const email = user.email!.toLowerCase();
  const { data: config } = await db.from("configuracao").select("patrimonio_inicial").eq("id", 1).single();
  const { data: atual } = await db.from("perfis").select("id, is_admin, inscricao_paga").eq("id", user.id).maybeSingle();

  if (!atual) {
    await db.from("perfis").insert({
      id: user.id,
      email,
      nome: email.split("@")[0],
      is_admin: true,
      inscricao_paga: true,
      patrimonio: config?.patrimonio_inicial ?? 100,
    });
  } else if (!atual.is_admin || !atual.inscricao_paga) {
    await db.from("perfis").update({ is_admin: true, inscricao_paga: true }).eq("id", user.id);
  }
  return true;
}
