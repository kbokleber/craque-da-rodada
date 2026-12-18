// Contas do pagamento que valem no servidor e no navegador.

export function reais(v: number) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Planos do PRO: quantos meses dá para pagar de uma vez. */
export const MESES_PRO = [1, 3, 6, 12] as const;

/** Total do PRO por N meses (em reais, 2 casas). */
export function totalPro(precoMes: number, meses: number) {
  return Math.round(precoMes * meses * 100) / 100;
}

/** Total do PRO pelo campeonato inteiro: os meses até o fim, com o desconto do admin (%). */
export function totalProCampeonato(precoMes: number, meses: number, descontoPct: number) {
  const desconto = Math.min(90, Math.max(0, descontoPct || 0));
  return Math.max(0.01, Math.round(precoMes * meses * (100 - desconto)) / 100);
}

export function textoMeses(meses: number) {
  return meses === 1 ? "1 mês" : `${meses} meses`;
}

/**
 * Menor número de meses de calendário (1 a 12) que, somados a "inicio", chegam até "fim"
 * (mesma conta do banco: make_interval(months => n)). null se "fim" já passou.
 */
export function mesesAte(inicio: Date, fim: Date): number | null {
  if (fim.getTime() <= inicio.getTime()) return null;
  for (let n = 1; n <= 12; n++) {
    const limite = new Date(inicio);
    limite.setUTCMonth(limite.getUTCMonth() + n);
    // como no Postgres: 31/jan + 1 mês = 28 ou 29/fev
    if (limite.getUTCDate() !== inicio.getUTCDate()) limite.setUTCDate(0);
    if (limite.getTime() >= fim.getTime()) return n;
  }
  return 12;
}
