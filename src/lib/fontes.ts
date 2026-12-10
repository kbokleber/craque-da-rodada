import "server-only";
import { buscarScoutsRodadaEspn, importarElencosEspn } from "@/lib/espn";
import * as apiFootball from "@/lib/apiFootball";

// Fonte principal: ESPN (grátis, sem limite). Reserva: API-Football (100 consultas/dia), se a chave existir.

export async function buscarScoutsRodada(rodada: number) {
  try {
    const r = await buscarScoutsRodadaEspn(rodada);
    if (r.jogos > 0 || r.pendentes > 0 || !process.env.API_FOOTBALL_KEY) return { ...r, fonte: "ESPN" };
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
