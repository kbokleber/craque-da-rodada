import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { NOME_POSICAO, POSICOES, pontos, type Posicao } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { SeletorAbas } from "@/components/SeletorAbas";

/** Pontuação de todos os atletas que entraram em campo na rodada (escalados por alguém ou não). */
export default function AtletasPage({ searchParams }: PageProps<"/atletas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

type Atleta = {
  id: number;
  nome: string;
  posicao: Posicao;
  clube_id: number;
  clubes: { sigla: string; nome: string; escudo_url: string | null } | null;
};
type Scout = { jogador_id: number; valores: Record<string, number>; pontos: number; variacao: number };
type Regra = { sigla: string; descricao: string; pontos: number };
type Ordem = "maior" | "menor" | "nome";

async function Conteudo({ searchParams }: { searchParams: PageProps<"/atletas">["searchParams"] }) {
  const { supabase, camp } = await exigirMembro();
  const sp = await searchParams;
  const texto = (v: unknown) => (typeof v === "string" ? v : undefined);

  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status")
    .eq("campeonato_id", camp)
    .in("status", ["fechada", "pontuada"])
    .order("numero", { ascending: false });
  if (!rodadas?.length) {
    return (
      <div>
        <h1 className="titulo">Atletas da rodada</h1>
        <p className="cartao text-center text-sm opacity-70">Nenhuma rodada fechou ainda.</p>
      </div>
    );
  }

  const rodada = rodadas.find((r) => String(r.numero) === texto(sp.rodada)) ?? rodadas[0];
  const pos = POSICOES.find((p) => p === texto(sp.pos));
  const clube = Number(texto(sp.clube)) || undefined;
  const busca = (texto(sp.q) ?? "").trim();
  const ordem: Ordem = (["menor", "nome"] as const).find((o) => o === texto(sp.ordem)) ?? "maior";

  const link = (q: Record<string, string | number | undefined>) =>
    `/atletas?${new URLSearchParams(
      Object.entries({ rodada: rodada.numero, pos, clube, q: busca || undefined, ordem: ordem === "maior" ? undefined : ordem, ...q })
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k, String(v)]),
    )}`;

  const [{ data: scoutsData }, { data: regrasData }, { data: clubesData }] = await Promise.all([
    supabase
      .from("scouts")
      .select("jogador_id, valores, pontos, variacao")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .limit(2000),
    supabase.from("regras_pontuacao").select("sigla, descricao, pontos"),
    supabase.from("clubes").select("id, sigla, nome").eq("campeonato_id", camp).eq("ativo", true).order("nome"),
  ]);
  const scouts = (scoutsData ?? []) as Scout[];
  const regras = new Map(((regrasData ?? []) as Regra[]).map((r) => [r.sigla, r]));

  const ids = scouts.map((s) => s.jogador_id);
  const { data: atletasData } = ids.length
    ? await supabase.from("jogadores").select("id, nome, posicao, clube_id, clubes(sigla, nome, escudo_url)").in("id", ids)
    : { data: [] };
  const atletaPor = new Map(((atletasData ?? []) as unknown as Atleta[]).map((a) => [a.id, a]));

  const termo = busca
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const lista = scouts
    .map((s) => ({ s, a: atletaPor.get(s.jogador_id) }))
    .filter((x): x is { s: Scout; a: Atleta } => !!x.a)
    .filter(({ a }) => (!pos || a.posicao === pos) && (!clube || a.clube_id === clube))
    .filter(
      ({ a }) =>
        !termo ||
        a.nome
          .toLowerCase()
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .includes(termo),
    )
    .sort((x, y) =>
      ordem === "nome"
        ? x.a.nome.localeCompare(y.a.nome, "pt-BR")
        : ordem === "menor"
          ? Number(x.s.pontos) - Number(y.s.pontos)
          : Number(y.s.pontos) - Number(x.s.pontos),
    );

  const pontuada = rodada.status === "pontuada";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="titulo mb-0">Atletas da rodada</h1>
        <Link href={`/pontuacao?rodada=${rodada.numero}`} className="botao-sec shrink-0 px-3 py-1.5 text-sm">
          Meu time
        </Link>
      </div>

      <SeletorAbas
        titulo="Rodada"
        itens={[...rodadas]
          .sort((a, b) => a.numero - b.numero)
          .map((r) => ({
            href: link({ rodada: r.numero }),
            rotulo: `Rodada ${r.numero}`,
            curto: `R${r.numero}`,
            ativo: r.numero === rodada.numero,
          }))}
      />
      {!pontuada && (
        <p className="text-xs opacity-70">
          Rodada em andamento: os pontos aparecem conforme os jogos terminam e podem mudar até a rodada ser fechada.
        </p>
      )}

      <section className="cartao space-y-3 p-3">
        <div className="flex flex-wrap gap-1.5">
          <Aba href={link({ pos: undefined })} ativa={!pos}>
            Todos
          </Aba>
          {POSICOES.map((p) => (
            <Aba key={p} href={link({ pos: p })} ativa={pos === p}>
              {p}
            </Aba>
          ))}
        </div>
        {/* busca, clube e ordem: formulário simples (funciona sem JavaScript) */}
        <form action="/atletas" className="grid grid-cols-2 gap-2">
          <input type="hidden" name="rodada" value={rodada.numero} />
          {pos && <input type="hidden" name="pos" value={pos} />}
          <input name="q" defaultValue={busca} placeholder="Buscar atleta" className="campo col-span-2 py-2" />
          <select name="clube" defaultValue={clube ?? ""} className="campo py-2" aria-label="Clube">
            <option value="">Todos os clubes</option>
            {(clubesData ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.sigla} · {c.nome}
              </option>
            ))}
          </select>
          <select name="ordem" defaultValue={ordem} className="campo py-2" aria-label="Ordenar">
            <option value="maior">Mais pontos</option>
            <option value="menor">Menos pontos</option>
            <option value="nome">Nome (A–Z)</option>
          </select>
          <button className="botao col-span-2 py-2">Filtrar</button>
        </form>
        {(busca || clube || ordem !== "maior") && (
          <Link href={link({ q: undefined, clube: undefined, ordem: undefined })} className="block text-center text-xs underline opacity-70">
            Limpar busca e filtros
          </Link>
        )}
      </section>

      <section className="cartao p-0">
        <div className="border-b border-borda px-4 py-2 text-xs opacity-70">
          {lista.length} {lista.length === 1 ? "atleta pontuou" : "atletas pontuaram"} · toque para ver o que cada um fez
        </div>
        <ul className="divide-y divide-borda">
          {lista.map(({ s, a }) => (
            <LinhaAtleta key={a.id} atleta={a} scout={s} regras={regras} />
          ))}
          {lista.length === 0 && (
            <li className="p-6 text-center text-sm opacity-70">
              {scouts.length ? "Nenhum atleta com esses filtros." : "Os pontos dos atletas aparecem depois dos jogos."}
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}

function LinhaAtleta({ atleta, scout, regras }: { atleta: Atleta; scout: Scout; regras: Map<string, Regra> }) {
  const pts = Number(scout.pontos);
  const tecnico = atleta.posicao === "TEC";
  const itens = Object.entries(scout.valores ?? {})
    .filter(([, v]) => Number(v) > 0)
    .map(([sigla, qtd]) => {
      const r = regras.get(sigla);
      return {
        sigla,
        qtd: Number(qtd),
        descricao: (r?.descricao ?? sigla).replace(/\s*\(.*\)\s*$/, ""),
        valor: Number(qtd) * Number(r?.pontos ?? 0),
      };
    })
    .sort((a, b) => b.valor - a.valor);

  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="w-9 text-center text-xs font-bold opacity-70" title={NOME_POSICAO[atleta.posicao]}>
            {atleta.posicao}
          </span>
          {atleta.clubes?.escudo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={atleta.clubes.escudo_url} alt="" className="h-6 w-6 object-contain" loading="lazy" />
          ) : (
            <span className="h-6 w-6" />
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{atleta.nome}</div>
            <div className="truncate text-xs opacity-60">{atleta.clubes?.nome ?? ""}</div>
          </div>
          <span className={`font-bold ${pts < 0 ? "text-red-400" : "text-destaque"}`}>{pontos(pts)}</span>
          <span className="text-xs opacity-50 transition group-open:rotate-180">▾</span>
        </summary>
        <div className="mx-4 mb-3 rounded-xl bg-black/25 px-3 py-2 text-xs">
          {tecnico ? (
            <p className="opacity-80">
              Média dos pontos dos atletas do {atleta.clubes?.sigla ?? "clube"} que entraram em campo: <b>{pontos(pts)}</b>
            </p>
          ) : itens.length === 0 ? (
            <p className="opacity-70">Entrou em campo, mas não teve nenhum scout.</p>
          ) : (
            <ul className="space-y-1">
              {itens.map((i) => (
                <li key={i.sigla} className="flex items-center gap-2">
                  <span className="w-7 shrink-0 font-bold opacity-80">{i.qtd}×</span>
                  <span className="flex-1">
                    {i.descricao} <span className="opacity-50">({i.sigla})</span>
                  </span>
                  <span
                    className={`font-semibold ${i.valor < 0 ? "text-red-400" : i.valor > 0 ? "text-verde" : "opacity-60"}`}
                  >
                    {i.valor > 0 ? "+" : ""}
                    {pontos(i.valor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex justify-between border-t border-white/10 pt-1.5 font-bold">
            <span>Total</span>
            <span>{pontos(pts)}</span>
          </div>
        </div>
      </details>
    </li>
  );
}

function Aba({ href, ativa, children }: { href: string; ativa: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 text-sm ${ativa ? "border-destaque bg-destaque text-black" : "border-borda"}`}
    >
      {children}
    </Link>
  );
}
