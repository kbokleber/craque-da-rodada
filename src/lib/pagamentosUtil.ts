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
