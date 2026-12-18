import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";

export { nomeTemporada, type CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";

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
};

/** Chave PIX e preços (lidos com a chave de serviço: a página de patrocínio é pública). */
export async function configPagamentos(): Promise<ConfigPagamentos | null> {
  const { data, error } = await createAdminClient()
    .from("configuracao")
    .select("chave_pix, pro_valor, patrocinio_valor")
    .eq("id", 1)
    .maybeSingle<ConfigPagamentos>();
  if (error || !data) return null;
  return { ...data, pro_valor: Number(data.pro_valor), patrocinio_valor: Number(data.patrocinio_valor) };
}

/** Campeonatos que dá para patrocinar, com a temporada que o patrocínio cobre (a atual ou, se acabou, a próxima). */
export async function campeonatosPatrocinaveis(): Promise<CampeonatoPatrocinavel[]> {
  const { data } = await createAdminClient().rpc("campeonatos_patrocinaveis");
  return (data ?? []) as CampeonatoPatrocinavel[];
}

export function reais(v: number) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
