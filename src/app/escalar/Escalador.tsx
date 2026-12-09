"use client";

import { useMemo, useState, useTransition } from "react";
import { FORMACOES, moeda, NOME_POSICAO, POSICOES, type Clube, type Jogador, type Posicao } from "@/lib/futebol";
import { salvarEscalacao } from "./actions";

type Props = {
  clubes: Clube[];
  jogadores: Jogador[];
  patrimonio: number;
  inicial: { formacao: string; capitao: number; jogadores: number[] } | null;
};

// Ordem das linhas no campo, de cima (ataque) para baixo (gol)
const LINHAS: Posicao[] = ["ATA", "MEI", "LAT", "ZAG", "GOL", "TEC"];

export function Escalador({ clubes, jogadores, patrimonio, inicial }: Props) {
  const porId = useMemo(() => new Map(jogadores.map((j) => [j.id, j])), [jogadores]);
  const clubePorId = useMemo(() => new Map(clubes.map((c) => [c.id, c])), [clubes]);

  const [formacao, setFormacao] = useState(inicial?.formacao ?? "4-3-3");
  const [escalados, setEscalados] = useState<number[]>(
    // jogadores que saíram do mercado desde a última rodada ficam de fora
    (inicial?.jogadores ?? []).filter((id) => porId.has(id)),
  );
  const [capitao, setCapitao] = useState<number | null>(
    inicial && porId.has(inicial.capitao) ? inicial.capitao : null,
  );
  const [mercado, setMercado] = useState<Posicao | null>(null);
  const [busca, setBusca] = useState("");
  const [clubeFiltro, setClubeFiltro] = useState<number | "">("");
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  const vagas = FORMACOES[formacao];
  const doTime = escalados.map((id) => porId.get(id)!).filter(Boolean);
  const custo = doTime.reduce((s, j) => s + j.preco, 0);
  const saldo = patrimonio - custo;

  const porPosicao = (p: Posicao) => doTime.filter((j) => j.posicao === p);
  const completo = POSICOES.every((p) => porPosicao(p).length === vagas[p]);

  function trocarFormacao(f: string) {
    setFormacao(f);
    // remove quem sobrou nas posições que perderam vagas
    const nova = FORMACOES[f];
    const manter: number[] = [];
    for (const p of POSICOES) {
      manter.push(...porPosicao(p).slice(0, nova[p]).map((j) => j.id));
    }
    setEscalados(manter);
    if (capitao && !manter.includes(capitao)) setCapitao(null);
  }

  function escalar(j: Jogador) {
    if (porPosicao(j.posicao).length >= vagas[j.posicao]) return;
    setEscalados((e) => [...e, j.id]);
    setMensagem(null);
    if (porPosicao(j.posicao).length + 1 >= vagas[j.posicao]) setMercado(null);
  }

  function remover(id: number) {
    setEscalados((e) => e.filter((x) => x !== id));
    if (capitao === id) setCapitao(null);
    setMensagem(null);
  }

  function salvar() {
    if (!completo) return setMensagem({ ok: false, texto: "Complete todas as posições." });
    if (!capitao) return setMensagem({ ok: false, texto: "Escolha o capitão (toque na ©)." });
    if (saldo < 0) return setMensagem({ ok: false, texto: "Seu time passou do orçamento." });
    iniciar(async () => {
      const r = await salvarEscalacao(formacao, escalados, capitao);
      setMensagem({ ok: r.ok, texto: r.mensagem });
    });
  }

  const listaMercado = mercado
    ? jogadores.filter(
        (j) =>
          j.posicao === mercado &&
          !escalados.includes(j.id) &&
          (clubeFiltro === "" || j.clube_id === clubeFiltro) &&
          j.nome.toLowerCase().includes(busca.toLowerCase()),
      )
    : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <select
          value={formacao}
          onChange={(e) => trocarFormacao(e.target.value)}
          className="campo w-auto"
          aria-label="Formação"
        >
          {Object.keys(FORMACOES).map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <div className="flex-1 text-right text-sm">
          <div>Time: {moeda(custo)}</div>
          <div className={saldo < 0 ? "font-bold text-red-400" : "text-verde"}>Sobra: {moeda(saldo)}</div>
        </div>
      </div>

      {/* Campo */}
      <div className="space-y-3 rounded-2xl border border-borda bg-gradient-to-b from-emerald-800/60 to-emerald-950/60 p-3">
        {LINHAS.filter((p) => vagas[p] > 0).map((p) => (
          <div key={p}>
            <div className="mb-1 text-center text-[11px] uppercase tracking-wide opacity-70">{NOME_POSICAO[p]}</div>
            <div className="flex flex-wrap justify-center gap-2">
              {Array.from({ length: vagas[p] }).map((_, i) => {
                const j = porPosicao(p)[i];
                if (!j) {
                  return (
                    <button
                      key={i}
                      onClick={() => setMercado(p)}
                      className="flex h-16 w-20 items-center justify-center rounded-xl border border-dashed border-white/40 text-2xl"
                      aria-label={`Escolher ${NOME_POSICAO[p]}`}
                    >
                      +
                    </button>
                  );
                }
                const clube = clubePorId.get(j.clube_id);
                return (
                  <div key={j.id} className="relative w-20 rounded-xl bg-black/40 p-1 text-center">
                    <div
                      className="mx-auto mb-1 h-1.5 w-10 rounded-full"
                      style={{ background: clube?.cor ?? "#888" }}
                    />
                    <div className="truncate text-xs font-semibold">{j.nome}</div>
                    <div className="text-[10px] opacity-70">
                      {clube?.sigla} · {moeda(j.preco)}
                    </div>
                    <div className="mt-1 flex justify-center gap-1">
                      {p !== "TEC" && (
                        <button
                          onClick={() => setCapitao(j.id)}
                          className={`rounded px-1 text-[11px] ${capitao === j.id ? "bg-destaque text-black" : "bg-white/10"}`}
                          aria-label="Capitão"
                        >
                          ©
                        </button>
                      )}
                      <button
                        onClick={() => remover(j.id)}
                        className="rounded bg-white/10 px-1 text-[11px]"
                        aria-label="Remover"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs opacity-70">O capitão (©) pontua em dobro.</p>

      <button className="botao w-full" onClick={salvar} disabled={salvando}>
        {salvando ? "Salvando..." : "Salvar time"}
      </button>
      {mensagem && (
        <p className={mensagem.ok ? "text-verde" : "text-red-400"} role="status">
          {mensagem.texto}
        </p>
      )}

      {/* Mercado (folha que sobe de baixo) */}
      {mercado && (
        <div className="fixed inset-0 z-30 flex flex-col bg-black/60" onClick={() => setMercado(null)}>
          <div
            className="mt-auto max-h-[85vh] overflow-hidden rounded-t-3xl border-t border-borda bg-background"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2 border-b border-borda p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Mercado · {NOME_POSICAO[mercado]}</h2>
                <button onClick={() => setMercado(null)} className="text-2xl" aria-label="Fechar">
                  ×
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar jogador"
                  className="campo"
                />
                <select
                  value={clubeFiltro}
                  onChange={(e) => setClubeFiltro(e.target.value ? Number(e.target.value) : "")}
                  className="campo w-28"
                  aria-label="Clube"
                >
                  <option value="">Todos</option>
                  {clubes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.sigla}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs opacity-70">Você tem {moeda(saldo)} sobrando.</p>
            </div>
            <ul className="max-h-[60vh] divide-y divide-borda overflow-y-auto pb-[env(safe-area-inset-bottom)]">
              {listaMercado.map((j) => {
                const clube = clubePorId.get(j.clube_id);
                const caro = j.preco > saldo;
                return (
                  <li key={j.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="h-8 w-1.5 rounded-full" style={{ background: clube?.cor ?? "#888" }} />
                    <div className="flex-1">
                      <div className="font-medium">{j.nome}</div>
                      <div className="text-xs opacity-70">{clube?.nome}</div>
                    </div>
                    <div className={`text-sm ${caro ? "text-red-400" : ""}`}>{moeda(j.preco)}</div>
                    <button onClick={() => escalar(j)} className="botao px-3 py-2 text-sm">
                      Escalar
                    </button>
                  </li>
                );
              })}
              {listaMercado.length === 0 && <li className="p-6 text-center text-sm opacity-70">Nenhum jogador.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
