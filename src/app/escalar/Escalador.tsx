"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Avatar, fotoEspn } from "@/components/Avatar";
import { Camisa } from "@/components/Camisa";
import {
  dataHora,
  FORMACOES,
  minimoParaValorizar,
  moeda,
  MULT_CAPITAO,
  NOME_POSICAO,
  pontos,
  POSICOES,
  SITUACAO,
  type Camisa as TipoCamisa,
  type Clube,
  type Jogador,
  type Posicao,
} from "@/lib/futebol";
import { salvarEscalacao } from "./actions";

/** Um jogo da rodada: o primeiro clube (mandante) joga em casa. */
export type Confronto = {
  id: number;
  data_hora: string | null;
  status: string;
  mandante_id: number | null;
  visitante_id: number | null;
};

type Props = {
  clubes: Clube[];
  jogadores: Jogador[];
  /** jogos da rodada que está sendo escalada */
  partidas: Confronto[];
  patrimonio: number;
  nomeTime: string;
  camisa: TipoCamisa;
  /** plano PRO: mostra o mínimo de pontos para cada atleta valorizar */
  pro: boolean;
  inicial: { formacao: string; capitao: number; jogadores: number[]; reservas: number[]; luxo: number | null } | null;
  /** nomes de quem estava no time e deixou o clube (ou o campeonato): já saíram da escalação */
  saidas?: string[];
  /**
   * Mercado fechado: mostra o time da rodada só para ver, com os pontos (parciais ou finais).
   * Nada pode ser trocado, removido nem salvo.
   */
  somenteLeitura?: {
    /** total do time na rodada */
    pontos: number;
    /** pontos de cada atleta do time que entrou em campo (capitão sem o 1,5x) */
    pontosPor: Record<number, number>;
    /** quem contou pontos para o time: titulares que jogaram e reservas que entraram */
    contam: number[];
  };
};

// Cor da etiqueta de cada posição (banco e laterais)
const COR_POSICAO: Record<Posicao, string> = {
  GOL: "#f59e0b",
  LAT: "#34d399",
  ZAG: "#60a5fa",
  MEI: "#c084fc",
  ATA: "#f87171",
  TEC: "#e5e7eb",
};

// Banco: um reserva por posição (técnico não tem reserva)
const POS_BANCO: Posicao[] = ["GOL", "ZAG", "LAT", "MEI", "ATA"];
type Banco = Partial<Record<Posicao, number>>;
type Opcoes = { indice?: number; trocar?: number; reserva?: boolean };

/**
 * Uma vaga no campo: posição, índice dentro da posição, rótulo, coordenadas do centro (% do gramado)
 * e largura da vaga (% do gramado), para que nome e preço caibam sem sair do campo.
 */
type Vaga = { posicao: Posicao; indice: number; rotulo: string; x: number; y: number; w: number };

/**
 * Distribui n vagas numa linha do campo, centralizadas. A largura de cada vaga encolhe com o
 * número de jogadores na linha, e as vagas das pontas nunca passam da borda do gramado.
 */
function linha(n: number) {
  const w = Math.min(23, 98 / n);
  const passo = n > 1 ? Math.min(26, (98 - w) / (n - 1)) : 0;
  return { w, xs: Array.from({ length: n }, (_, i) => 50 + (i - (n - 1) / 2) * passo) };
}

/** Monta as vagas do gramado para a formação; o técnico fica no canto, ao lado do goleiro. */
function montarVagas(vagas: Record<Posicao, number>): Vaga[] {
  const lista: Vaga[] = [];
  const add = (itens: { posicao: Posicao; indice: number; rotulo: string }[], y: number) => {
    const { w, xs } = linha(itens.length);
    itens.forEach((it, i) => lista.push({ ...it, x: xs[i], y, w }));
  };
  const seq = (posicao: Posicao, n: number, rotulo: string = posicao) =>
    Array.from({ length: n }, (_, indice) => ({ posicao, indice, rotulo }));

  add(seq("ATA", vagas.ATA), 12);
  add(seq("MEI", vagas.MEI), 37);
  // Defesa numa linha só: lateral esquerdo, zagueiros no meio, lateral direito
  add(
    vagas.LAT >= 2
      ? [{ posicao: "LAT", indice: 0, rotulo: "LE" }, ...seq("ZAG", vagas.ZAG), { posicao: "LAT", indice: 1, rotulo: "LD" }]
      : seq("ZAG", vagas.ZAG),
    62,
  );
  lista.push({ posicao: "GOL", indice: 0, rotulo: "GOL", x: 50, y: 85, w: 23 });
  if (vagas.TEC > 0) lista.push({ posicao: "TEC", indice: 0, rotulo: "TEC", x: 12.5, y: 85, w: 23 });
  return lista;
}

/** Coloca os jogadores nas vagas de cada posição, completando com vagas vazias. */
function distribuir(ids: number[], vagas: Record<Posicao, number>, porId: Map<number, Jogador>) {
  const lugares = {} as Record<Posicao, (number | null)[]>;
  for (const p of POSICOES) {
    const daPosicao = ids.filter((id) => porId.get(id)?.posicao === p).slice(0, vagas[p]);
    lugares[p] = Array.from({ length: vagas[p] }, (_, i) => daPosicao[i] ?? null);
  }
  return lugares;
}

const camisaDoClube = (clube?: Clube): TipoCamisa => ({
  modelo: "lisa",
  cor1: clube?.cor ?? "#6b7280",
  cor2: "#ffffff",
});

/** " · 18 jogos"; no técnico, só os jogos que ele comandou e a média deles, que é recurso PRO (nada se a estreia não foi confirmada). */
function textoJogos(j: Jogador) {
  const n = j.posicao === "TEC" ? j.tecnico?.jogos : (j.jogos ?? 0);
  if (n === undefined) return "";
  const media =
    j.tecnico && j.tecnico.media !== null
      ? ` · média ${pontos(j.tecnico.media)} em ${j.tecnico.rodadas} ${j.tecnico.rodadas === 1 ? "rodada" : "rodadas"}`
      : j.tecnico?.mediaBloqueada
        ? " · média 🔒 PRO"
        : "";
  return ` · ${n} ${n === 1 ? "jogo" : "jogos"}${media}`;
}

export function Escalador({ clubes, jogadores, partidas, patrimonio, nomeTime, camisa, pro, inicial, saidas = [], somenteLeitura }: Props) {
  const leitura = !!somenteLeitura;
  const porId = useMemo(() => new Map(jogadores.map((j) => [j.id, j])), [jogadores]);
  const clubePorId = useMemo(() => new Map(clubes.map((c) => [c.id, c])), [clubes]);
  // jogo de cada clube na rodada (mandante e visitante apontam para o mesmo jogo)
  const jogoDoClube = useMemo(() => {
    const m = new Map<number, Confronto>();
    for (const p of partidas) {
      if (p.mandante_id) m.set(p.mandante_id, p);
      if (p.visitante_id) m.set(p.visitante_id, p);
    }
    return m;
  }, [partidas]);

  const [formacao, setFormacao] = useState(
    inicial?.formacao && FORMACOES[inicial.formacao] ? inicial.formacao : "4-3-3",
  );
  // Cada posição guarda as vagas na ordem do campo (LAT: [LE, LD]); null é vaga vazia
  const [lugares, setLugares] = useState<Record<Posicao, (number | null)[]>>(() =>
    distribuir(
      // jogadores que saíram do mercado desde a última rodada ficam de fora
      (inicial?.jogadores ?? []).filter((id) => porId.has(id)),
      FORMACOES[inicial?.formacao && FORMACOES[inicial.formacao] ? inicial.formacao : "4-3-3"],
      porId,
    ),
  );
  const [capitao, setCapitao] = useState<number | null>(
    inicial && porId.has(inicial.capitao) ? inicial.capitao : null,
  );
  const [banco, setBanco] = useState<Banco>(() => {
    const b: Banco = {};
    for (const id of inicial?.reservas ?? []) {
      const j = porId.get(id);
      if (j && POS_BANCO.includes(j.posicao) && !b[j.posicao]) b[j.posicao] = id;
    }
    return b;
  });
  const [luxo, setLuxo] = useState<number | null>(
    inicial?.luxo && Object.values(banco).includes(inicial.luxo) ? inicial.luxo : null,
  );
  // Vaga aberta no mercado; `trocar` é o jogador que vai sair quando outro for escalado
  const [mercado, setMercado] = useState<Opcoes & { posicao: Posicao } | null>(null);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [busca, setBusca] = useState("");
  const [clubeFiltro, setClubeFiltro] = useState<number | "">("");
  const [marcouSoProvaveis, setSoProvaveis] = useState(false);
  // ordem da lista do mercado: a padrão (quem mais joga primeiro) ou por preço
  const [ordem, setOrdem] = useState<"padrao" | "menor" | "maior">("padrao");
  // sem nenhuma situação calculada ainda, o filtro esvaziaria a lista: some da tela e não filtra
  const temSituacao = useMemo(() => !leitura && jogadores.some((j) => j.status), [jogadores, leitura]);
  const soProvaveis = temSituacao && marcouSoProvaveis;
  // aviso mostrado em popup (resultado do salvar, validações e remoção do time)
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string; titulo?: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);
  // atleta do mercado cujo confronto na rodada está aberto no popup
  const [confrontoDe, setConfrontoDe] = useState<number | null>(null);

  const vagas = FORMACOES[formacao];
  const escalados = POSICOES.flatMap((p) => lugares[p].filter((x): x is number => x !== null));
  const doTime = escalados.map((id) => porId.get(id)!).filter(Boolean);
  const custo = doTime.reduce((s, j) => s + j.preco, 0);
  const saldo = patrimonio - custo;
  const estourou = saldo < -0.001;
  const totalVagas = POSICOES.reduce((s, p) => s + vagas[p], 0);

  const porPosicao = (p: Posicao) => doTime.filter((j) => j.posicao === p);
  const completo = POSICOES.every((p) => porPosicao(p).length === vagas[p]);
  const vagasCampo = useMemo(() => montarVagas(vagas), [vagas]);

  // Foto dos atletas acompanha a largura do gramado, para caber 5 por linha no celular
  const refCampo = useRef<HTMLDivElement>(null);
  const [larguraCampo, setLarguraCampo] = useState(360);
  useEffect(() => {
    const el = refCampo.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setLarguraCampo(e.contentRect.width));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const tamanhoFoto = Math.round(Math.min(48, Math.max(32, larguraCampo * 0.125)));

  function trocarFormacao(f: string) {
    setFormacao(f);
    // remove quem sobrou nas posições que perderam vagas
    const nova = FORMACOES[f];
    const novos = distribuir(escalados, nova, porId);
    setLugares(novos);
    const manter = POSICOES.flatMap((p) => novos[p]);
    if (capitao && !manter.includes(capitao)) setCapitao(null);
    if (nova.LAT === 0 && banco.LAT) removerReserva(banco.LAT);
  }

  function abrirMercado(posicao: Posicao, opcoes: Opcoes = {}) {
    setSelecionado(null);
    setBusca("");
    setMercado({ posicao, ...opcoes });
  }

  function escalar(j: Jogador) {
    const sai = mercado?.trocar;
    // titular só entra se couber na sobra (somando o preço de quem sai, na troca)
    if (!mercado?.reserva && j.preco > saldoMercado + 0.001) return;
    if (mercado?.reserva) {
      setBanco((b) => ({ ...b, [j.posicao]: j.id }));
      if (sai && luxo === sai) setLuxo(j.id);
      setMercado(null);
    } else if (sai) {
      // troca mantendo o lugar (LE continua LE, LD continua LD)
      setLugares((l) => ({ ...l, [j.posicao]: l[j.posicao].map((x) => (x === sai ? j.id : x)) }));
      if (capitao === sai) setCapitao(j.id);
      setMercado(null);
    } else {
      // entra na vaga tocada (ou na primeira livre da posição)
      const atual = lugares[j.posicao];
      const alvo = mercado?.indice !== undefined && atual[mercado.indice] === null ? mercado.indice : atual.indexOf(null);
      if (alvo < 0) return;
      setLugares((l) => ({ ...l, [j.posicao]: l[j.posicao].map((x, i) => (i === alvo ? j.id : x)) }));
      setMercado(null);
    }
    setMensagem(null);
  }

  function remover(id: number) {
    setLugares((l) => {
      const novo = { ...l };
      for (const p of POSICOES) novo[p] = l[p].map((x) => (x === id ? null : x));
      return novo;
    });
    if (capitao === id) setCapitao(null);
    setSelecionado(null);
    setMensagem(null);
  }

  function removerReserva(id: number) {
    setBanco((b) => Object.fromEntries(Object.entries(b).filter(([, x]) => x !== id)));
    if (luxo === id) setLuxo(null);
    setSelecionado(null);
    setMensagem(null);
  }

  // Reserva custa no máximo o mesmo que o titular mais caro da posição
  const limiteReserva = (p: Posicao) => {
    const precos = porPosicao(p).map((j) => j.preco);
    return precos.length ? Math.max(...precos) : Infinity;
  };
  const posBanco = POS_BANCO.filter((p) => vagas[p] > 0);
  const reservas = posBanco.map((p) => banco[p]).filter((x): x is number => !!x);

  // Tira todo mundo: titulares, técnico, reservas, capitão e reserva de luxo
  function limparTime() {
    setLugares(distribuir([], vagas, porId));
    setBanco({});
    setCapitao(null);
    setLuxo(null);
    setSelecionado(null);
    setConfirmarLimpar(false);
    setMensagem({ ok: true, titulo: "Time removido", texto: "Escale de novo e salve para valer nesta rodada." });
  }

  function salvar() {
    if (!completo) return setMensagem({ ok: false, texto: "Complete todas as posições." });
    if (!capitao) return setMensagem({ ok: false, texto: "Escolha o capitão: toque num jogador e em “Capitão”." });
    if (estourou) return setMensagem({ ok: false, texto: `Seu time passou ${moeda(-saldo)} do orçamento. Troque ou remova jogadores.` });
    const reservaCara = posBanco.find((p) => {
      const r = banco[p] ? porId.get(banco[p]) : undefined;
      return r && r.preco > limiteReserva(p);
    });
    if (reservaCara) {
      return setMensagem({
        ok: false,
        texto: `O reserva (${NOME_POSICAO[reservaCara]}) custa mais que o titular mais caro da posição.`,
      });
    }
    iniciar(async () => {
      const r = await salvarEscalacao(formacao, escalados, capitao, reservas, luxo && reservas.includes(luxo) ? luxo : null);
      setMensagem(r.ok ? { ok: true, titulo: "Time salvo!", texto: "Boa sorte na rodada." } : { ok: false, texto: r.mensagem });
    });
  }

  const listaMercado = mercado
    ? jogadores.filter(
        (j) =>
          j.posicao === mercado.posicao &&
          !escalados.includes(j.id) &&
          !Object.values(banco).includes(j.id) &&
          (clubeFiltro === "" || j.clube_id === clubeFiltro) &&
          (!soProvaveis || j.status === "provavel" || j.posicao === "TEC") &&
          j.nome.toLowerCase().includes(busca.toLowerCase()),
      )
    : [];
  if (ordem !== "padrao") listaMercado.sort((a, b) => (ordem === "menor" ? a.preco - b.preco : b.preco - a.preco));
  // técnico: ter menos jogos só diz que chegou depois; a relevância dele é o preço
  else if (mercado?.posicao === "TEC") listaMercado.sort((a, b) => b.preco - a.preco);
  // na troca, o dinheiro de quem sai volta para o saldo
  const limiteMercado = mercado?.reserva ? limiteReserva(mercado.posicao) : Infinity;
  const saldoMercado = saldo + (mercado?.trocar ? (porId.get(mercado.trocar)?.preco ?? 0) : 0);

  const jogadorSel = selecionado ? porId.get(selecionado) : undefined;

  const ehReserva = (id: number) => Object.values(banco).includes(id);
  const selReserva = jogadorSel ? ehReserva(jogadorSel.id) : false;

  /** Selo da situação para a próxima rodada (provável, dúvida, fora, suspenso). */
  const selo = (j: Jogador) => {
    if (!j.status) return null;
    const s = SITUACAO[j.status];
    return (
      <span
        className="inline-flex items-center gap-1 rounded px-1.5 text-[10px] font-bold leading-4 text-black"
        style={{ background: s.cor }}
        title={j.status_motivo ?? s.rotulo}
      >
        {s.rotulo}
      </span>
    );
  };

  /** Botão de uma vaga: vazia (+) ou com o jogador escalado. */
  const atletaConfronto = confrontoDe !== null ? porId.get(confrontoDe) : undefined;
  const jogoConfronto = atletaConfronto ? jogoDoClube.get(atletaConfronto.clube_id) : undefined;
  // escudo grande do confronto; o clube do atleta ganha um anel de destaque. Sem escudo, a sigla.
  const escudo = (clubeId: number | null, doAtleta: number) => {
    const c = clubeId !== null ? clubePorId.get(clubeId) : undefined;
    const destaque = clubeId === doAtleta ? "ring-2 ring-destaque" : "";
    // nome do time logo abaixo do escudo
    return (
      <div className="flex w-24 flex-col items-center gap-2">
        <div className={`flex h-20 w-20 items-center justify-center rounded-full bg-white/5 p-0.5 ${destaque}`} title={c?.nome}>
          {c?.escudo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.escudo_url} alt="" className="h-full w-full object-contain" />
          ) : (
            <span className="text-lg font-bold">{c?.sigla ?? "?"}</span>
          )}
        </div>
        <span className="line-clamp-2 text-center text-xs font-semibold leading-tight">{c?.nome ?? "A definir"}</span>
      </div>
    );
  };

  const avatar = (j: Jogador, tamanho: number) => {
    const clube = clubePorId.get(j.clube_id);
    return (
      <Avatar
        key={j.id}
        foto={j.foto_url ?? fotoEspn(j.espn_id)}
        escudo={clube?.escudo_url}
        camisa={camisaDoClube(clube)}
        tamanho={tamanho}
      />
    );
  };

  // pontos do atleta na rodada (capitão já com o 1,5x); null se não entrou em campo
  const pontosDoAtleta = (id: number) => {
    const p = somenteLeitura?.pontosPor[id];
    if (p === undefined) return null;
    return Math.round(p * (id === capitao ? MULT_CAPITAO : 1) * 100) / 100;
  };

  function vaga(
    id: number | null | undefined,
    rotulo: string,
    nomeVaga: string,
    aoAdicionar: () => void,
    emBanco = false,
    tamanho = 44,
  ) {
    const j = id != null ? porId.get(id) : undefined;
    if (!j && leitura) {
      return (
        <span className="flex flex-col items-center gap-1 opacity-60" aria-label={`${nomeVaga} vazio`}>
          <span
            style={{ width: tamanho, height: tamanho }}
            className="rounded-full border-2 border-dashed border-white/70 bg-black/25"
          />
          <span className="rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">{rotulo}</span>
        </span>
      );
    }
    if (!j) {
      return (
        <button onClick={aoAdicionar} className="group flex flex-col items-center gap-1" aria-label={`Escolher ${nomeVaga}`}>
          <span
            style={{ width: tamanho, height: tamanho }}
            className="flex items-center justify-center rounded-full border-2 border-dashed border-white/70 bg-black/25 text-2xl leading-none text-white shadow-md transition group-active:scale-95">
            +
          </span>
          <span className="rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
            {rotulo}
          </span>
        </button>
      );
    }
    return (
      <button
        onClick={() => setSelecionado(j.id)}
        className={`flex w-full flex-col items-center gap-0.5 active:scale-95 ${
          leitura && !somenteLeitura.contam.includes(j.id) ? "opacity-50" : ""
        }`}
        aria-label={`${j.nome}, ${nomeVaga}`}
      >
        <span className="relative">
          {avatar(j, tamanho)}
          {capitao === j.id && (
            <span className="absolute -right-1.5 -top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-destaque text-[10px] font-black text-black">
              C
            </span>
          )}
          {temSituacao && j.posicao !== "TEC" && (
            // como no Cartola: verde com ✓ é provável; cinza é quem deixou de ser provável (ou sem notícia)
            <span
              className="absolute -bottom-0.5 -left-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white text-[9px] font-black leading-none text-black"
              style={{ background: j.status ? SITUACAO[j.status].cor : "#9ca3af" }}
              title={
                j.status
                  ? `${SITUACAO[j.status].rotulo}${j.status_motivo ? `: ${j.status_motivo}` : ""}`
                  : "Não está entre os prováveis"
              }
              aria-label={j.status ? SITUACAO[j.status].rotulo : "Não provável"}
            >
              {j.status === "provavel" ? "✓" : j.status ? "!" : ""}
            </span>
          )}
          {luxo === j.id && (
            <span
              className="absolute -right-1.5 -top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-sky-400 text-[10px] text-black"
              title="Reserva de luxo"
            >
              ★
            </span>
          )}
        </span>
        <span className="mt-0.5 block w-full max-w-[80px] truncate text-center text-[10px] font-bold min-[380px]:text-[11px] leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,.9)]">
          {j.nome}
        </span>
        <span className="block whitespace-nowrap text-center text-[10px] leading-tight text-white/85 [text-shadow:0_1px_2px_rgba(0,0,0,.9)]">
          {leitura ? (
            <b className={pontosDoAtleta(j.id)! < 0 ? "text-red-300" : "text-destaque"}>
              {pontosDoAtleta(j.id) === null ? "–" : pontos(pontosDoAtleta(j.id)!)}
            </b>
          ) : (
            moeda(j.preco)
          )}
        </span>
        {emBanco && (
          <span
            className="mt-0.5 rounded px-1.5 text-[9px] font-black leading-4 text-black"
            style={{ background: COR_POSICAO[j.posicao] }}
          >
            {rotulo}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="space-y-4">
      {!leitura && saidas.length > 0 && (
        <div className="cartao border border-yellow-500/60 p-3 text-sm">
          <b>Saíram do seu time:</b> {saidas.join(", ")}.{" "}
          <span className="opacity-80">
            {saidas.length === 1 ? "Ele deixou o clube" : "Eles deixaram o clube"} (transferência) e não pontua mais. Escolha
            {saidas.length === 1 ? " um substituto" : " substitutos"} e salve o time.
          </span>
        </div>
      )}
      {/* Cabeçalho do time */}
      <div className="cartao space-y-3 p-3">
        <div className="flex items-center gap-3">
          <Camisa camisa={camisa} tamanho={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold">{nomeTime || "Meu time"}</div>
            <div className="text-xs opacity-70">
              {escalados.length}/{totalVagas} escalados
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-borda rounded-xl bg-black/25 text-center">
          <div className="px-1 py-2">
            <div className="text-[10px] uppercase tracking-wide opacity-60">Patrimônio</div>
            <div className="whitespace-nowrap text-sm font-semibold">{moeda(patrimonio)}</div>
          </div>
          <div className="px-1 py-2">
            <div className="text-[10px] uppercase tracking-wide opacity-60">Preço do time</div>
            <div className="whitespace-nowrap text-sm font-semibold">{moeda(custo)}</div>
          </div>
          {leitura ? (
            <div className="px-1 py-2">
              <div className="text-[10px] uppercase tracking-wide opacity-60">Pontos</div>
              <div className="whitespace-nowrap text-sm font-bold text-destaque">{pontos(somenteLeitura.pontos)}</div>
            </div>
          ) : (
            <div className="px-1 py-2">
              <div className="text-[10px] uppercase tracking-wide opacity-60">Sobra</div>
              <div className={`whitespace-nowrap text-sm font-bold ${estourou ? "text-red-400" : "text-verde"}`}>
                {moeda(saldo)}
              </div>
            </div>
          )}
        </div>
        {!leitura && estourou && (
          <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs font-medium text-red-300" role="alert">
            Seu time está {moeda(-saldo)} acima do orçamento (os preços mudaram desde a última rodada). Troque ou
            remova jogadores até a sobra ficar positiva para conseguir salvar.
          </p>
        )}
      </div>

      {/* Formações (só a escolhida, quando é só para ver) */}
      {leitura ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          <span className="opacity-70">Formação</span>
          <span className="rounded-full border border-destaque bg-destaque px-3 py-1 font-semibold tabular-nums text-black">
            {formacao}
          </span>
          <span className="opacity-70">· 🔒 só visualização</span>
        </div>
      ) : (
      <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Formação">
        {Object.keys(FORMACOES).map((f) => (
          <button
            key={f}
            role="radio"
            aria-checked={f === formacao}
            onClick={() => trocarFormacao(f)}
            className={`rounded-full border px-0 py-1.5 text-[13px] font-semibold tabular-nums transition sm:text-sm ${
              f === formacao ? "border-destaque bg-destaque text-black" : "border-borda bg-card"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      )}

      {/* Gramado (o técnico fica no canto, ao lado do goleiro) */}
      <div className="mx-auto w-full max-w-[460px]">
        <div
          ref={refCampo}
          className="relative aspect-[100/150] w-full overflow-hidden rounded-xl border-2 border-white/20 shadow-lg"
          style={{
            background:
              "repeating-linear-gradient(180deg, #2f8f46 0 10%, #2a8340 10% 20%)",
          }}
        >
          {/* Linhas do campo */}
          <svg
            viewBox="0 0 100 150"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            stroke="rgba(255,255,255,.55)"
            strokeWidth="0.6"
            aria-hidden
          >
            <rect x="3" y="3" width="94" height="144" />
            <line x1="3" y1="75" x2="97" y2="75" />
            <circle cx="50" cy="75" r="11" />
            <circle cx="50" cy="75" r="0.9" fill="rgba(255,255,255,.55)" />
            {/* área de cima */}
            <rect x="22" y="3" width="56" height="21" />
            <rect x="37" y="3" width="26" height="8" />
            <path d="M41 24 A10 10 0 0 0 59 24" />
            {/* área de baixo */}
            <rect x="22" y="126" width="56" height="21" />
            <rect x="37" y="139" width="26" height="8" />
            <path d="M41 126 A10 10 0 0 1 59 126" />
            {/* escanteios */}
            <path d="M3 6 A3 3 0 0 0 6 3 M94 3 A3 3 0 0 0 97 6 M3 144 A3 3 0 0 1 6 147 M94 147 A3 3 0 0 1 97 144" />
          </svg>

          {vagasCampo.map((v) => (
            <div
              key={`${v.posicao}-${v.indice}`}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 justify-center px-0.5"
              style={{ left: `${v.x}%`, top: `${v.y}%`, width: `${v.w}%` }}
            >
              {vaga(
                lugares[v.posicao][v.indice],
                v.rotulo,
                NOME_POSICAO[v.posicao],
                () => abrirMercado(v.posicao, { indice: v.indice }),
                v.posicao === "TEC",
                tamanhoFoto,
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Banco de reservas */}
      <div className="rounded-xl border border-borda bg-card p-3">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-sm font-bold">Reservas</span>
          <span className="text-[11px] opacity-60">{leitura ? "apagado: ficou no banco" : "não custam cartoletas"}</span>
        </div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${posBanco.length}, minmax(0, 1fr))` }}>
          {posBanco.map((p) => (
            <div key={p} className="flex justify-center">
              {vaga(banco[p], p, `reserva ${NOME_POSICAO[p]}`, () => abrirMercado(p, { reserva: true }), true)}
            </div>
          ))}
        </div>
      </div>

      {!leitura && (
      <>
      <p className="text-center text-xs leading-relaxed opacity-70">
        Toque num jogador para escolher o capitão (<span className="font-bold text-destaque">C</span>), que vale 1,5
        vez a pontuação. No banco, escolha o reserva de luxo (<span className="text-sky-300">★</span>): se todos os titulares da
        posição jogarem, ele entra no lugar do que pontuou menos, caso faça mais pontos. Cada reserva custa no máximo o
        mesmo que o titular mais caro da posição.
      </p>

      <div className="flex gap-2">
        {(escalados.length > 0 || reservas.length > 0) && (
          <button className="botao-sec shrink-0 text-red-300" onClick={() => setConfirmarLimpar(true)}>
            Limpar time
          </button>
        )}
        <button className="botao flex-1" onClick={salvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar time"}
        </button>
      </div>
      </>
      )}
      {/* Aviso em popup: time salvo ou o que impede de salvar */}
      {mensagem && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setMensagem(null)}
        >
          <div
            role={mensagem.ok ? "dialog" : "alertdialog"}
            aria-modal="true"
            aria-labelledby="titulo-aviso"
            aria-describedby="texto-aviso"
            className="w-full max-w-sm rounded-2xl border border-borda bg-background p-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`text-4xl ${mensagem.ok ? "text-verde" : "text-red-400"}`} aria-hidden>
              {mensagem.ok ? "✓" : "!"}
            </div>
            <h2 id="titulo-aviso" className={`mt-2 text-lg font-bold ${mensagem.ok ? "text-verde" : "text-red-400"}`}>
              {mensagem.titulo ?? (mensagem.ok ? "Pronto!" : "Não deu para salvar")}
            </h2>
            <p id="texto-aviso" className="mt-2 text-sm opacity-80">
              {mensagem.texto}
            </p>
            <button className="botao mt-5 w-full" onClick={() => setMensagem(null)} autoFocus>
              OK
            </button>
          </div>
        </div>
      )}

      {/* Confirmação para remover o time inteiro */}
      {confirmarLimpar && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setConfirmarLimpar(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="titulo-limpar"
            className="w-full max-w-sm rounded-2xl border border-borda bg-background p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="titulo-limpar" className="text-lg font-bold">
              Remover o time inteiro?
            </h2>
            <p className="mt-2 text-sm opacity-80">
              Saem os {escalados.length} titulares (com o técnico) e os {reservas.length} reservas, além do capitão e do
              reserva de luxo. O time só muda de verdade quando você salvar a nova escalação.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button className="botao-sec" onClick={() => setConfirmarLimpar(false)} autoFocus>
                Cancelar
              </button>
              <button className="botao bg-red-500! text-white!" onClick={limparTime}>
                Remover tudo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ações do jogador escolhido */}
      {jogadorSel && (
        <div className="fixed inset-0 z-30 flex flex-col bg-black/60" onClick={() => setSelecionado(null)}>
          <div
            className="mx-auto mt-auto w-full max-w-xl rounded-t-3xl border-t border-borda bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center gap-3">
              {avatar(jogadorSel, 52)}
              <div className="min-w-0 flex-1">
                <div className="truncate text-lg font-bold">{jogadorSel.nome}</div>
                <div className="text-sm opacity-70">
                  {selReserva ? "Reserva · " : ""}
                  {NOME_POSICAO[jogadorSel.posicao]} · {clubePorId.get(jogadorSel.clube_id)?.nome} ·{" "}
                  {moeda(jogadorSel.preco)}
                </div>
                {leitura ? (
                  <div className="mt-1 text-xs">
                    {pontosDoAtleta(jogadorSel.id) === null ? (
                      <span className="opacity-70">Ainda não entrou em campo nesta rodada</span>
                    ) : (
                      <>
                        Pontos na rodada: <b>{pontos(pontosDoAtleta(jogadorSel.id)!)}</b>
                        {capitao === jogadorSel.id && <span className="opacity-70"> (capitão ×1,5)</span>}
                      </>
                    )}
                  </div>
                ) : (
                <div className="mt-1 text-xs">
                  {pro ? (
                    <>
                      Para valorizar precisa de mais de <b>{pontos(minimoParaValorizar(jogadorSel.preco))}</b> pontos
                    </>
                  ) : (
                    <span className="opacity-60">🔒 Mínimo para valorizar: recurso PRO</span>
                  )}
                </div>
                )}
                {!jogadorSel.status && temSituacao && jogadorSel.posicao !== "TEC" && (
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    <span className="rounded bg-gray-400 px-1.5 text-[10px] font-bold leading-4 text-black">Não provável</span>
                    <span className="opacity-70">Não está entre os prováveis da rodada</span>
                  </div>
                )}
                {jogadorSel.status && (
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    {selo(jogadorSel)}
                    {jogadorSel.status_motivo && <span className="opacity-70">{jogadorSel.status_motivo}</span>}
                  </div>
                )}
              </div>
              <button onClick={() => setSelecionado(null)} className="text-2xl" aria-label="Fechar">
                ×
              </button>
            </div>
            {!leitura && (
            <div className="grid grid-cols-3 gap-2">
              {selReserva ? (
                <button
                  className={luxo === jogadorSel.id ? "botao" : "botao-sec"}
                  onClick={() => {
                    setLuxo(luxo === jogadorSel.id ? null : jogadorSel.id);
                    setSelecionado(null);
                    setMensagem(null);
                  }}
                >
                  {luxo === jogadorSel.id ? "Luxo ✓" : "De luxo"}
                </button>
              ) : jogadorSel.posicao !== "TEC" ? (
                <button
                  className={capitao === jogadorSel.id ? "botao" : "botao-sec"}
                  onClick={() => {
                    setCapitao(jogadorSel.id);
                    setSelecionado(null);
                    setMensagem(null);
                  }}
                >
                  {capitao === jogadorSel.id ? "Capitão ✓" : "Capitão"}
                </button>
              ) : (
                <span />
              )}
              <button className="botao-sec" onClick={() => abrirMercado(jogadorSel.posicao, { trocar: jogadorSel.id, reserva: selReserva })}>
                Trocar
              </button>
              <button className="botao-sec text-red-300" onClick={() => (selReserva ? removerReserva(jogadorSel.id) : remover(jogadorSel.id))}>
                Remover
              </button>
            </div>
            )}
          </div>
        </div>
      )}

      {/* Confronto do atleta na rodada: mandante à esquerda, visitante à direita, horário embaixo */}
      {atletaConfronto && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setConfrontoDe(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Jogo de ${atletaConfronto.nome} na rodada`}
            className="relative w-full max-w-xs rounded-2xl border border-borda bg-background p-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setConfrontoDe(null)}
              className="absolute right-3 top-2 text-2xl"
              aria-label="Fechar"
              autoFocus
            >
              ×
            </button>
            <div className="truncate px-6 text-sm font-semibold opacity-80">{atletaConfronto.nome}</div>
            {jogoConfronto ? (
              <>
                <div className="mt-4 flex items-start justify-center gap-4">
                  {escudo(jogoConfronto.mandante_id, atletaConfronto.clube_id)}
                  <span className="mt-6 text-2xl font-bold opacity-60">×</span>
                  {escudo(jogoConfronto.visitante_id, atletaConfronto.clube_id)}
                </div>
                <div className="mt-4 text-sm font-semibold capitalize">
                  {jogoConfronto.data_hora ? dataHora(jogoConfronto.data_hora) : "Horário a definir"}
                </div>
                {jogoConfronto.status === "POSTPONED" && <div className="mt-1 text-xs text-red-300">Jogo adiado</div>}
              </>
            ) : (
              <p className="mt-4 text-sm opacity-70">O clube dele não tem jogo cadastrado nesta rodada.</p>
            )}
          </div>
        </div>
      )}

      {/* Mercado (folha que sobe de baixo) */}
      {mercado && (
        <div className="fixed inset-0 z-30 flex flex-col bg-black/60" onClick={() => setMercado(null)}>
          <div
            className="mx-auto mt-auto max-h-[85vh] w-full max-w-xl overflow-hidden rounded-t-3xl border-t border-borda bg-background"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2 border-b border-borda p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">
                  {mercado.trocar ? "Trocar" : "Mercado"} · {mercado.reserva ? "Reserva " : ""}
                  {NOME_POSICAO[mercado.posicao]}
                </h2>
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                {temSituacao ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={soProvaveis} onChange={(e) => setSoProvaveis(e.target.checked)} />
                    Só prováveis
                  </label>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1 text-xs" role="radiogroup" aria-label="Ordenar">
                  <span className="mr-1 opacity-60">Ordenar:</span>
                  {(
                    [
                      ["padrao", "Relevância"],
                      ["menor", "Preço ↑"],
                      ["maior", "Preço ↓"],
                    ] as const
                  ).map(([v, rotulo]) => (
                    <button
                      key={v}
                      role="radio"
                      aria-checked={ordem === v}
                      onClick={() => setOrdem(v)}
                      className={`rounded-full border px-2.5 py-1 font-semibold ${
                        ordem === v ? "border-destaque bg-destaque text-black" : "border-borda"
                      }`}
                      title={v === "menor" ? "Mais barato primeiro" : v === "maior" ? "Mais caro primeiro" : "Quem mais joga primeiro"}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs opacity-70">
                {mercado.reserva
                  ? limiteMercado === Infinity
                    ? "Escale os titulares da posição primeiro: o reserva custa no máximo o mesmo que o titular mais caro."
                    : `Reserva não gasta cartoletas, mas custa no máximo ${moeda(limiteMercado)} (titular mais caro da posição).`
                  : `Você tem ${moeda(Math.max(saldoMercado, 0))} para gastar. Quem custa mais que isso fica bloqueado.`}
              </p>
            </div>
            <ul className="max-h-[60vh] divide-y divide-borda overflow-y-auto pb-[env(safe-area-inset-bottom)]">
              {listaMercado.map((j) => {
                const clube = clubePorId.get(j.clube_id);
                const caro = mercado.reserva ? j.preco > limiteMercado : j.preco > saldoMercado + 0.001;
                return (
                  <li key={j.id} className="flex items-center gap-3 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setConfrontoDe(j.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      title="Ver o jogo dele na rodada"
                    >
                      {avatar(j, 40)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{j.nome}</span>
                          {selo(j)}
                        </div>
                        <div className={`text-xs opacity-70 ${j.posicao === "TEC" ? "" : "truncate"}`}>
                          {clube?.sigla} · {clube?.nome}
                          {textoJogos(j)}
                        </div>
                      </div>
                    </button>
                    <div className="text-right">
                      <div className={`whitespace-nowrap text-sm font-semibold ${caro ? "text-red-400" : ""}`}>
                        {moeda(j.preco)}
                      </div>
                      {!!j.variacao && (
                        <div
                          className={`whitespace-nowrap text-[11px] font-semibold ${
                            j.variacao > 0 ? "text-verde" : "text-red-400"
                          }`}
                          title="Variação na rodada anterior"
                        >
                          {j.variacao > 0 ? "▲ +" : "▼ −"}
                          {pontos(Math.abs(j.variacao))}
                        </div>
                      )}
                      {pro ? (
                          <div className="whitespace-nowrap text-[11px] opacity-70" title="Pontos para valorizar">
                            mín. {pontos(minimoParaValorizar(j.preco))}
                          </div>
                        ) : (
                          <div className="whitespace-nowrap text-[10px] opacity-50" title="Mínimo para valorizar: recurso PRO">
                            mín. 🔒 PRO
                          </div>
                        )}
                    </div>
                    <button
                      onClick={() => escalar(j)}
                      className="botao px-3 py-2 text-sm"
                      disabled={caro}
                      title={caro ? (mercado.reserva ? "Acima do limite do reserva" : "Sem cartoletas para ele") : undefined}
                    >
                      {caro && !mercado.reserva ? "Sem saldo" : mercado.trocar ? "Trocar" : "Escalar"}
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
