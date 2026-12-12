// Casa os atletas do banco com os de uma fonte de fotos (Fantasy da Premier League, API-Football...).
// Sem dependências do servidor, para dar para testar com `node --test`.

/** Atleta numa fonte de fotos. */
export type AtletaFonte = {
  /** nomes pelos quais a fonte conhece o atleta (apelido, nome completo, nome curto) */
  nomes: string[];
  clubeNome: string;
  clubeSigla?: string;
  foto: string;
};

/** Atleta do nosso banco. */
export type AtletaNosso = { id: number; nome: string; clubeNome: string; clubeSigla: string };

export function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// palavras que não ajudam a identificar nem o clube nem o atleta
const GENERICAS = new Set([
  "fc", "ec", "sc", "se", "cr", "ca", "cf", "ac", "afc", "rb", "clube", "esporte", "futebol", "de", "da", "do", "dos",
  "das", "regatas", "sport", "club", "fbpa", "e", "and", "the", "football", "hotspur", "wanderers", "albion",
]);

export function palavras(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !GENERICAS.has(p));
}

/** Quanto o clube da fonte parece o nosso: 0 (nada) a 3 (mesmo nome). */
export function notaClube(nosso: { nome: string; sigla: string }, fonte: { nome: string; sigla?: string }) {
  if (normalizar(nosso.nome) === normalizar(fonte.nome)) return 3;
  if (fonte.sigla && fonte.sigla.toUpperCase() === nosso.sigla.toUpperCase()) return 2;
  const a = palavras(nosso.nome);
  const b = palavras(fonte.nome);
  // "Man City" x "Manchester City", "Atlético-MG" x "Atlético Mineiro": palavra igual ou começo de palavra
  const casa = (x: string, y: string) => x === y || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y));
  const iguais = a.filter((p) => b.some((q) => casa(p, q))).length;
  if (iguais && iguais >= Math.min(a.length, b.length)) return 2;
  return iguais ? 1 : 0;
}

/** Quanto o nome da fonte parece o nosso: 0 (nada) a 3 (igual). */
export function notaNome(nosso: string, nomesFonte: string[]) {
  const n = normalizar(nosso);
  if (!n) return 0;
  if (nomesFonte.some((f) => normalizar(f) === n)) return 3;
  const nossas = palavras(nosso);
  const todasFonte = new Set(nomesFonte.flatMap(palavras));
  // "Gabriel Magalhães" dentro de "Gabriel dos Santos Magalhães"
  if (nossas.length >= 2 && nossas.every((p) => todasFonte.has(p))) return 2;
  // apelido de duas palavras dentro do nosso nome completo ("Pedro Rocha" em "Pedro Rocha Neves")
  if (nomesFonte.some((f) => {
    const pf = palavras(f);
    return pf.length >= 2 && pf.every((p) => nossas.includes(p));
  }))
    return 2;
  // nome abreviado ("G. de Arrascaeta", "C. Vinícius"): inicial do primeiro nome + o resto dentro do nosso nome
  if (nossas.length >= 2 && nomesFonte.some((f) => {
    const m = /^\s*([a-z])\.\s*(.+)$/i.exec(f.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    if (!m) return false;
    const resto = palavras(m[2]);
    return resto.length >= 1 && nossas[0].startsWith(m[1].toLowerCase()) && resto.every((p) => nossas.slice(1).includes(p));
  }))
    return 2;
  return 0;
}

/**
 * Para cada atleta nosso, a foto do atleta da fonte que é ele. Só casa quando não há dúvida:
 * o melhor nome tem de ser único (no mesmo clube, quando o nome se repete em clubes diferentes).
 * Nome de uma palavra só ("Pedro") exige o mesmo clube.
 */
export function casarFotos(nossos: AtletaNosso[], fonte: AtletaFonte[]) {
  const resultado = new Map<number, string>();
  const usados = new Map<string, number>();
  for (const j of nossos) {
    let melhor = 0;
    let candidatos: AtletaFonte[] = [];
    for (const a of fonte) {
      const nota = notaNome(j.nome, a.nomes);
      if (!nota || nota < melhor) continue;
      if (nota > melhor) {
        melhor = nota;
        candidatos = [];
      }
      candidatos.push(a);
    }
    if (!candidatos.length) continue;
    const nosso = { nome: j.clubeNome, sigla: j.clubeSigla };
    const notas = candidatos.map((a) => notaClube(nosso, { nome: a.clubeNome, sigla: a.clubeSigla }));
    const melhorClube = Math.max(...notas);
    const doClube = melhorClube >= 2 ? candidatos.filter((_, i) => notas[i] === melhorClube) : [];
    const umaPalavra = palavras(j.nome).length < 2;
    let escolhido: AtletaFonte | undefined;
    if (doClube.length === 1) escolhido = doClube[0];
    else if (!doClube.length && !umaPalavra && candidatos.length === 1 && melhor === 3) escolhido = candidatos[0];
    if (!escolhido) continue;
    // a mesma foto para dois atletas nossos é sinal de casamento errado: nenhum dos dois fica com ela
    const outro = usados.get(escolhido.foto);
    if (outro !== undefined) {
      resultado.delete(outro);
      continue;
    }
    usados.set(escolhido.foto, j.id);
    resultado.set(j.id, escolhido.foto);
  }
  return resultado;
}
