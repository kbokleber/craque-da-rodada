export type Posicao = "GOL" | "LAT" | "ZAG" | "MEI" | "ATA" | "TEC";

export const POSICOES: Posicao[] = ["GOL", "LAT", "ZAG", "MEI", "ATA", "TEC"];

// Multiplicador do capitão (precisa bater com pontuar_rodada_sistema() no banco).
export const MULT_CAPITAO = 1.5;

/**
 * Pontos que o atleta precisa fazer para valorizar (precisa bater com minimo_valorizar() no banco).
 * Segue a fórmula do preço inicial (preço = 2 + 2,2 × pontos por jogo): quem é caro precisa render mais.
 */
export function minimoParaValorizar(preco: number) {
  return Math.max(Math.round(((preco - 2) / 2.2) * 10) / 10, 0);
}

/** Quanto o preço muda com esses pontos (mesma conta de pontuar_rodada_sistema(); preço mínimo F$ 1). */
export function variacaoPrevista(preco: number, pts: number) {
  return Math.round((Math.max(preco + (pts - minimoParaValorizar(preco)) * 0.25, 1) - preco) * 100) / 100;
}

export const NOME_POSICAO: Record<Posicao, string> = {
  GOL: "Goleiro",
  LAT: "Lateral",
  ZAG: "Zagueiro",
  MEI: "Meia",
  ATA: "Atacante",
  TEC: "Técnico",
};

// Precisa bater com a função vagas_formacao() no banco.
export const FORMACOES: Record<string, Record<Posicao, number>> = {
  "3-4-3": { GOL: 1, ZAG: 3, LAT: 0, MEI: 4, ATA: 3, TEC: 1 },
  "3-5-2": { GOL: 1, ZAG: 3, LAT: 0, MEI: 5, ATA: 2, TEC: 1 },
  "4-3-3": { GOL: 1, ZAG: 2, LAT: 2, MEI: 3, ATA: 3, TEC: 1 },
  "4-4-2": { GOL: 1, ZAG: 2, LAT: 2, MEI: 4, ATA: 2, TEC: 1 },
  "4-5-1": { GOL: 1, ZAG: 2, LAT: 2, MEI: 5, ATA: 1, TEC: 1 },
  "5-3-2": { GOL: 1, ZAG: 3, LAT: 2, MEI: 3, ATA: 2, TEC: 1 },
  "5-4-1": { GOL: 1, ZAG: 3, LAT: 2, MEI: 4, ATA: 1, TEC: 1 },
};

export type Clube = { id: number; nome: string; sigla: string; cor: string; escudo_url?: string | null };

export type Jogador = {
  id: number;
  nome: string;
  posicao: Posicao;
  preco: number;
  clube_id: number;
  ativo: boolean;
  espn_id?: number | null;
  /** foto do atleta (Fantasy da Premier League, API-Football ou ESPN); sem foto, mostra o escudo */
  foto_url?: string | null;
  /** jogos disputados na temporada */
  jogos?: number;
  /** técnico: jogos no comando e média nas rodadas pontuadas dele (sem isso, a data de estreia não foi confirmada) */
  tecnico?: {
    jogos: number;
    rodadas: number;
    media: number | null;
    /** existe média, mas a pessoa não é PRO: a tela mostra só o cadeado */
    mediaBloqueada?: boolean;
  };
  /** admin liberou no mercado mesmo sem jogos na temporada */
  forcar_mercado?: boolean;
  /** situação para a próxima rodada (ver src/lib/provaveis.ts) */
  status?: "provavel" | "duvida" | "fora" | "suspenso" | null;
  /** quanto o preço mudou na rodada anterior (positivo subiu, negativo caiu) */
  variacao?: number;
  status_motivo?: string | null;
};

export const SITUACAO: Record<NonNullable<Jogador["status"]>, { rotulo: string; cor: string }> = {
  provavel: { rotulo: "Provável", cor: "#22c55e" },
  duvida: { rotulo: "Dúvida", cor: "#eab308" },
  fora: { rotulo: "Fora", cor: "#ef4444" },
  suspenso: { rotulo: "Suspenso", cor: "#ef4444" },
};

export type Rodada = {
  numero: number;
  status: "planejada" | "aberta" | "fechada" | "pontuada";
  fecha_em: string | null;
};

export type Perfil = {
  id: string;
  email: string;
  nome: string;
  nome_time: string;
  camisa: Camisa;
  clube_coracao: string;
  patrimonio: number;
  is_admin: boolean;
  inscricao_paga: boolean;
  /** tem o plano PRO (liberado e não vencido; ser admin não dá PRO) */
  pro?: boolean;
  /** PRO vale até esta data (mensal) */
  pro_ate?: string | null;
};

export function moeda(v: number | string | null | undefined) {
  return `F$ ${Number(v ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function pontos(v: number | string | null | undefined) {
  return Number(v ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function dataHora(iso: string | null) {
  if (!iso) return "sem prazo definido";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type ModeloCamisa = "lisa" | "listrada" | "faixa" | "diagonal" | "metade";
export type Camisa = { modelo: ModeloCamisa; cor1: string; cor2: string };
export const MODELOS_CAMISA: { id: ModeloCamisa; nome: string }[] = [
  { id: "lisa", nome: "Lisa" },
  { id: "listrada", nome: "Listrada" },
  { id: "faixa", nome: "Faixa" },
  { id: "diagonal", nome: "Diagonal" },
  { id: "metade", nome: "Metade" },
];
export const CAMISA_PADRAO: Camisa = { modelo: "lisa", cor1: "#16a34a", cor2: "#ffffff" };

/** Patrocinador que vai no peito da camisa (cadastrado pelo admin). liga_id vazio = vale para todas as ligas. */
export type Patrocinador = {
  id: number;
  nome: string;
  logo_url: string;
  link: string;
  liga_id: number | null;
  padrao: boolean;
  ativo: boolean;
  valido_ate: string | null;
  /** patrocínio de campeonato: aparece só nas ligas dele, em todas as rodadas da temporada */
  campeonato_id: number | null;
  temporada: number | null;
};

export type FormatoEscudo = "classico" | "moderno" | "redondo" | "europeu";
export type PadraoEscudo = "liso" | "listras" | "faixa" | "diagonal" | "metade";
export type SimboloEscudo = "estrela" | "bola" | "coroa" | "raio" | "trofeu" | "sigla";
/** Escudo do time, montado pelo usuário (como no Cartola). cor3 é a cor do símbolo. */
export type Escudo = {
  formato: FormatoEscudo;
  padrao: PadraoEscudo;
  simbolo: SimboloEscudo;
  cor1: string;
  cor2: string;
  cor3: string;
  /** até 3 letras, usada quando o símbolo é "sigla" */
  sigla?: string;
};
export const FORMATOS_ESCUDO: { id: FormatoEscudo; nome: string }[] = [
  { id: "classico", nome: "Clássico" },
  { id: "moderno", nome: "Moderno" },
  { id: "europeu", nome: "Europeu" },
  { id: "redondo", nome: "Redondo" },
];
export const PADROES_ESCUDO: { id: PadraoEscudo; nome: string }[] = [
  { id: "liso", nome: "Liso" },
  { id: "listras", nome: "Listras" },
  { id: "faixa", nome: "Faixa" },
  { id: "diagonal", nome: "Diagonal" },
  { id: "metade", nome: "Metade" },
];
export const SIMBOLOS_ESCUDO: { id: SimboloEscudo; nome: string }[] = [
  { id: "estrela", nome: "Estrela" },
  { id: "bola", nome: "Bola" },
  { id: "coroa", nome: "Coroa" },
  { id: "raio", nome: "Raio" },
  { id: "trofeu", nome: "Troféu" },
  { id: "sigla", nome: "Sigla" },
];
/** Escudo de quem ainda não montou o seu: segue as cores da camisa. */
export function escudoPadrao(camisa: Camisa, nomeTime = ""): Escudo {
  return {
    formato: "classico",
    padrao: "liso",
    simbolo: "estrela",
    cor1: camisa.cor1,
    cor2: camisa.cor2,
    cor3: camisa.cor2,
    sigla: siglaDoTime(nomeTime),
  };
}
/** Iniciais do nome do time (até 3 letras). */
export function siglaDoTime(nome: string) {
  const palavras = nome.trim().split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p));
  const sigla = (palavras.length > 1 ? palavras.map((p) => p[0]).join("") : (palavras[0] ?? "")).slice(0, 3);
  return sigla.toUpperCase();
}

export type MembroTime = { id: number; posicao: Posicao; reserva: boolean; luxo: boolean };

/**
 * Quem conta pontos para o time na rodada (mesma regra de aplicar_substituicoes() no banco):
 * titular que jogou; reserva no lugar de titular da posição que não jogou; reserva de luxo no lugar
 * do titular da posição que pontuou menos (sem ser o capitão), se fizer mais pontos.
 * `pontosDe` só tem quem entrou em campo.
 */
export function quemPontua(time: MembroTime[], capitao: number | null, pontosDe: Map<number, number>) {
  const jogou = (id: number) => pontosDe.has(id);
  const contam = new Set(time.filter((m) => !m.reserva && jogou(m.id)).map((m) => m.id));
  const titulares = time.filter((m) => !m.reserva);

  for (const r of time.filter((m) => m.reserva && jogou(m.id))) {
    const daPosicao = titulares.filter((t) => t.posicao === r.posicao);
    if (daPosicao.some((t) => !jogou(t.id))) {
      contam.add(r.id);
    } else if (r.luxo) {
      const pior = daPosicao
        .filter((t) => t.id !== capitao)
        .sort((a, b) => pontosDe.get(a.id)! - pontosDe.get(b.id)! || a.id - b.id)[0];
      if (pior && pontosDe.get(r.id)! > pontosDe.get(pior.id)!) {
        contam.delete(pior.id);
        contam.add(r.id);
      }
    }
  }
  return contam;
}
