import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";
import { mesesAte } from "@/lib/pagamentosUtil";

export { nomeTemporada, type CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";
export { MESES_PRO, mesesAte, reais, textoMeses, totalPro, totalProCampeonato } from "@/lib/pagamentosUtil";

export type Pagamento = {
  id: string;
  tipo: "pro" | "patrocinio";
  usuario_id: string | null;
  patrocinador_id: number | null;
  nome: string;
  email: string;
  telefone: string;
  valor: number;
  dias: number | null;
  /** PRO: quantos meses o pedido libera (1, 3, 6 ou 12). */
  meses: number;
  campeonato_id: number | null;
  temporada: number | null;
  status: "aguardando" | "informado" | "confirmado" | "recusado";
  criado_em: string;
  informado_em: string | null;
  resolvido_em: string | null;
  // PIX gerado no Mercado Pago (pagamento automático)
  mp_id: string | null;
  pix_copia_cola: string | null;
  pix_qr: string | null;
  pix_expira: string | null;
};

export type ConfigPagamentos = {
  chave_pix: string;
  pro_valor: number;
  patrocinio_valor: number;
  /** desconto (%) do PRO pelo campeonato inteiro */
  pro_desconto_campeonato: number;
};

/** Chave PIX e preços (lidos com a chave de serviço: a página de patrocínio é pública). */
export async function configPagamentos(): Promise<ConfigPagamentos | null> {
  const { data, error } = await createAdminClient()
    .from("configuracao")
    .select("chave_pix, pro_valor, patrocinio_valor, pro_desconto_campeonato")
    .eq("id", 1)
    .maybeSingle<ConfigPagamentos>();
  if (error || !data) return null;
  return {
    ...data,
    pro_valor: Number(data.pro_valor),
    patrocinio_valor: Number(data.patrocinio_valor),
    pro_desconto_campeonato: Number(data.pro_desconto_campeonato ?? 0),
  };
}

/** Campeonatos que dá para patrocinar, com a temporada que o patrocínio cobre (a atual ou, se acabou, a próxima). */
export async function campeonatosPatrocinaveis(): Promise<CampeonatoPatrocinavel[]> {
  const { data } = await createAdminClient().rpc("campeonatos_patrocinaveis");
  return (data ?? []) as CampeonatoPatrocinavel[];
}



/**
 * Quantos meses (de calendário, 1 a 12) faltam até a última rodada do campeonato.
 * Usa a data da última rodada; sem datas no calendário, estima 1 rodada por semana pelas rodadas que faltam.
 * null se não falta nenhuma rodada.
 */
export async function mesesAteFimDoCampeonato(campeonatoId: number): Promise<number | null> {
  const db = createAdminClient();
  const [{ data: ultima }, { count: faltam }] = await Promise.all([
    db
      .from("rodadas")
      .select("fecha_em")
      .eq("campeonato_id", campeonatoId)
      .not("fecha_em", "is", null)
      .order("fecha_em", { ascending: false })
      .limit(1)
      .maybeSingle<{ fecha_em: string }>(),
    db
      .from("rodadas")
      .select("id", { count: "exact", head: true })
      .eq("campeonato_id", campeonatoId)
      .in("status", ["planejada", "aberta", "fechada"]),
  ]);
  const agora = new Date();
  if (ultima && new Date(ultima.fecha_em).getTime() > agora.getTime()) return mesesAte(agora, new Date(ultima.fecha_em));
  if (!faltam) return null;
  return mesesAte(agora, new Date(agora.getTime() + faltam * 7 * 86_400_000));
}
