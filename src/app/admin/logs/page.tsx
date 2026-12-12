import { Suspense } from "react";
import Link from "next/link";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { AtualizarSozinho } from "@/components/AtualizarSozinho";
import { NOMES_RESULTADO, NOMES_TAREFA, type LogAutomacao, type Resultado } from "@/lib/logsAutomacao";

const POR_PAGINA = 100;
// a tarefa roda a cada 5 minutos: mais de 15 sem notícia é sinal de que parou
const PARADA_MIN = 15;

export default function AdminLogs({ searchParams }: PageProps<"/admin/logs">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/admin/logs">["searchParams"] }) {
  const { supabase, campeonatos } = await exigirAdmin();
  const sp = await searchParams;
  const texto = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filtroCamp = texto("campeonato");
  const filtroTarefa = texto("tarefa");
  const filtroResultado = texto("resultado");
  const limite = Math.min(Number(texto("limite")) || POR_PAGINA, 1000);

  let consulta = supabase.from("logs_automacao").select("*").order("ultima_em", { ascending: false }).limit(limite);
  if (filtroCamp === "geral") consulta = consulta.is("campeonato_id", null);
  else if (filtroCamp) consulta = consulta.eq("campeonato_id", Number(filtroCamp));
  if (filtroTarefa) consulta = consulta.eq("tarefa", filtroTarefa);
  if (filtroResultado) consulta = consulta.eq("resultado", filtroResultado);
  const { data: logs, error } = await consulta.returns<LogAutomacao[]>();

  // situação de cada tarefa: o registro mais recente de cada (campeonato, tarefa), sem filtro
  const { data: recentes } = await supabase
    .from("logs_automacao")
    .select("campeonato_id, tarefa, resultado, resumo, erro, ultima_em, fonte")
    .order("ultima_em", { ascending: false })
    .limit(300)
    .returns<Pick<LogAutomacao, "campeonato_id" | "tarefa" | "resultado" | "resumo" | "erro" | "ultima_em" | "fonte">[]>();
  const ultimo = new Map<string, NonNullable<typeof recentes>[number]>();
  // fonte da última vez que a tarefa buscou dados de fato (quando pula, não consulta nada)
  const ultimaFonte = new Map<string, string>();
  for (const r of recentes ?? []) {
    const chave = `${r.campeonato_id ?? "geral"}:${r.tarefa}`;
    if (!ultimo.has(chave)) ultimo.set(chave, r);
    if (r.fonte && !ultimaFonte.has(chave)) ultimaFonte.set(chave, r.fonte);
  }
  const ultimaExecucao = recentes?.[0]?.ultima_em ?? null;
  const minutosSemExecutar = ultimaExecucao ? minutosDesde(ultimaExecucao) : null;
  const nomeCamp = new Map(campeonatos.map((c) => [c.id, c.nome]));

  const filtrando = !!(filtroCamp || filtroTarefa || filtroResultado);
  const maisLink = new URLSearchParams({ ...(filtroCamp && { campeonato: filtroCamp }), ...(filtroTarefa && { tarefa: filtroTarefa }), ...(filtroResultado && { resultado: filtroResultado }), limite: String(limite + POR_PAGINA) });

  return (
    <div className="space-y-6">
      <AtualizarSozinho segundos={60} />

      <section className="cartao">
        <h2 className="mb-1 font-bold">Situação das automações</h2>
        <p className="mb-3 text-xs opacity-70">
          A tarefa automática roda a cada 5 minutos para cada campeonato. Horários de Brasília.
        </p>
        {ultimaExecucao ? (
          <p
            className={`mb-3 rounded-lg px-3 py-2 text-sm ${
              minutosSemExecutar! > PARADA_MIN ? "bg-red-500/15 text-red-300" : "bg-verde/10 text-verde"
            }`}
          >
            Última execução: {dataHoraCompleta(ultimaExecucao)} ({haQuanto(minutosSemExecutar!)})
            {minutosSemExecutar! > PARADA_MIN && ". A tarefa parece parada: confira as Scheduled Tasks no Coolify."}
          </p>
        ) : (
          <p className="mb-3 text-sm opacity-70">Nenhuma execução registrada ainda.</p>
        )}
        {campeonatos.map((c) => (
          <div key={c.id} className="mb-3 last:mb-0">
            <h3 className="mb-1 text-sm font-semibold">{c.nome}</h3>
            <ul className="space-y-1">
              {Object.keys(NOMES_TAREFA)
                .filter((t) => ultimo.has(`${c.id}:${t}`))
                .map((t) => {
                  const r = ultimo.get(`${c.id}:${t}`)!;
                  const fonte = r.fonte ?? ultimaFonte.get(`${c.id}:${t}`);
                  return (
                    <li key={t} className="flex items-start gap-2 text-xs">
                      <Selo resultado={r.resultado} />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{NOMES_TAREFA[t]}</span>
                        <span className="opacity-70"> · {r.erro ?? r.resumo}</span>
                        {fonte && (
                          <span className="block opacity-60">
                            {r.fonte ? "Fonte" : "Última fonte"}: <Fonte nome={fonte} />
                          </span>
                        )}
                      </span>
                      <span className="whitespace-nowrap opacity-60">{dataHoraCurta(r.ultima_em)}</span>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </section>

      <section className="cartao">
        <h2 className="mb-3 font-bold">Histórico</h2>
        <form className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <select name="campeonato" defaultValue={filtroCamp} className="campo text-sm">
            <option value="">Todos os campeonatos</option>
            {campeonatos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
            <option value="geral">Sem campeonato</option>
          </select>
          <select name="tarefa" defaultValue={filtroTarefa} className="campo text-sm">
            <option value="">Todas as tarefas</option>
            {Object.entries(NOMES_TAREFA).map(([t, nome]) => (
              <option key={t} value={t}>
                {nome}
              </option>
            ))}
          </select>
          <select name="resultado" defaultValue={filtroResultado} className="campo text-sm">
            <option value="">Todos os resultados</option>
            {Object.entries(NOMES_RESULTADO).map(([r, nome]) => (
              <option key={r} value={r}>
                {nome}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button className="botao flex-1 py-2 text-sm">Filtrar</button>
            {filtrando && (
              <Link href="/admin/logs" className="botao-sec py-2 text-sm">
                Limpar
              </Link>
            )}
          </div>
        </form>
        <p className="mb-3 text-xs opacity-70">
          Execuções iguais seguidas (mesma tarefa e mesmo resultado) aparecem juntas numa linha, com a primeira e a última
          vez que rodaram. Os registros ficam guardados por 30 dias (erros, 90).
        </p>

        {error && <p className="text-sm text-red-300">Não foi possível ler os logs: {error.message}</p>}
        {!error && !logs?.length && <p className="text-sm opacity-70">Nenhum registro{filtrando ? " com esses filtros" : ""}.</p>}

        <ul className="divide-y divide-borda">
          {(logs ?? []).map((l) => (
            <li key={l.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <Selo resultado={l.resultado} />
                <span className="font-semibold">{NOMES_TAREFA[l.tarefa] ?? l.tarefa}</span>
                <span className="opacity-60">· {l.campeonato_id ? (nomeCamp.get(l.campeonato_id) ?? `Campeonato ${l.campeonato_id}`) : "Geral"}</span>
                <span className="ml-auto whitespace-nowrap font-mono opacity-80">{dataHoraCompleta(l.ultima_em)}</span>
              </div>
              <p className="mt-1 text-sm">{l.resumo}</p>
              <p className="mt-0.5 text-xs opacity-70">
                Fonte:{" "}
                {l.fonte ? <Fonte nome={l.fonte} /> : <span className="opacity-70">{l.resultado === "pulada" ? "não consultou nenhuma (pulada)" : "não registrada"}</span>}
              </p>
              {l.erro && <p className="mt-1 rounded-lg bg-red-500/15 px-2 py-1 text-xs break-words text-red-300">{l.erro}</p>}
              <p className="mt-1 text-xs opacity-60">
                {l.repeticoes > 1
                  ? `Executada ${l.repeticoes} vezes, de ${dataHoraCompleta(l.criado_em)} a ${dataHoraCompleta(l.ultima_em)}`
                  : `Executada em ${dataHoraCompleta(l.ultima_em)}`}
                {l.duracao_ms != null && ` · levou ${duracao(l.duracao_ms)}`}
              </p>
              {l.detalhes && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer opacity-60">Detalhes</summary>
                  <pre className="mt-1 overflow-x-auto rounded-lg bg-black/30 p-2 text-[11px]">{JSON.stringify(l.detalhes, null, 2)}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
        {(logs?.length ?? 0) >= limite && limite < 1000 && (
          <Link href={`/admin/logs?${maisLink}`} className="botao-sec mt-3 w-full text-sm">
            Ver mais antigos
          </Link>
        )}
      </section>
    </div>
  );
}

/** Nome da fonte em destaque ("ESPN + API-Football" vira dois selos). */
function Fonte({ nome }: { nome: string }) {
  return (
    <>
      {nome.split(" + ").map((f, i) => (
        <span key={i} className="mr-1 inline-block rounded bg-destaque/15 px-1.5 py-px text-[11px] font-medium text-destaque">
          {f}
        </span>
      ))}
    </>
  );
}

function Selo({ resultado }: { resultado: Resultado }) {
  const cor =
    resultado === "erro" ? "bg-red-500/20 text-red-300" : resultado === "sucesso" ? "bg-verde/15 text-verde" : "bg-white/10 opacity-70";
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cor}`}>{NOMES_RESULTADO[resultado]}</span>;
}

const FUSO = "America/Sao_Paulo";

/** 12/12/2026 14:05:12 (Brasília) */
function dataHoraCompleta(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** 12/12 14:05 (Brasília) */
function dataHoraCurta(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function minutosDesde(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
}

function haQuanto(min: number) {
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

function duracao(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
