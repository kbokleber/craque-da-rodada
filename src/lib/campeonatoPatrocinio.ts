/** Campeonato que dá para patrocinar, com a temporada que o patrocínio cobre. */
export type CampeonatoPatrocinavel = { id: number; nome: string; temporada: number; virada_ano: boolean };

/** "2026" ou, nos campeonatos que viram o ano (europeus), "2026/27". */
export function nomeTemporada(temporada: number, viradaAno: boolean) {
  return viradaAno ? `${temporada}/${String(temporada + 1).slice(-2)}` : String(temporada);
}
