import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Configuracao } from "@/lib/dados";
import type { Perfil, Rodada } from "@/lib/futebol";
import { garantirAdminInicial } from "@/lib/adminInicial";

type SessaoBanco = {
  perfil: Perfil | null;
  config: Configuracao | null;
  membro: boolean;
  rodada: Rodada | null;
  ligas: { id: number; nome: string }[];
};

/**
 * Tudo o que a página precisa saber do usuário, em uma ida ao banco.
 * O login é conferido localmente pela assinatura do token (getClaims), sem chamar o Supabase Auth.
 * `cache` faz a página e o menu de baixo compartilharem o mesmo resultado na mesma requisição.
 */
export const carregarSessao = cache(async () => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const sub = claims?.claims.sub;
  if (!sub) return { supabase, user: null, dados: null };
  const user = { id: sub, email: claims.claims.email as string | undefined };

  const buscar = async () => (await supabase.rpc("sessao_atual")).data as SessaoBanco | null;
  let dados = await buscar();
  // admin definido em ADMIN_EMAILS entra mesmo sem convite
  if ((!dados?.perfil || !dados.perfil.is_admin) && (await garantirAdminInicial(user))) dados = await buscar();
  return { supabase, user, dados };
});

/** Usuário logado e convidado, mesmo com inscrição pendente. */
export async function exigirCadastrado({ permitirSemTime = false } = {}) {
  const { supabase, user, dados } = await carregarSessao();
  if (!user) redirect("/login");
  const perfil = dados?.perfil;
  if (!dados || !perfil) redirect("/auth/sem-convite");
  // primeiro acesso: monta o time antes de qualquer coisa
  if (!perfil.nome_time && !permitirSemTime) redirect("/cadastro");

  // liberado = admin ou inscrição liberada em pelo menos uma liga
  const liberado = perfil.is_admin || dados.membro === true;

  return { supabase, user, perfil, config: dados.config, liberado, rodada: dados.rodada, ligas: dados.ligas };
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
