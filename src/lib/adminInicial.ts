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
  if (!ehAdminInicial(user.email)) {
    if (process.env.ADMIN_EMAILS === undefined) console.warn("[admin] ADMIN_EMAILS não configurado");
    return false;
  }
  const db = createAdminClient();
  const email = user.email!.toLowerCase();
  const { data: config, error: e1 } = await db.from("configuracao").select("patrimonio_inicial").eq("id", 1).single();
  if (e1) console.error("[admin] erro lendo configuracao:", e1.code, e1.message);
  const { data: atual, error: e2 } = await db
    .from("perfis")
    .select("id, is_admin, inscricao_paga")
    .eq("id", user.id)
    .maybeSingle();
  if (e2) {
    console.error("[admin] erro lendo perfil:", e2.code, e2.message);
    return false;
  }

  if (!atual) {
    const { error } = await db.from("perfis").insert({
      id: user.id,
      email,
      nome: email.split("@")[0],
      is_admin: true,
      inscricao_paga: true,
      patrimonio: config?.patrimonio_inicial ?? 100,
    });
    if (error) {
      console.error("[admin] erro criando perfil:", error.code, error.message);
      return false;
    }
    console.log("[admin] perfil de admin criado para", email);
  } else if (!atual.is_admin || !atual.inscricao_paga) {
    const { error } = await db.from("perfis").update({ is_admin: true, inscricao_paga: true }).eq("id", user.id);
    if (error) console.error("[admin] erro promovendo:", error.code, error.message);
  }
  return true;
}
