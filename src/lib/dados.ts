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

export const NOME_STATUS: Record<Rodada["status"], string> = {
  planejada: "Planejada",
  aberta: "Mercado aberto",
  fechada: "Mercado fechado · bola rolando",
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

export async function partidasDaRodada(supabase: SupabaseClient, campeonatoId: number, rodada: number) {
  const { data } = await supabase
    .from("partidas")
    .select(
      "id, rodada, data_hora, status, gols_mandante, gols_visitante, mandante:clubes!partidas_mandante_id_fkey(nome, sigla, escudo_url), visitante:clubes!partidas_visitante_id_fkey(nome, sigla, escudo_url)",
    )
    .eq("campeonato_id", campeonatoId)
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
