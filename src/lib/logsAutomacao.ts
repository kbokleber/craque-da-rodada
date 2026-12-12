import type { SupabaseClient } from "@supabase/supabase-js";

/** Tarefas que aparecem na tela de logs (Admin > Logs). */
export const NOMES_TAREFA: Record<string, string> = {
  geral: "Execução",
  calendario: "Calendário e rodadas",
  mercado: "Mercado",
  scouts: "Scouts ao vivo",
  pontuacao: "Pontuação da rodada",
  elencos: "Elencos e preços",
  provaveis: "Prováveis",
  fotos: "Fotos dos atletas",
};

export const NOMES_RESULTADO: Record<Resultado, string> = { sucesso: "Sucesso", erro: "Erro", pulada: "Pulada" };

export type Resultado = "sucesso" | "erro" | "pulada";

export type LogAutomacao = {
  id: number;
  campeonato_id: number | null;
  tarefa: string;
  resultado: Resultado;
  resumo: string;
  erro: string | null;
  detalhes: Record<string, unknown> | null;
  duracao_ms: number | null;
  /** de onde veio a informação (ESPN, API-Football, football-data.org, Gemini...) */
  fonte: string | null;
  criado_em: string;
  ultima_em: string;
  repeticoes: number;
};

export type Registro = {
  campeonato: number | null;
  tarefa: keyof typeof NOMES_TAREFA;
  resultado: Resultado;
  resumo: string;
  erro?: string | null;
  detalhes?: unknown;
  duracaoMs?: number;
  /** de onde veio a informação; com fonte principal e reserva, a que foi usada de fato */
  fonte?: string | null;
};

/**
 * Grava uma execução automática. O banco junta com a anterior se for igual (mesma tarefa, resultado e resumo).
 * Log nunca derruba a sincronização: se falhar, só avisa no console.
 */
export async function registrarLog(db: SupabaseClient, r: Registro) {
  const { error } = await db.rpc("registrar_log_automacao", {
    p_campeonato: r.campeonato,
    p_tarefa: r.tarefa,
    p_resultado: r.resultado,
    p_resumo: r.resumo,
    p_erro: r.erro ? r.erro.slice(0, 2000) : null,
    p_detalhes: r.detalhes ?? null,
    p_duracao_ms: r.duracaoMs ?? null,
    p_fonte: r.fonte ?? null,
  });
  if (error) console.warn("[logs]", error.message);
}

/**
 * Roda uma tarefa medindo o tempo; o resultado vira log (sucesso, pulada ou erro). Erro é relançado.
 * `fonte` é de onde a tarefa busca os dados: vale para o erro e para o sucesso, a não ser que `descrever`
 * diga a fonte usada de fato (ex.: a reserva entrou no lugar da principal).
 */
export async function comLog<T>(
  db: SupabaseClient,
  campeonato: number | null,
  tarefa: Registro["tarefa"],
  fonte: string | null,
  fn: () => Promise<T>,
  descrever: (r: T) => { resultado?: Resultado; resumo: string; fonte?: string | null } | null,
): Promise<T> {
  const inicio = Date.now();
  try {
    const r = await fn();
    const d = descrever(r);
    if (d) {
      await registrarLog(db, {
        campeonato,
        tarefa,
        resultado: d.resultado ?? "sucesso",
        resumo: d.resumo,
        fonte: d.fonte !== undefined ? d.fonte : fonte,
        detalhes: r,
        duracaoMs: Date.now() - inicio,
      });
    }
    return r;
  } catch (e) {
    await registrarLog(db, {
      campeonato,
      tarefa,
      resultado: "erro",
      resumo: "Falhou",
      fonte,
      erro: (e as Error).message,
      duracaoMs: Date.now() - inicio,
    });
    throw e;
  }
}
