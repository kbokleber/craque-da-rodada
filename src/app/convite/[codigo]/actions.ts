"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_CONVITE } from "@/lib/convite";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";
import { cobraInscricao, entrarNaLigaDoConvite, situacaoNaLiga } from "@/lib/conviteServidor";

/** Quem já tem conta e está logado entra na liga do convite com um toque. */
export async function entrarNaLiga(codigo: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const usuario = data?.claims.sub;
  if (!usuario) redirect(`/login?convite=${encodeURIComponent(codigo)}`);

  const liga = await entrarNaLigaDoConvite(supabase, codigo);
  // sem PRO e já no limite: a página do convite explica
  if (liga === "limite") redirect(`/convite/${encodeURIComponent(codigo)}`);
  if (!liga) redirect("/auth/sem-convite?invalido=1");

  const jar = await cookies();
  jar.delete(COOKIE_CONVITE);
  if (liga.campeonato_id) jar.set(COOKIE_CAMPEONATO, String(liga.campeonato_id), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);

  // liga paga: volta para o convite, que mostra o Pix e o aviso de que o admin vai conferir
  if (cobraInscricao(liga) && !(await situacaoNaLiga(liga.id, usuario)).paga) {
    redirect(`/convite/${encodeURIComponent(codigo)}?entrou=1`);
  }
  redirect("/");
}

/** Quem já está na liga abre o app direto no campeonato dela. */
export async function abrirCampeonato(campeonatoId: number | null) {
  if (campeonatoId) {
    (await cookies()).set(COOKIE_CAMPEONATO, String(campeonatoId), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
  }
  redirect("/");
}
