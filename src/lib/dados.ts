import type { SupabaseClient } from "@supabase/supabase-js";
import type { Rodada } from "@/lib/futebol";

export type Configuracao = {
  nome_liga: string;
  taxa_inscricao: number;
  chave_pix: string;
  instrucoes_pagamento: string;
  patrimonio_inicial: number;
  codigo_convite: string;
  regras_texto: string;
  temporada: number;
  fechar_minutos_antes: number;
  abrir_automatico: boolean;
  ultima_sincronizacao: string | null;
  af_limite_diario: number;
  preco_inicial: number;
};

export async function carregarConfiguracao(supabase: SupabaseClient) {
  const { data } = await supabase
    .from("configuracao")
    .select("nome_liga, taxa_inscricao, chave_pix, instrucoes_pagamento, patrimonio_inicial, codigo_convite, regras_texto, temporada, fechar_minutos_antes, abrir_automatico, ultima_sincronizacao, af_limite_diario, preco_inicial")
    .eq("id", 1)
    .single<Configuracao>();
  return data;
}

/** A rodada aberta, ou a última que existiu. Também fecha/abre rodadas pelo horário. */
export async function rodadaAtual(supabase: SupabaseClient) {
  await supabase.rpc("atualizar_rodadas");
  const { data: aberta } = await supabase
    .from("rodadas")
    .select("numero, status, fecha_em")
    .eq("status", "aberta")
    .order("numero")
    .limit(1)
    .maybeSingle<Rodada>();
  if (aberta) return aberta;

  const { data: ultima } = await supabase
    .from("rodadas")
    .select("numero, status, fecha_em")
    .neq("status", "planejada")
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle<Rodada>();
  return ultima;
}

export const NOME_STATUS: Record<Rodada["status"], string> = {
  planejada: "Planejada",
  aberta: "Mercado aberto",
  fechada: "Bola rolando",
  pontuada: "Rodada encerrada",
};

export type Partida = {
  id: number;
  rodada: number;
  data_hora: string | null;
  status: string;
  gols_mandante: number | null;
  gols_visitante: number | null;
  mandante: { nome: string; sigla: string; escudo_url: string | null } | null;
  visitante: { nome: string; sigla: string; escudo_url: string | null } | null;
};

export async function partidasDaRodada(supabase: SupabaseClient, rodada: number) {
  const { data } = await supabase
    .from("partidas")
    .select(
      "id, rodada, data_hora, status, gols_mandante, gols_visitante, mandante:clubes!partidas_mandante_id_fkey(nome, sigla, escudo_url), visitante:clubes!partidas_visitante_id_fkey(nome, sigla, escudo_url)",
    )
    .eq("rodada", rodada)
    .order("data_hora");
  return (data ?? []) as unknown as Partida[];
}

export type Liga = {
  id: number;
  nome: string;
  codigo_convite: string;
  taxa_inscricao: number;
  chave_pix: string;
  instrucoes_pagamento: string;
};

/** Ligas que o usuário pode ver (as dele liberadas, ou todas se admin). */
export async function minhasLigas(supabase: SupabaseClient) {
  const { data: ids } = await supabase.rpc("minhas_ligas");
  const lista = ((ids ?? []) as (number | { minhas_ligas: number })[]).map((x) =>
    typeof x === "number" ? x : x.minhas_ligas,
  );
  if (lista.length === 0) return [] as { id: number; nome: string }[];
  const { data } = await supabase.from("ligas").select("id, nome").in("id", lista).order("id");
  return (data ?? []) as { id: number; nome: string }[];
}
