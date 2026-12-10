import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { NOME_POSICAO, POSICOES, pontos, type Posicao } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";

export default function PontuacaoPage({ searchParams }: PageProps<"/pontuacao">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

type JogadorRodada = {
  id: number;
  nome: string;
  posicao: Posicao;
  clubes: { sigla: string } | null;
};
type Scout = { jogador_id: number; valores: Record<string, number>; pontos: number; variacao: number };

const ORDEM: Record<Posicao, number> = { GOL: 0, LAT: 1, ZAG: 2, MEI: 3, ATA: 4, TEC: 5 };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/pontuacao">["searchParams"] }) {
  const { supabase, perfil } = await exigirMembro();
  const sp = await searchParams;

  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status")
    .in("status", ["fechada", "pontuada"])
    .order("numero", { ascending: false });
  if (!rodadas?.length) {
    return (
      <div>
        <h1 className="titulo">Pontuação</h1>
        <p className="cartao text-center text-sm opacity-70">Nenhuma rodada fechou ainda.</p>
      </div>
    );
  }
  const rodada = rodadas.find((r) => String(r.numero) === sp.rodada) ?? rodadas[0];
  const timeId = typeof sp.time === "string" ? sp.time : perfil.id;
  const posFiltro = POSICOES.find((p) => p === sp.pos);
  const link = (q: Record<string, string | number | undefined>) =>
    `/pontuacao?${new URLSearchParams(
      Object.entries({ rodada: rodada.numero, time: timeId === perfil.id ? undefined : timeId, pos: posFiltro, ...q })
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    )}`;

  // time escalado (o seu ou o de quem você clicou no ranking)
  const { data: escalacao } = await supabase
    .from("escalacoes")
    .select("id, pontos, formacao, capitao_id, perfis(nome, nome_time), escalacao_jogadores(jogador_id)")
    .eq("rodada", rodada.numero)
    .eq("usuario_id", timeId)
    .maybeSingle();
  const idsTime = (escalacao?.escalacao_jogadores ?? []).map((j) => j.jogador_id as number);
  const dono = escalacao?.perfis as unknown as { nome: string; nome_time: string } | null;

  // todos os scouts da rodada
  const { data: scoutsData } = await supabase
    .from("scouts")
    .select("jogador_id, valores, pontos, variacao")
    .eq("rodada", rodada.numero)
    .order("pontos", { ascending: false })
    .limit(1000);
  const scouts = (scoutsData ?? []) as Scout[];
  const scoutPor = new Map(scouts.map((s) => [s.jogador_id, s]));

  const idsJogadores = [...new Set([...idsTime, ...scouts.map((s) => s.jogador_id)])];
  const { data: jogadoresData } = idsJogadores.length
    ? await supabase.from("jogadores").select("id, nome, posicao, clubes(sigla)").in("id", idsJogadores)
    : { data: [] };
  const jogadores = new Map(((jogadoresData ?? []) as unknown as JogadorRodada[]).map((j) => [j.id, j]));

  const doTime = idsTime
    .map((id) => jogadores.get(id))
    .filter((j): j is JogadorRodada => !!j)
    .sort((a, b) => ORDEM[a.posicao] - ORDEM[b.posicao]);

  const destaque = scouts
    .map((s) => ({ s, j: jogadores.get(s.jogador_id) }))
    .filter((x): x is { s: Scout; j: JogadorRodada } => !!x.j && (!posFiltro || x.j.posicao === posFiltro))
    .slice(0, 60);

  const pontuada = rodada.status === "pontuada";

  return (
    <div className="space-y-4">
      <h1 className="titulo">Pontuação</h1>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {rodadas.map((r) => (
          <Aba key={r.numero} href={link({ rodada: r.numero })} ativa={r.numero === rodada.numero}>
            R{r.numero}
          </Aba>
        ))}
      </div>
      {!pontuada && (
        <p className="text-xs opacity-70">
          Rodada em andamento: os pontos aparecem conforme os jogos terminam e podem mudar até a rodada ser fechada.
        </p>
      )}

      <section className="cartao p-0">
        <div className="flex items-center justify-between border-b border-borda px-4 py-3">
          <div>
            <div className="font-bold">
              {timeId === perfil.id ? "Meu time" : dono?.nome_time || dono?.nome || "Time"}
            </div>
            {escalacao && <div className="text-xs opacity-60">{escalacao.formacao}</div>}
          </div>
          {escalacao && (
            <span className="text-lg font-bold text-destaque">
              {pontos(
                pontuada
                  ? escalacao.pontos
                  : doTime.reduce(
                      (t, j) => t + Number(scoutPor.get(j.id)?.pontos ?? 0) * (j.id === escalacao.capitao_id ? 2 : 1),
                      0,
                    ),
              )}
            </span>
          )}
        </div>
        {!escalacao && <p className="p-6 text-center text-sm opacity-70">Nenhum time escalado nesta rodada.</p>}
        <ul className="divide-y divide-borda">
          {doTime.map((j) => (
            <LinhaJogador
              key={j.id}
              jogador={j}
              scout={scoutPor.get(j.id)}
              capitao={j.id === escalacao?.capitao_id}
            />
          ))}
        </ul>
        {timeId !== perfil.id && (
          <Link href={link({ time: undefined })} className="block border-t border-borda px-4 py-3 text-center text-sm">
            Ver meu time
          </Link>
        )}
      </section>

      <section className="cartao p-0">
        <div className="border-b border-borda px-4 py-3">
          <div className="font-bold">Atletas da rodada {rodada.numero}</div>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            <Aba href={link({ pos: undefined })} ativa={!posFiltro}>
              Todos
            </Aba>
            {POSICOES.map((p) => (
              <Aba key={p} href={link({ pos: p })} ativa={posFiltro === p}>
                {p}
              </Aba>
            ))}
          </div>
        </div>
        <ul className="divide-y divide-borda">
          {destaque.map(({ s, j }) => (
            <LinhaJogador key={j.id} jogador={j} scout={s} capitao={false} />
          ))}
          {destaque.length === 0 && (
            <li className="p-6 text-center text-sm opacity-70">Os pontos dos atletas aparecem depois dos jogos.</li>
          )}
        </ul>
      </section>
    </div>
  );
}

function LinhaJogador({ jogador, scout, capitao }: { jogador: JogadorRodada; scout?: Scout; capitao: boolean }) {
  const valores = Object.entries(scout?.valores ?? {}).filter(([, v]) => Number(v) > 0);
  const pts = Number(scout?.pontos ?? 0) * (capitao ? 2 : 1);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span className="w-9 text-center text-xs font-bold opacity-70" title={NOME_POSICAO[jogador.posicao]}>
        {jogador.posicao}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">
          {jogador.nome}
          {capitao && <span className="ml-1 rounded bg-destaque px-1 text-[10px] text-black">C ×2</span>}
        </div>
        <div className="truncate text-xs opacity-60">
          {jogador.clubes?.sigla ?? ""}
          {valores.length > 0 && " · " + valores.map(([k, v]) => (Number(v) > 1 ? `${v}${k}` : k)).join(" ")}
          {!scout && " · não jogou"}
        </div>
      </div>
      <span className={`font-bold ${pts < 0 ? "text-red-400" : "text-destaque"}`}>{scout ? pontos(pts) : "–"}</span>
    </li>
  );
}

function Aba({ href, ativa, children }: { href: string; ativa: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm ${
        ativa ? "border-destaque bg-destaque text-black" : "border-borda"
      }`}
    >
      {children}
    </Link>
  );
}
