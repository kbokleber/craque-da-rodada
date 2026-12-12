import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { CamposLiga } from "@/components/CamposLiga";
import { LinkConvite } from "@/components/LinkConvite";
import { criarLiga } from "../actions";

export default function AdminLigas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase } = await exigirAdmin();
  const [{ data: ligas }, { data: campeonatos }] = await Promise.all([
    supabase
      .from("ligas")
      .select("id, nome, codigo_convite, taxa_inscricao, campeonatos(nome), liga_membros(inscricao_paga)")
      .order("id"),
    supabase.from("campeonatos").select("id, nome").eq("ativo", true).order("id"),
  ]);

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-2 font-bold">Ligas</h2>
        <ul className="divide-y divide-borda">
          {(ligas ?? []).map((l) => {
            const membros = (l.liga_membros ?? []) as { inscricao_paga: boolean }[];
            const cobra = Number(l.taxa_inscricao) > 0;
            const pendentes = cobra ? membros.filter((m) => !m.inscricao_paga).length : 0;
            const campeonato = (l.campeonatos as unknown as { nome: string } | null)?.nome;
            return (
              <li key={l.id} className="pb-3">
                <Link href={`/admin/ligas/${l.id}`} className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-semibold">🏆 {l.nome}</div>
                    <div className="text-xs opacity-70">
                      {campeonato} · {membros.length} participante(s) ·{" "}
                      {cobra
                        ? Number(l.taxa_inscricao).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                        : "grátis"}
                    </div>
                  </div>
                  {pendentes > 0 && (
                    <span className="rounded-full bg-destaque px-2 py-0.5 text-xs font-bold text-black">
                      {pendentes} aguardando
                    </span>
                  )}
                </Link>
                <LinkConvite caminho={`/convite/${l.codigo_convite}`} liga={l.nome} campeonato={campeonato} compacto />
              </li>
            );
          })}
          {!ligas?.length && <li className="py-3 text-sm opacity-70">Nenhuma liga ainda.</li>}
        </ul>
      </section>

      <section className="cartao">
        <h2 className="mb-3 font-bold">Nova liga</h2>
        <FormAcao acao={criarLiga} botao="Criar liga">
          <CamposLiga campeonatos={campeonatos ?? []} />
        </FormAcao>
      </section>
    </div>
  );
}
