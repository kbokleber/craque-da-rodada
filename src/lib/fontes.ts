import "server-only";
import { buscarScoutsRodadaEspn, importarElencosEspn } from "@/lib/espn";
import * as apiFootball from "@/lib/apiFootball";
import { definirPrecosIniciais } from "@/lib/precos";
import { CAMPEONATO_PADRAO } from "@/lib/campeonato";

// Fonte principal: ESPN (grátis, sem limite), para qualquer campeonato.
// Reserva: API-Football (100 consultas/dia), só para o Brasileirão e se a chave existir.
export const temReserva = (campeonatoId: number) => campeonatoId === CAMPEONATO_PADRAO && Boolean(process.env.API_FOOTBALL_KEY);

export async function buscarScoutsRodada(campeonatoId: number, rodada: number) {
  try {
    const r = await buscarScoutsRodadaEspn(campeonatoId, rodada);
    if (r.jogos > 0 || r.pendentes > 0 || !temReserva(campeonatoId)) return { ...r, fonte: "ESPN" };
  } catch (e) {
    if (!temReserva(campeonatoId)) throw e;
    console.warn("[scouts] ESPN falhou, tentando a API-Football:", (e as Error).message);
  }
  return { ...(await apiFootball.buscarScoutsRodada(rodada)), fonte: "API-Football" };
}

export async function importarElencos(campeonatoId: number) {
  try {
    const r = await importarElencosEspn(campeonatoId);
    // reforços entram com o preço pela fórmula (temporada anterior ou relevância pela IA), não com o padrão
    let precificados = 0;
    try {
      precificados = (await definirPrecosIniciais(campeonatoId, r.novosIds)).jogadores;
    } catch (e) {
      console.warn("[elencos] preço dos reforços ficou o padrão:", (e as Error).message);
    }
    return { ...r, precificados, fonte: "ESPN" };
  } catch (e) {
    if (!temReserva(campeonatoId)) throw e;
    console.warn("[elencos] ESPN falhou, tentando a API-Football:", (e as Error).message);
  }
  return { ...(await apiFootball.importarElencos()), fonte: "API-Football" };
}
