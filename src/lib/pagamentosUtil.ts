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

/** Total de N meses com desconto (%). */
export function totalComDesconto(precoMes: number, meses: number, descontoPct: number) {
  const desconto = Math.min(90, Math.max(0, descontoPct || 0));
  return Math.max(0.01, Math.round(precoMes * meses * (100 - desconto)) / 100);
}

export function textoMeses(meses: number) {
  return meses === 1 ? "1 mês" : `${meses} meses`;
}


/** Plano que tem o desconto do admin. */
export const MESES_COM_DESCONTO = 12;

/** Preço de um plano do PRO: 1, 3 e 6 meses sem desconto; 12 meses com o desconto do admin (%). */
export function precoPlano(precoMes: number, meses: number, descontoPct: number) {
  return meses === MESES_COM_DESCONTO && descontoPct > 0
    ? totalComDesconto(precoMes, meses, descontoPct)
    : totalPro(precoMes, meses);
}
