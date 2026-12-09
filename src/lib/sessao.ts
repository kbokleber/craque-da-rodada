import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { carregarConfiguracao } from "@/lib/dados";
import type { Perfil } from "@/lib/futebol";
import { garantirAdminInicial } from "@/lib/adminInicial";

/** Usuário logado e convidado, mesmo com inscrição pendente. */
export async function exigirCadastrado({ permitirSemTime = false } = {}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const buscar = () =>
    supabase
      .from("perfis")
      .select("id, email, nome, nome_time, camisa, clube_coracao, patrimonio, is_admin, inscricao_paga")
      .eq("id", user.id)
      .maybeSingle<Perfil>();
  let { data: perfil } = await buscar();
  // admin definido em ADMIN_EMAILS entra mesmo sem convite
  if ((!perfil || !perfil.is_admin) && (await garantirAdminInicial(user))) ({ data: perfil } = await buscar());
  if (!perfil) redirect("/auth/sem-convite");
  // primeiro acesso: monta o time antes de qualquer coisa
  if (!perfil.nome_time && !permitirSemTime) redirect("/cadastro");

  const config = await carregarConfiguracao(supabase);
  // liberado = admin ou inscrição liberada em pelo menos uma liga
  const { data: membro } = await supabase.rpc("eh_membro");
  const liberado = perfil.is_admin || membro === true;

  return { supabase, user, perfil, config, liberado };
}

/** Membro liberado pelo admin. Quem está pendente vai para a tela de pagamento. */
export async function exigirMembro() {
  const ctx = await exigirCadastrado();
  if (!ctx.liberado) redirect("/inscricao");
  return ctx;
}

export async function exigirAdmin() {
  const ctx = await exigirMembro();
  if (!ctx.perfil.is_admin) redirect("/");
  return ctx;
}
