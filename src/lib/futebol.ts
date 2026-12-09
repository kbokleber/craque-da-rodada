export type Posicao = "GOL" | "LAT" | "ZAG" | "MEI" | "ATA" | "TEC";

export const POSICOES: Posicao[] = ["GOL", "LAT", "ZAG", "MEI", "ATA", "TEC"];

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

export type Clube = { id: number; nome: string; sigla: string; cor: string };

export type Jogador = {
  id: number;
  nome: string;
  posicao: Posicao;
  preco: number;
  clube_id: number;
  ativo: boolean;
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
