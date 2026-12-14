import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Só para o admin: quantas pessoas disseram que pagaram (PRO ou patrocínio) e esperam a confirmação. */
export async function AvisoPagamentos({ supabase }: { supabase: SupabaseClient }) {
  const { data, error } = await supabase
    .from("pagamentos")
    .select("tipo, nome, patrocinadores(nome)")
    .eq("status", "informado")
    .order("informado_em")
    .limit(20)
    .returns<{ tipo: "pro" | "patrocinio"; nome: string; patrocinadores: { nome: string } | null }[]>();
  if (error || !data?.length) return null;
  const nomes = data.map((p) => (p.tipo === "pro" ? `${p.nome} (PRO)` : `${p.patrocinadores?.nome ?? p.nome} (patrocínio)`));
  return (
    <Link href="/admin/pagamentos" className="cartao block border-destaque text-sm">
      💰 <strong>{data.length === 1 ? "1 pagamento" : `${data.length} pagamentos`} para conferir:</strong>{" "}
      {nomes.slice(0, 3).join(", ")}
      {nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ""} disse{data.length > 1 ? "ram" : ""} que pagou. Toque para
      confirmar.
    </Link>
  );
}
