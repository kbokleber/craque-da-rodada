// Regras dos técnicos sem dependência de banco nem de rede (testadas em tests/tecnicos.test.mjs).

const partes = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** A mesma pessoa escrita de outro jeito: "S. Aluko" e "Sone Aluko", "Lacerda Rafael" e "Rafael Lacerda". */
export function mesmoTecnico(a: string, b: string) {
  const [menor, maior] = [partes(a), partes(b)].sort((x, y) => x.length - y.length);
  if (!menor.some((p) => p.length > 1)) return false;
  const livres = [...maior];
  // nomes inteiros primeiro, depois as iniciais com o que sobrou
  for (const p of [...menor].sort((x, y) => y.length - x.length)) {
    const i = livres.findIndex((q) => q === p || ((p.length === 1 || q.length === 1) && q[0] === p[0]));
    if (i < 0) return false;
    livres.splice(i, 1);
  }
  return true;
}

/** Dia no horário de Brasília (AAAA-MM-DD). */
const diaBrasilia = (data: string) => new Date(data).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Quantos dos jogos encerrados do time o técnico comandou: os que são do dia da estreia dele (AAAA-MM-DD) em diante. */
export const jogosDesde = (datas: string[], desde: string) => datas.filter((d) => diaBrasilia(d) >= desde).length;
