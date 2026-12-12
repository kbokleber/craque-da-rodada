"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ehLimiteDeLigas } from "@/lib/conviteServidor";
import { COOKIE_CAMPEONATO, OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO } from "@/lib/campeonato";

type Resposta = { aceito: boolean; campeonato?: number | null; cobra?: boolean; codigo?: string } | null;

/** Aceita ou recusa o convite que o admin mandou pelo app. */
export async function responderConviteLiga(ligaId: number, aceitar: boolean) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("responder_convite_liga", { p_liga: ligaId, p_aceitar: aceitar });
  // sem PRO e já no limite de ligas: o convite continua lá e a pessoa vê o motivo
  if (ehLimiteDeLigas(error)) return { ok: false, mensagem: error!.message };
  if (error) console.error("[convite] falha ao responder:", error.code, error.message);
  const r = data as Resposta;
  revalidatePath("/");
  if (!r?.aceito) return;

  // abre já no campeonato da liga nova
  if (r.campeonato) (await cookies()).set(COOKIE_CAMPEONATO, String(r.campeonato), OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO);
  // liga paga: mostra o Pix na página do convite
  if (r.cobra && r.codigo) redirect(`/convite/${encodeURIComponent(r.codigo)}?entrou=1`);
  redirect("/");
}
