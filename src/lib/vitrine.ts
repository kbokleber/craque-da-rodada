import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { campeonatosPatrocinaveis, nomeTemporada } from "@/lib/pagamentos";

export type PatrocinadorVitrine = { id: number; nome: string; logo_url: string; link: string; padrao: boolean };

/**
 * Patrocinadores em vigor para mostrar na vitrine (início e login): o padrão, os de todos os campeonatos
 * e os do campeonato pedido na temporada atual (ou já pagos para a próxima). Os de uma liga só ficam de fora.
 * Lido com a chave de serviço porque a tela de login é pública.
 */
export async function patrocinadoresEmVigor(campeonatoId?: number): Promise<PatrocinadorVitrine[]> {
  const db = createAdminClient();
  const [{ data: lista }, { data: campeonatos }] = await Promise.all([
    db
      .from("patrocinadores")
      .select("id, nome, logo_url, link, padrao, ativo, liga_id, valido_ate, campeonato_id, temporada")
      .order("padrao", { ascending: false })
      .order("nome"),
    db.from("campeonatos").select("id, temporada"),
  ]);
  const temporadaAtual = new Map((campeonatos ?? []).map((c) => [c.id as number, c.temporada as number]));
  const agora = Date.now();
  return (lista ?? [])
    .filter((p) => {
      if (p.padrao) return true;
      if (!p.ativo || p.liga_id) return false;
      if (p.valido_ate && new Date(p.valido_ate).getTime() <= agora) return false;
      if (!p.campeonato_id) return true;
      if (campeonatoId && p.campeonato_id !== campeonatoId) return false;
      return (p.temporada ?? 0) >= (temporadaAtual.get(p.campeonato_id) ?? Infinity);
    })
    .map((p) => ({ id: p.id, nome: p.nome, logo_url: p.logo_url, link: p.link ?? "", padrao: p.padrao }));
}

/** "Brasileirão Série A 2027": o campeonato e a temporada que um patrocínio comprado agora cobre. */
export async function campeonatoParaPatrocinar(campeonatoId?: number) {
  const lista = await campeonatosPatrocinaveis();
  const c = lista.find((x) => x.id === campeonatoId) ?? lista[0];
  return c ? `${c.nome} ${nomeTemporada(c.temporada, c.virada_ano)}` : null;
}
