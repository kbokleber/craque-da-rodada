import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { Configuracao } from "@/lib/dados";
import type { Perfil, Rodada } from "@/lib/futebol";
import { garantirAdminInicial } from "@/lib/adminInicial";
import { CAMPEONATO_PADRAO, COOKIE_CAMPEONATO, type Campeonato } from "@/lib/campeonato";

type SessaoBanco = {
  perfil: Perfil | null;
  config: Configuracao | null;
  membro: boolean;
  rodada: Rodada | null;
  /** ligas do campeonato atual */
  ligas: { id: number; nome: string }[];
  /** campeonato que a pessoa está vendo (o escolhido, ou o primeiro dela) */
  campeonato: Campeonato | null;
  /** campeonatos das ligas dela (todos, se admin) */
  campeonatos: { id: number; nome: string }[];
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

  const escolhido = Number((await cookies()).get(COOKIE_CAMPEONATO)?.value) || null;
  const buscar = async () => (await supabase.rpc("sessao_atual", { p_campeonato: escolhido })).data as SessaoBanco | null;
  let dados = await buscar();
  // admin definido em ADMIN_EMAILS entra mesmo sem convite
  if ((!dados?.perfil || !dados.perfil.is_admin) && (await garantirAdminInicial(user))) dados = await buscar();
  return { supabase, user, dados };
});

/** Primeira liga em que a pessoa ainda não escolheu o patrocínio (ou null). */
const ligaPendenteDeUniforme = cache(async (supabase: Awaited<ReturnType<typeof createClient>>, usuarioId: string) => {
  const { data, error } = await supabase
    .from("liga_membros")
    .select("liga_id")
    .eq("usuario_id", usuarioId)
    .is("patrocinador_id", null)
    .order("entrou_em")
    .limit(1)
    .maybeSingle<{ liga_id: number }>();
  // sem a migração 0035 a coluna não existe: segue sem pedir
  if (error) return null;
  return data?.liga_id ?? null;
});

/**
 * Quem pode criar liga: já cadastrado (passa pelas mesmas telas de exigirCadastrado)
 * ou logado no primeiro acesso, ainda sem perfil (a liga criada já cria o perfil).
 */
export async function exigirLogadoParaCriarLiga() {
  const { supabase, user, dados } = await carregarSessao();
  if (!user) redirect("/login");
  if (!dados?.perfil) return { supabase, user, perfil: null };
  const ctx = await exigirCadastrado();
  return { supabase: ctx.supabase, user: ctx.user, perfil: ctx.perfil };
}

/** Usuário logado e convidado, mesmo com inscrição pendente. */
export async function exigirCadastrado({ permitirSemTime = false, permitirSemUniforme = false } = {}) {
  const { supabase, user, dados } = await carregarSessao();
  if (!user) redirect("/login");
  const perfil = dados?.perfil;
  if (!dados || !perfil) redirect("/auth/sem-convite");
  // primeiro acesso: monta o time antes de qualquer coisa
  if (!perfil.nome_time && !permitirSemTime) redirect("/cadastro");
  // entrou numa liga (criando, por convite ou com ela já andando) e ainda não escolheu o patrocínio:
  // passa pela tela do uniforme (camisa, escudo e patrocínio) antes de qualquer coisa
  if (perfil.nome_time && !permitirSemUniforme) {
    const ligaSemUniforme = await ligaPendenteDeUniforme(supabase, user.id);
    if (ligaSemUniforme) redirect(`/ligas/${ligaSemUniforme}/uniforme`);
  }

  // liberado = admin ou inscrição liberada em pelo menos uma liga
  const liberado = perfil.is_admin || dados.membro === true;

  return {
    supabase,
    user,
    perfil,
    config: dados.config,
    liberado,
    rodada: dados.rodada,
    ligas: dados.ligas ?? [],
    campeonato: dados.campeonato,
    campeonatos: dados.campeonatos ?? [],
    /** id do campeonato atual (cai no Brasileirão se ainda não houver nenhum) */
    camp: dados.campeonato?.id ?? CAMPEONATO_PADRAO,
  };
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

/** A dona da liga (ou o admin geral). Quem não pode gerenciar volta para Minhas ligas. */
export async function exigirGerenciarLiga(ligaId: number) {
  const ctx = await exigirCadastrado();
  if (!Number.isInteger(ligaId) || ligaId <= 0) redirect("/ligas");
  const { data: pode } = await ctx.supabase.rpc("pode_gerenciar_liga", { p_liga: ligaId });
  if (!pode) redirect("/ligas");
  return ctx;
}
