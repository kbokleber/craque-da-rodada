import "server-only";
import { buscarScoutsRodadaEspn, importarElencosEspn } from "@/lib/espn";
import * as apiFootball from "@/lib/apiFootball";

// Fonte principal: ESPN (grátis, sem limite). Reserva: API-Football (100 consultas/dia), se a chave existir.
// Com a chave, a API-Football também completa os desarmes, que a ESPN não informa.

export async function buscarScoutsRodada(rodada: number) {
  try {
    const r = await buscarScoutsRodadaEspn(rodada);
    if (r.jogos > 0 || r.pendentes > 0 || !process.env.API_FOOTBALL_KEY) {
      return { ...r, fonte: "ESPN", ...(await complementar(rodada, r)) };
    }
  } catch (e) {
    if (!process.env.API_FOOTBALL_KEY) throw e;
    console.warn("[scouts] ESPN falhou, tentando a API-Football:", (e as Error).message);
  }
  return { ...(await apiFootball.buscarScoutsRodada(rodada)), fonte: "API-Football" };
}

export async function importarElencos() {
  try {
    return { ...(await importarElencosEspn()), fonte: "ESPN" };
  } catch (e) {
    if (!process.env.API_FOOTBALL_KEY) throw e;
    console.warn("[elencos] ESPN falhou, tentando a API-Football:", (e as Error).message);
  }
  return { ...(await apiFootball.importarElencos()), fonte: "API-Football" };
}

/**
 * Desarmes (DS) não vêm da ESPN: completa com a API-Football quando há chave.
 * Só roda com todos os jogos da rodada encerrados, para gastar 2 consultas por rodada e não a cada sincronização.
 * Se falhar (limite do dia, temporada fora do plano), os scouts da ESPN ficam valendo e o motivo volta como aviso.
 */
async function complementar(rodada: number, r: { jogos: number; pendentes: number }) {
  if (!process.env.API_FOOTBALL_KEY || r.jogos === 0 || r.pendentes > 0) return {};
  try {
    return { desarmes: await apiFootball.complementarScoutsRodada(rodada) };
  } catch (e) {
    console.warn("[scouts] complemento da API-Football falhou:", (e as Error).message);
    return { avisoDesarmes: (e as Error).message };
  }
}
