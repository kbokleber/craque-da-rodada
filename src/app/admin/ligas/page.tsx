import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { LinkConvite } from "@/components/LinkConvite";
import { BotaoExcluirLiga } from "@/components/BotaoExcluirLiga";

export default function AdminLigas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase } = await exigirAdmin();
  const { data: ligas } = await supabase
    .from("ligas")
    .select("id, nome, codigo_convite, taxa_inscricao, campeonatos(nome), dono:perfis!ligas_dono_id_fkey(nome), liga_membros(inscricao_paga)")
    .order("id");

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Todas as ligas</h2>
        <p className="mb-2 text-xs opacity-70">Cada dono gerencia a própria liga. Como admin, você abre e gerencia qualquer uma.</p>
        <ul className="divide-y divide-borda">
          {(ligas ?? []).map((l) => {
            const membros = (l.liga_membros ?? []) as { inscricao_paga: boolean }[];
            const cobra = Number(l.taxa_inscricao) > 0;
            const pendentes = cobra ? membros.filter((m) => !m.inscricao_paga).length : 0;
            const campeonato = (l.campeonatos as unknown as { nome: string } | null)?.nome;
            return (
              <li key={l.id} className="space-y-2 pb-3">
                <Link href={`/ligas/${l.id}`} className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-semibold">🏆 {l.nome}</div>
                    <div className="text-xs opacity-70">
                      {campeonato} · dono: {(l.dono as unknown as { nome: string } | null)?.nome ?? "—"} · {membros.length} participante(s) ·{" "}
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
                <div className="flex gap-2">
                  <Link href={`/ligas/${l.id}`} className="botao-sec flex-1 px-3 py-1.5 text-sm">
                    ⚙️ Gerenciar
                  </Link>
                  <BotaoExcluirLiga ligaId={l.id} nome={l.nome} participantes={membros.length} className="botao-sec flex-1 px-3 py-1.5 text-sm text-red-400" />
                </div>
              </li>
            );
          })}
          {!ligas?.length && <li className="py-3 text-sm opacity-70">Nenhuma liga ainda.</li>}
        </ul>
      </section>

      <Link href="/ligas/nova" className="botao w-full">
        Criar liga
      </Link>
    </div>
  );
}
