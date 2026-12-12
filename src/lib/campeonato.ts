import type { SupabaseClient } from "@supabase/supabase-js";

/** Um campeonato real (Brasileirão, Premier League...). Cada liga joga um campeonato. */
export type Campeonato = {
  id: number;
  nome: string;
  /** código na ESPN (scouts, elencos, ao vivo), ex.: bra.1, eng.1 */
  espn_liga: string;
  /** código no football-data.org (calendário), ex.: BSA, PL */
  fd_codigo: string;
  /** país, para a IA buscar notícias e dar notas de relevância */
  pais: string;
  /** temporada de agosto a maio (europeu); `temporada` é o ano em que começa */
  virada_ano: boolean;
  temporada: number;
  modo_teste: boolean;
  temporada_teste: number | null;
  abrir_automatico: boolean;
  ultima_sincronizacao: string | null;
  ultima_importacao_elencos?: string | null;
  ultima_atualizacao_fotos?: string | null;
  ultima_provaveis?: string | null;
  ativo?: boolean;
};

/** Campeonato que existia antes dos outros (Brasileirão). Chamadas antigas caem nele. */
export const CAMPEONATO_PADRAO = 1;

/** Cookie com o campeonato escolhido pela pessoa (quem joga em ligas de campeonatos diferentes). */
export const COOKIE_CAMPEONATO = "campeonato";
export const OPCOES_COOKIE_CAMPEONATO_ESCOLHIDO = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax" as const,
  httpOnly: true,
};

/** Temporada que vale agora: no modo de teste, a da reprise. */
export function temporadaEfetiva(c: Pick<Campeonato, "modo_teste" | "temporada_teste" | "temporada">) {
  return Number((c.modo_teste && c.temporada_teste) || c.temporada || new Date().getFullYear());
}

/** Nome da temporada para mostrar: 2026 ou 2026/27. */
export function nomeTemporada(c: Pick<Campeonato, "virada_ano">, temporada: number) {
  return c.virada_ano ? `${temporada}/${String(temporada + 1).slice(-2)}` : String(temporada);
}

export async function lerCampeonato(db: SupabaseClient, id: number) {
  const { data, error } = await db.from("campeonatos").select("*").eq("id", id).single();
  if (error || !data) throw new Error(`Não achei o campeonato ${id}: ${error?.message ?? "vazio"}`);
  return data as Campeonato;
}

export async function campeonatosAtivos(db: SupabaseClient) {
  const { data, error } = await db.from("campeonatos").select("*").eq("ativo", true).order("id");
  if (error) throw new Error(error.message);
  return (data ?? []) as Campeonato[];
}
