import "server-only";
import { buscarScoutsRodadaEspn, importarElencosEspn } from "@/lib/espn";
import * as apiFootball from "@/lib/apiFootball";
import { definirPrecosIniciais } from "@/lib/precos";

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
    const r = await importarElencosEspn();
    // reforços entram com o preço pela fórmula (temporada anterior ou relevância pela IA), não com o padrão
    let precificados = 0;
    try {
      precificados = (await definirPrecosIniciais(r.novosIds)).jogadores;
    } catch (e) {
      console.warn("[elencos] preço dos reforços ficou o padrão:", (e as Error).message);
    }
    return { ...r, precificados, fonte: "ESPN" };
  } catch (e) {
    if (!process.env.API_FOOTBALL_KEY) throw e;
    console.warn("[elencos] ESPN falhou, tentando a API-Football:", (e as Error).message);
  }
  return { ...(await apiFootball.importarElencos()), fonte: "API-Football" };
}
