import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { moeda, pontos } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { SeletorAbas } from "@/components/SeletorAbas";
import { Escudo } from "@/components/Escudo";
import { CAMISA_PADRAO, escudoPadrao, type Camisa as TipoCamisa, type Escudo as TipoEscudo } from "@/lib/futebol";
import { NomeTime } from "@/components/NomeTime";

export default function RankingPage({ searchParams }: PageProps<"/ranking">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

type Linha = { id: string; time: string; dono: string; detalhe: string; valor: number; camisa: TipoCamisa };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/ranking">["searchParams"] }) {
  const { supabase, perfil, ligas, camp } = await exigirMembro();
  const sp = await searchParams;
  const rodadaSel = typeof sp.rodada === "string" ? Number(sp.rodada) : null;

  const ligaSel = ligas.find((l) => String(l.id) === sp.liga) ?? ligas[0];
  if (!ligaSel)
    return (
      <p className="cartao mt-6 text-center">
        Você ainda não está em nenhuma liga deste campeonato. <Link href="/ligas" className="underline">Minhas ligas</Link>
      </p>
    );
  const [{ data: membros }, { data: rodadas }] = await Promise.all([
    supabase.from("ranking_liga").select("usuario_id, entrou_em").eq("liga_id", ligaSel.id),
    supabase
      .from("rodadas")
      .select("numero, fechada_em")
      .eq("campeonato_id", camp)
      .in("status", ["fechada", "pontuada"])
      .order("numero", { ascending: false }),
  ]);
  // camisa e escudo de cada um nesta liga (a view já cai no do perfil quando a liga não tem)
  const { data: uniformes } = await supabase
    .from("ranking_liga")
    .select("usuario_id, camisa, escudo")
    .eq("liga_id", ligaSel.id)
    .returns<{ usuario_id: string; camisa: TipoCamisa | null; escudo: TipoEscudo | null }[]>();
  const uniformeDe = new Map((uniformes ?? []).map((u) => [u.usuario_id, u]));
  const escudoDe = new Map((uniformes ?? []).map((u) => [u.usuario_id, u.escudo]));
  const link = (q: Record<string, string | number>) =>
    `/ranking?${new URLSearchParams(Object.entries({ liga: ligaSel.id, ...q }).map(([k, v]) => [k, String(v)]))}`;

  let linhas: Linha[] = [];
  if (rodadaSel) {
    // a rodada só conta para quem já estava na liga quando o mercado dela fechou
    const fechadaEm = rodadas?.find((r) => r.numero === rodadaSel)?.fechada_em as string | null | undefined;
    const idsRodada = (membros ?? [])
      .filter((m) => !fechadaEm || new Date(m.entrou_em as string) <= new Date(fechadaEm))
      .map((m) => m.usuario_id as string);
    const { data } = await supabase
      .from("escalacoes")
      .select("usuario_id, pontos, formacao, perfis(nome, nome_time, camisa)")
      .eq("campeonato_id", camp)
      .eq("rodada", rodadaSel)
      .in("usuario_id", idsRodada)
      .order("pontos", { ascending: false, nullsFirst: false });
    linhas = (data ?? []).map((e) => {
      const p = e.perfis as unknown as { nome: string; nome_time: string; camisa: TipoCamisa } | null;
      return {
        id: e.usuario_id,
        time: p?.nome_time ?? "",
        dono: p?.nome ?? "",
        detalhe: e.formacao,
        valor: Number(e.pontos ?? 0),
        camisa: uniformeDe.get(e.usuario_id)?.camisa ?? p?.camisa ?? CAMISA_PADRAO,
      };
    });
  } else {
    const { data } = await supabase
      .from("ranking_liga")
      .select("usuario_id, nome, nome_time, camisa, pontos, patrimonio, rodadas_jogadas")
      .eq("liga_id", ligaSel.id)
      .order("pontos", { ascending: false });
    linhas = (data ?? []).map((r) => ({
      id: r.usuario_id,
      time: r.nome_time,
      dono: r.nome,
      detalhe: `${r.rodadas_jogadas} rodadas · ${moeda(r.patrimonio)}`,
      valor: Number(r.pontos),
      camisa: r.camisa ?? CAMISA_PADRAO,
    }));
  }

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h1 className="titulo">Classificação</h1>
        <Link href="/ligas" className="text-sm underline opacity-80">
          Minhas ligas
        </Link>
      </div>
      {ligas.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {ligas.map((l) => (
            <Aba key={l.id} href={`/ranking?liga=${l.id}`} ativa={l.id === ligaSel.id}>
              🏆 {l.nome}
            </Aba>
          ))}
        </div>
      )}
      {ligas.length === 1 && <p className="mb-3 text-sm opacity-70">{ligaSel.nome}</p>}
      <div className="mb-4">
        <SeletorAbas
          titulo="Classificação"
          itens={[
            { href: link({}), rotulo: "Geral", ativo: !rodadaSel },
            ...[...(rodadas ?? [])]
              .sort((a, b) => a.numero - b.numero)
              .map((r) => ({ href: link({ rodada: r.numero }), rotulo: `Rodada ${r.numero}`, curto: `R${r.numero}`, ativo: rodadaSel === r.numero })),
          ]}
        />
      </div>

      <ol className="cartao divide-y divide-borda p-0">
        {linhas.map((l, i) => (
          <li key={l.id} className={l.id === perfil.id ? "bg-destaque/10" : ""}>
            <Link
              href={`/pontuacao?${new URLSearchParams({
                ...(rodadaSel || rodadas?.[0] ? { rodada: String(rodadaSel ?? rodadas![0].numero) } : {}),
                ...(l.id === perfil.id ? {} : { time: l.id }),
              })}`}
              className="flex items-center gap-3 px-4 py-3"
            >
            <span className="w-6 text-center font-bold opacity-70">{i + 1}</span>
            <Escudo escudo={escudoDe.get(l.id) ?? escudoPadrao(l.camisa, l.time)} tamanho={36} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">
                <NomeTime time={l.time} dono={l.dono} />
              </div>
              <div className="text-xs opacity-60">{l.detalhe}</div>
            </div>
            <span className="font-bold text-destaque">{pontos(l.valor)}</span>
            </Link>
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
