import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";

export { nomeTemporada, type CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";
export { MESES_COM_DESCONTO, MESES_PRO, precoPlano, reais, textoMeses, totalPro } from "@/lib/pagamentosUtil";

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
  /** desconto (%) do plano de 12 meses do PRO */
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
