import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { moeda, pontos } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { Camisa } from "@/components/Camisa";
import { CAMISA_PADRAO, type Camisa as TipoCamisa } from "@/lib/futebol";

export default function RankingPage({ searchParams }: PageProps<"/ranking">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

type Linha = { id: string; nome: string; detalhe: string; valor: number; camisa: TipoCamisa };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/ranking">["searchParams"] }) {
  const { supabase, perfil } = await exigirMembro();
  const sp = await searchParams;
  const rodadaSel = typeof sp.rodada === "string" ? Number(sp.rodada) : null;

  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero")
    .in("status", ["fechada", "pontuada"])
    .order("numero", { ascending: false });

  let linhas: Linha[] = [];
  if (rodadaSel) {
    const { data } = await supabase
      .from("escalacoes")
      .select("usuario_id, pontos, formacao, perfis(nome, nome_time, camisa)")
      .eq("rodada", rodadaSel)
      .order("pontos", { ascending: false, nullsFirst: false });
    linhas = (data ?? []).map((e) => {
      const p = e.perfis as unknown as { nome: string; nome_time: string; camisa: TipoCamisa } | null;
      return {
        id: e.usuario_id,
        nome: p?.nome_time || p?.nome || "—",
        detalhe: `${p?.nome ?? ""} · ${e.formacao}`,
        valor: Number(e.pontos ?? 0),
        camisa: p?.camisa ?? CAMISA_PADRAO,
      };
    });
  } else {
    const { data } = await supabase
      .from("ranking_geral")
      .select("usuario_id, nome, nome_time, camisa, pontos, patrimonio, rodadas_jogadas")
      .order("pontos", { ascending: false });
    linhas = (data ?? []).map((r) => ({
      id: r.usuario_id,
      nome: r.nome_time || r.nome,
      detalhe: `${r.nome} · ${r.rodadas_jogadas} rodadas · ${moeda(r.patrimonio)}`,
      valor: Number(r.pontos),
      camisa: r.camisa ?? CAMISA_PADRAO,
    }));
  }

  return (
    <div>
      <h1 className="titulo">Classificação</h1>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Aba href="/ranking" ativa={!rodadaSel}>
          Geral
        </Aba>
        {(rodadas ?? []).map((r) => (
          <Aba key={r.numero} href={`/ranking?rodada=${r.numero}`} ativa={rodadaSel === r.numero}>
            R{r.numero}
          </Aba>
        ))}
      </div>

      <ol className="cartao divide-y divide-borda p-0">
        {linhas.map((l, i) => (
          <li
            key={l.id}
            className={`flex items-center gap-3 px-4 py-3 ${l.id === perfil.id ? "bg-destaque/10" : ""}`}
          >
            <span className="w-6 text-center font-bold opacity-70">{i + 1}</span>
            <Camisa camisa={l.camisa} tamanho={36} />
            <div className="flex-1">
              <div className="font-semibold">{l.nome}</div>
              <div className="text-xs opacity-60">{l.detalhe}</div>
            </div>
            <span className="font-bold text-destaque">{pontos(l.valor)}</span>
          </li>
        ))}
        {linhas.length === 0 && <li className="p-6 text-center text-sm opacity-70">Sem pontuação ainda.</li>}
      </ol>
    </div>
  );
}

function Aba({ href, ativa, children }: { href: string; ativa: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${
        ativa ? "border-destaque bg-destaque text-black" : "border-borda"
      }`}
    >
      {children}
    </Link>
  );
}
