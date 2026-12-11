import { MULT_CAPITAO, quemPontua, variacaoPrevista, type Posicao } from "@/lib/futebol";

export type MembroEscalado = { jogador_id: number; reserva: boolean; luxo: boolean; entrou: boolean | null };
export type AtletaRodada = { id: number; posicao: Posicao; preco: number };
export type ScoutRodada = { jogador_id: number; pontos: number; variacao: number };

/**
 * Pontos, valorização e quantos já jogaram de um time na rodada.
 * Rodada pontuada: valores gravados. Em andamento: parciais com a mesma regra do banco
 * (substituições, capitão 1,5x e valorização prevista pelo preço atual).
 */
export function parcialDoTime(
  membros: MembroEscalado[],
  capitao: number | null,
  pontosGravados: number | null,
  pontuada: boolean,
  atletas: Map<number, AtletaRodada>,
  scouts: Map<number, ScoutRodada>,
) {
  const doTime = membros.filter((m) => atletas.has(m.jogador_id));
  const contam = pontuada
    ? new Set(doTime.filter((m) => m.entrou ?? !m.reserva).map((m) => m.jogador_id))
    : quemPontua(
        doTime.map((m) => ({ id: m.jogador_id, posicao: atletas.get(m.jogador_id)!.posicao, reserva: m.reserva, luxo: m.luxo })),
        capitao,
        new Map([...scouts].map(([id, s]) => [id, Number(s.pontos)])),
      );
  let pontos = 0;
  let valorizacao = 0;
  for (const id of contam) {
    const s = scouts.get(id);
    if (!s) continue;
    pontos += Number(s.pontos) * (id === capitao ? MULT_CAPITAO : 1);
    valorizacao += pontuada ? Number(s.variacao) : variacaoPrevista(Number(atletas.get(id)!.preco), Number(s.pontos));
  }
  const titulares = doTime.filter((m) => !m.reserva);
  return {
    pontos: pontuada && pontosGravados !== null ? Number(pontosGravados) : Math.round(pontos * 100) / 100,
    valorizacao: Math.round(valorizacao * 100) / 100,
    jogaram: titulares.filter((m) => scouts.has(m.jogador_id)).length,
    titulares: titulares.length,
  };
}
