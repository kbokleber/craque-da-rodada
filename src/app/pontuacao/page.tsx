import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { AvatarAtleta } from "@/components/Avatar";
import {
  moeda,
  MULT_CAPITAO,
  NOME_POSICAO,
  POSICOES,
  pontos,
  quemPontua,
  variacaoPrevista,
  type MembroTime,
  type Posicao,
} from "@/lib/futebol";
import { BotaoPro } from "@/components/BotaoPro";
import { Carregando } from "@/components/Carregando";
import { SeletorAbas } from "@/components/SeletorAbas";
import { AtualizarSozinho } from "@/components/AtualizarSozinho";
import { NomeTime } from "@/components/NomeTime";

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
  preco: number;
  foto_url: string | null;
  espn_id: number | null;
  clubes: { sigla: string; cor: string | null; escudo_url: string | null } | null;
};
type Scout = { jogador_id: number; valores: Record<string, number>; pontos: number; variacao: number };

const ORDEM: Record<Posicao, number> = { GOL: 0, LAT: 1, ZAG: 2, MEI: 3, ATA: 4, TEC: 5 };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/pontuacao">["searchParams"] }) {
  const { supabase, perfil, camp } = await exigirMembro();
  const sp = await searchParams;

  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status")
    .eq("campeonato_id", camp)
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
  // e todos os scouts da rodada, em paralelo
  const [{ data: escalacao }, { data: scoutsData }, { data: regrasData }] = await Promise.all([
    supabase
      .from("escalacoes")
      .select("id, pontos, formacao, capitao_id, perfis(nome, nome_time), escalacao_jogadores(jogador_id, reserva, luxo, entrou)")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .eq("usuario_id", timeId)
      .maybeSingle(),
    supabase
      .from("scouts")
      .select("jogador_id, valores, pontos, variacao")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .order("pontos", { ascending: false })
      .limit(1000),
    supabase.from("regras_pontuacao").select("sigla, descricao, pontos"),
  ]);
  const membros = (escalacao?.escalacao_jogadores ?? []) as {
    jogador_id: number;
    reserva: boolean;
    luxo: boolean;
    entrou: boolean | null;
  }[];
  const idsTime = membros.map((j) => j.jogador_id);
  const membroPor = new Map(membros.map((m) => [m.jogador_id, m]));
  const dono = escalacao?.perfis as unknown as { nome: string; nome_time: string } | null;

  const scouts = (scoutsData ?? []) as Scout[];
  const regras = new Map(((regrasData ?? []) as Regra[]).map((r) => [r.sigla, r]));
  const scoutPor = new Map(scouts.map((s) => [s.jogador_id, s]));

  const idsJogadores = [...new Set([...idsTime, ...scouts.map((s) => s.jogador_id)])];
  const { data: jogadoresData } = idsJogadores.length
    ? await supabase.from("jogadores").select("id, nome, posicao, preco, foto_url, espn_id, clubes(sigla, cor, escudo_url)").in("id", idsJogadores)
    : { data: [] };
  const jogadores = new Map(((jogadoresData ?? []) as unknown as JogadorRodada[]).map((j) => [j.id, j]));

  const doTime = idsTime
    .map((id) => jogadores.get(id))
    .filter((j): j is JogadorRodada => !!j)
    .sort((a, b) => ORDEM[a.posicao] - ORDEM[b.posicao]);
  const titulares = doTime.filter((j) => !membroPor.get(j.id)?.reserva);
  const reservas = doTime.filter((j) => membroPor.get(j.id)?.reserva);

  const destaque = scouts
    .map((s) => ({ s, j: jogadores.get(s.jogador_id) }))
    .filter((x): x is { s: Scout; j: JogadorRodada } => !!x.j && (!posFiltro || x.j.posicao === posFiltro))
    .slice(0, 60);

  const pontuada = rodada.status === "pontuada";

  // quem conta pontos: gravado na pontuação final; ao vivo, calculado com a mesma regra
  const contam = pontuada
    ? new Set(membros.filter((m) => m.entrou ?? !m.reserva).map((m) => m.jogador_id))
    : quemPontua(
        doTime.map<MembroTime>((j) => ({
          id: j.id,
          posicao: j.posicao,
          reserva: !!membroPor.get(j.id)?.reserva,
          luxo: !!membroPor.get(j.id)?.luxo,
        })),
        escalacao?.capitao_id ?? null,
        new Map(scouts.map((s) => [s.jogador_id, Number(s.pontos)])),
      );

  // valorização (PRO): na rodada pontuada, a que foi aplicada; ao vivo, a prevista pelos pontos parciais
  const pro = !!perfil.pro;
  const variacaoDe = (j: JogadorRodada) => {
    const s = scoutPor.get(j.id);
    if (!s) return 0;
    return pontuada ? Number(s.variacao) : variacaoPrevista(Number(j.preco), Number(s.pontos));
  };
  const valorizacaoTime = doTime.filter((j) => contam.has(j.id)).reduce((t, j) => t + variacaoDe(j), 0);

  // reserva que entrou -> titular da mesma posição que não contou (o capitão por último)
  const substituto = new Map<number, JogadorRodada>();
  for (const r of reservas.filter((x) => contam.has(x.id))) {
    const sai = titulares
      .filter((t) => t.posicao === r.posicao && !contam.has(t.id) && !substituto.has(t.id))
      .sort((a, b) => Number(a.id === escalacao?.capitao_id) - Number(b.id === escalacao?.capitao_id) || a.id - b.id)[0];
    if (sai) substituto.set(sai.id, r);
  }
  const entraram = new Set([...substituto.values()].map((r) => r.id));
  const banco = reservas.filter((r) => !entraram.has(r.id));
  const substituidos = titulares.filter((t) => substituto.has(t.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="titulo mb-0!">Pontuação</h1>
        {pro ? (
          <Link href="/parciais" className="botao-sec shrink-0 px-3 py-1.5 text-sm">
            👥 Parciais com amigos
          </Link>
        ) : (
          <BotaoPro pro={pro} />
        )}
      </div>

      <SeletorAbas
        titulo="Rodada"
        itens={[...rodadas]
          .sort((a, b) => a.numero - b.numero)
          .map((r) => ({ href: link({ rodada: r.numero }), rotulo: `Rodada ${r.numero}`, curto: `R${r.numero}`, ativo: r.numero === rodada.numero }))}
      />
      {!pontuada && (
        <p className="text-xs opacity-70">
          Rodada em andamento: os pontos são parciais, atualizam sozinhos durante os jogos e podem mudar até a rodada
          ser fechada.
        </p>
      )}
      {!pontuada && <AtualizarSozinho segundos={60} />}

      <section className="cartao p-0">
        <div className="flex items-center justify-between border-b border-borda px-4 py-3">
          <div>
            <div className="font-bold">
              {timeId === perfil.id ? "Meu time" : dono ? <NomeTime time={dono.nome_time} dono={dono.nome} /> : "Time"}
            </div>
            {escalacao && <div className="text-xs opacity-60">{escalacao.formacao}</div>}
            {escalacao &&
              (pro ? (
                <div
                  className={`text-xs font-semibold ${valorizacaoTime > 0 ? "text-verde" : valorizacaoTime < 0 ? "text-red-400" : "opacity-70"}`}
                >
                  {pontuada ? "Valorização" : "Valorização ao vivo"}: {valorizacaoTime > 0 ? "▲ +" : valorizacaoTime < 0 ? "▼ −" : ""}
                  {moeda(Math.abs(valorizacaoTime))}
                </div>
              ) : (
                <div className="text-xs opacity-50">🔒 Valorização ao vivo: recurso PRO</div>
              ))}
          </div>
          {escalacao && (
            <span className="text-lg font-bold text-destaque">
              {pontos(
                pontuada
                  ? escalacao.pontos
                  : doTime
                      .filter((j) => contam.has(j.id))
                      .reduce(
                      (t, j) => t + Number(scoutPor.get(j.id)?.pontos ?? 0) * (j.id === escalacao.capitao_id ? MULT_CAPITAO : 1),
                      0,
                    ),
              )}
            </span>
          )}
        </div>
        {!escalacao && <p className="p-6 text-center text-sm opacity-70">Nenhum time escalado nesta rodada.</p>}
        <ul className="divide-y divide-borda">
          {titulares.map((j) => {
            const r = substituto.get(j.id);
            // quem entrou aparece no lugar do titular; o titular vai para "Substituídos"
            return r ? (
              <LinhaJogador
                key={r.id}
                jogador={r}
                scout={scoutPor.get(r.id)}
                capitao={false}
                regras={regras}
                variacao={pro ? variacaoDe : undefined}
                luxo={!!membroPor.get(r.id)?.luxo}
                noLugarDe={j.nome}
              />
            ) : (
              <LinhaJogador
                key={j.id}
                jogador={j}
                scout={scoutPor.get(j.id)}
                capitao={j.id === escalacao?.capitao_id}
                regras={regras}
                variacao={pro ? variacaoDe : undefined}
              />
            );
          })}
        </ul>
        {substituidos.length > 0 && (
          <>
            <div className="border-t border-borda bg-black/20 px-4 py-1.5 text-xs font-bold uppercase tracking-wide opacity-70">
              Substituídos
            </div>
            <ul className="divide-y divide-borda">
              {substituidos.map((j) => {
                const r = substituto.get(j.id)!;
                return (
                  <LinhaJogador
                    key={j.id}
                    jogador={j}
                    scout={scoutPor.get(j.id)}
                    capitao={j.id === escalacao?.capitao_id}
                    regras={regras}
                    variacao={pro ? variacaoDe : undefined}
                    fora
                    situacao={scoutPor.has(j.id) ? `trocado por ${r.nome} (luxo)` : `saiu para ${r.nome}`}
                  />
                );
              })}
            </ul>
          </>
        )}
        {banco.length > 0 && (
          <>
            <div className="border-t border-borda bg-black/20 px-4 py-1.5 text-xs font-bold uppercase tracking-wide opacity-70">
              Reservas
            </div>
            <ul className="divide-y divide-borda">
              {banco.map((j) => (
                <LinhaJogador
                  key={j.id}
                  jogador={j}
                  scout={scoutPor.get(j.id)}
                  capitao={false}
                  regras={regras}
                  variacao={pro ? variacaoDe : undefined}
                  luxo={!!membroPor.get(j.id)?.luxo}
                  fora={!contam.has(j.id)}
                  situacao={contam.has(j.id) ? "entrou" : "ficou no banco"}
                />
              ))}
            </ul>
          </>
        )}
        {timeId !== perfil.id && (
          <Link href={link({ time: undefined })} className="block border-t border-borda px-4 py-3 text-center text-sm">
            Ver meu time
          </Link>
        )}
      </section>

      <section className="cartao p-0">
        <div className="border-b border-borda px-4 py-3">
          <div className="font-bold">Atletas da rodada {rodada.numero}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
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
            <LinhaJogador key={j.id} jogador={j} scout={s} capitao={false} regras={regras} variacao={pro ? variacaoDe : undefined} />
          ))}
          {destaque.length === 0 && (
            <li className="p-6 text-center text-sm opacity-70">Os pontos dos atletas aparecem depois dos jogos.</li>
          )}
        </ul>
        <Link
          href={`/atletas?rodada=${rodada.numero}`}
          className="block border-t border-borda px-4 py-3 text-center text-sm font-semibold text-destaque"
        >
          Ver todos os atletas da rodada, com busca e filtros →
        </Link>
      </section>
    </div>
  );
}

type Regra = { sigla: string; descricao: string; pontos: number };

function LinhaJogador({
  jogador,
  scout,
  capitao,
  regras,
  luxo = false,
  situacao,
  fora = false,
  noLugarDe,
  variacao,
}: {
  jogador: JogadorRodada;
  scout?: Scout;
  capitao: boolean;
  regras: Map<string, Regra>;
  luxo?: boolean;
  situacao?: string;
  /** não contou pontos para o time (fica apagado) */
  fora?: boolean;
  /** reserva que entrou: nome do titular que ele substituiu */
  noLugarDe?: string;
  /** PRO: quanto o preço muda (prevista ao vivo, aplicada depois de pontuada) */
  variacao?: (j: JogadorRodada) => number;
}) {
  const valores = Object.entries(scout?.valores ?? {}).filter(([, v]) => Number(v) > 0);
  const base = Number(scout?.pontos ?? 0);
  const pts = base * (capitao ? MULT_CAPITAO : 1);
  const tecnico = jogador.posicao === "TEC";

  // cada scout vira uma linha: quantidade, o que foi e quanto valeu
  const itens = valores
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
    <li className={fora ? "opacity-50" : ""}>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="w-8 shrink-0 text-center text-xs font-bold opacity-70" title={NOME_POSICAO[jogador.posicao]}>
            {jogador.posicao}
          </span>
          <AvatarAtleta key={jogador.id} atleta={jogador} clube={jogador.clubes} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">
              {jogador.nome}
              {capitao && <span className="ml-1 rounded bg-destaque px-1 text-[10px] text-black">C ×1,5</span>}
              {luxo && <span className="ml-1 rounded bg-sky-400 px-1 text-[10px] text-black">★ luxo</span>}
            </div>
            {noLugarDe && (
              <div className="truncate text-xs font-semibold text-verde">⇄ entrou no lugar de {noLugarDe}</div>
            )}
            <div className="truncate text-xs opacity-60">
              {jogador.clubes?.sigla ?? ""}
              {!scout && " · não jogou"}
              {situacao && ` · ${situacao}`}
            </div>
          </div>
          <span className="text-right">
            <span className={`block font-bold ${pts < 0 ? "text-red-400" : "text-destaque"}`}>{scout ? pontos(pts) : "–"}</span>
            {scout && variacao && <Variacao valor={variacao(jogador)} />}
          </span>
          {scout && <span className="text-xs opacity-50 transition group-open:rotate-180">▾</span>}
        </summary>
        {scout && (
          <div className="mx-4 mb-3 rounded-xl bg-black/25 px-3 py-2 text-xs">
            {tecnico ? (
              <p className="opacity-80">
                Média dos pontos dos atletas do {jogador.clubes?.sigla ?? "clube"} que entraram em campo:{" "}
                <b>{pontos(base)}</b>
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
                    <span className={`font-semibold ${i.valor < 0 ? "text-red-400" : i.valor > 0 ? "text-verde" : "opacity-60"}`}>
                      {i.valor > 0 ? "+" : ""}
                      {pontos(i.valor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex justify-between border-t border-white/10 pt-1.5 font-bold">
              <span>Total{capitao ? " (capitão ×1,5)" : ""}</span>
              <span>
                {capitao && <span className="mr-1 font-normal opacity-60">{pontos(base)} × 1,5 =</span>}
                {pontos(pts)}
              </span>
            </div>
          </div>
        )}
      </details>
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

function Variacao({ valor }: { valor: number }) {
  if (!valor) return <span className="block text-[10px] opacity-50">F$ 0,00</span>;
  return (
    <span className={`block whitespace-nowrap text-[10px] font-semibold ${valor > 0 ? "text-verde" : "text-red-400"}`}>
      {valor > 0 ? "▲ +" : "▼ −"}
      {moeda(Math.abs(valor))}
    </span>
  );
}
