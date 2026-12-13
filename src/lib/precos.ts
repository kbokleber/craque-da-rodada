import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { estatisticasDaTemporadaEspn, type EstatisticaTemporada } from "@/lib/espn";
import { lerCampeonato, temporadaEfetiva, type Campeonato } from "@/lib/campeonato";

// Preço inicial de cada atleta, como no Cartola: quem rendeu mais na temporada anterior começa mais caro.
//
// 1. Pontos estimados por jogo na temporada anterior, com a nossa tabela de pontuação, pelos números da ESPN
//    (gols, assistências, finalizações, faltas, cartões, impedimentos, defesas e gols sofridos do goleiro,
//    e o "sem sofrer gol" do time proporcional aos jogos como titular). Série B vale 80%.
// 2. Quem jogou pouco puxa para a média da posição: com 19 jogos ou mais vale só o que ele fez.
// 3. Preço = 2 + 2,2 × pontos por jogo, entre F$ 2 e F$ 20, de meio em meio.
// 4. Sem histórico no Brasileirão (veio de fora, base): a IA (Gemini, grátis) dá uma nota de relevância de 1 a 5
//    pela carreira do atleta (outras ligas, seleção). Sem IA, fica com o preço médio da posição.
// 5. Técnico: pontua pela média dos atletas do clube, então o preço vem da força do elenco: média dos 11 atletas
//    mais caros do clube. O técnico do elenco mais forte começa em F$ 14, o do mais fraco em F$ 4, e os outros
//    no meio, na proporção.

const MINIMO = 2;
const MAXIMO = 20;
const JOGOS_CHEIOS = 19;
const PESO_SERIE_B = 0.8;
const PRECO_POR_NIVEL: Record<number, number> = { 1: 3, 2: 5, 3: 8, 4: 12, 5: 16 };

type JogadorDb = { id: number; nome: string; clube_id: number; posicao: string; espn_id: number | null };

const preco = (pontosPorJogo: number) =>
  Math.min(MAXIMO, Math.max(MINIMO, Math.round((2 + 2.2 * pontosPorJogo) * 2) / 2));

/** Pontos estimados na temporada inteira, com a nossa tabela. */
function pontosNaTemporada(e: EstatisticaTemporada, posicao: string, regras: Record<string, number>) {
  const s = e.stats;
  const r = (k: string) => regras[k] ?? 0;
  const gols = s.totalGoals ?? 0;
  let p =
    gols * r("G") +
    (s.goalAssists ?? 0) * r("A") +
    Math.max((s.shotsOnTarget ?? 0) - gols, 0) * r("FD") +
    Math.max((s.totalShots ?? 0) - (s.shotsOnTarget ?? 0), 0) * r("FF") +
    (s.foulsSuffered ?? 0) * r("FS") +
    (s.foulsCommitted ?? 0) * r("FC") +
    (s.offsides ?? 0) * r("I") +
    (s.ownGoals ?? 0) * r("GC") +
    (s.yellowCards ?? 0) * r("CA") +
    (s.redCards ?? 0) * r("CV");
  if (posicao === "GOL") p += (s.saves ?? 0) * r("DE") + (s.goalsConceded ?? 0) * r("GS");
  if (["GOL", "ZAG", "LAT"].includes(posicao) && e.timeJogos > 0)
    p += r("SG") * e.timeSemSofrer * (e.titular / e.timeJogos);
  return p;
}

/** Nota de relevância (1 a 5) da IA para quem não tem histórico no Brasileirão. Um pedido por clube. */
async function relevanciaIa(camp: Campeonato, clube: string, nomes: string[]) {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave || nomes.length === 0) return new Map<string, number>();
  const modelo = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const pergunta = `Jogadores do elenco do ${clube} (futebol: ${camp.pais}) sem jogos recentes no campeonato ${camp.nome}:
${nomes.join(", ")}.
Para um fantasy game, dê a cada um uma nota de relevância de 1 a 5 pela carreira (clubes, ligas, seleção, fama):
5 = astro internacional, 4 = titular de seleção ou de time grande, 3 = jogador experiente de primeira divisão,
2 = jogador mediano ou de divisões menores, 1 = jovem da base ou desconhecido. Se não souber quem é, dê 1.
Responda SOMENTE com JSON: {"notas": [{"nome": "nome exatamente como na lista", "nota": 1}]}`;
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      contents: [{ parts: [{ text: pergunta }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json" },
    }),
    cache: "no-store",
  });
  if (!resp.ok) throw new Error(`Gemini respondeu ${resp.status}`);
  const json = (await resp.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  const notas = new Map<string, number>();
  try {
    const r = JSON.parse(/\{[\s\S]*\}/.exec(texto)?.[0] ?? "{}") as { notas?: { nome?: string; nota?: number }[] };
    for (const n of r.notas ?? []) {
      const nota = Math.round(Number(n.nota));
      if (typeof n.nome === "string" && nota >= 1 && nota <= 5) notas.set(n.nome, nota);
    }
  } catch {
    // resposta fora do formato: ninguém ganha nota
  }
  return notas;
}

/**
 * Define o preço de todos os atletas pela temporada anterior. Só antes de a temporada começar
 * (nenhuma rodada pontuada), ou no modo de teste. Depois, os técnicos pela força do elenco (precificarTecnicos).
 * Com `somente`, calcula só esses atletas (reforços da janela de transferências), a qualquer momento.
 */
export async function definirPrecosIniciais(campeonatoId: number, somente?: number[]) {
  const db = createAdminClient();
  const { data: config } = await db.from("configuracao").select("*").eq("id", 1).single();
  const camp = await lerCampeonato(db, campeonatoId);
  const modoTeste = camp.modo_teste;
  const temporada = temporadaEfetiva(camp);
  const padrao = Number(config?.preco_inicial ?? 5);

  const alvo = somente ? new Set(somente) : null;
  // na reprise o cálculo completo roda logo depois da importação: não precisa precificar os novos aqui
  if (alvo && (alvo.size === 0 || modoTeste)) return { temporadaBase: 0, jogadores: 0, comHistorico: 0, pelaIa: 0, menor: 0, mediana: 0, maior: 0, avisos: [], tecnicos: null };
  if (!modoTeste && !alvo) {
    const { count } = await db
      .from("rodadas")
      .select("numero", { count: "exact", head: true })
      .eq("campeonato_id", camp.id)
      .eq("status", "pontuada");
    if (count) throw new Error("A temporada já começou: os preços agora mudam pela pontuação de cada rodada.");
  }

  const anterior = temporada - 1;
  // segunda divisão do mesmo país (bra.2, eng.2...), para quem subiu: vale 80%
  const segunda = camp.espn_liga.replace(/\.1$/, ".2");
  const [serieA, serieB, { data: regrasDb }, { data: jogadores }, { data: clubes }] = await Promise.all([
    estatisticasDaTemporadaEspn(anterior, camp.espn_liga, camp.virada_ano),
    segunda !== camp.espn_liga
      ? estatisticasDaTemporadaEspn(anterior, segunda, camp.virada_ano).catch(() => new Map<number, EstatisticaTemporada>())
      : Promise.resolve(new Map<number, EstatisticaTemporada>()),
    db.from("regras_pontuacao").select("sigla, pontos"),
    db
      .from("jogadores")
      .select("id, nome, clube_id, posicao, espn_id")
      .eq("campeonato_id", camp.id)
      .eq("ativo", true)
      .neq("posicao", "TEC")
      .range(0, 4999),
    db.from("clubes").select("id, nome").eq("campeonato_id", camp.id),
  ]);
  if (serieA.size === 0) throw new Error(`A ESPN não tem os elencos de ${camp.nome} ${anterior}.`);
  const regras = Object.fromEntries((regrasDb ?? []).map((r) => [r.sigla as string, Number(r.pontos)]));
  const lista = (jogadores ?? []) as JogadorDb[];

  // pontos por jogo de quem tem histórico
  const porJogo = new Map<number, { media: number; jogos: number }>();
  for (const j of lista) {
    if (!j.espn_id) continue;
    const a = serieA.get(j.espn_id);
    const b = a ? undefined : serieB.get(j.espn_id);
    const e = a ?? b;
    if (!e) continue;
    const media = (pontosNaTemporada(e, j.posicao, regras) / e.jogos) * (a ? 1 : PESO_SERIE_B);
    porJogo.set(j.id, { media, jogos: e.jogos });
  }

  // média da posição (de quem jogou pelo menos 5 vezes), para quem jogou pouco
  const mediaPosicao = new Map<string, number>();
  for (const pos of ["GOL", "ZAG", "LAT", "MEI", "ATA"]) {
    const v = lista
      .filter((j) => j.posicao === pos && (porJogo.get(j.id)?.jogos ?? 0) >= 5)
      .map((j) => porJogo.get(j.id)!.media)
      .sort((x, y) => x - y);
    mediaPosicao.set(pos, v.length ? v[Math.floor(v.length / 2)] : (padrao - 2) / 2.2);
  }

  const precos = new Map<number, number>();
  const semHistorico = new Map<number, JogadorDb[]>();
  for (const j of lista) {
    if (alvo && !alvo.has(j.id)) continue;
    const h = porJogo.get(j.id);
    const base = mediaPosicao.get(j.posicao) ?? 1.5;
    if (h) {
      const peso = Math.min(h.jogos, JOGOS_CHEIOS) / JOGOS_CHEIOS;
      precos.set(j.id, preco(peso * h.media + (1 - peso) * base));
    } else {
      precos.set(j.id, preco(base));
      semHistorico.set(j.clube_id, [...(semHistorico.get(j.clube_id) ?? []), j]);
    }
  }

  // sem histórico: nota de relevância da IA pela carreira (outras ligas, seleção)
  const avisos: string[] = [];
  let pelaIa = 0;
  const nomeClube = new Map((clubes ?? []).map((c) => [c.id as number, c.nome as string]));
  for (const [clubeId, js] of semHistorico) {
    try {
      const notas = await relevanciaIa(camp, nomeClube.get(clubeId) ?? "clube", js.map((j) => j.nome));
      for (const j of js) {
        const nota = notas.get(j.nome);
        if (nota) {
          precos.set(j.id, PRECO_POR_NIVEL[nota]);
          pelaIa++;
        }
      }
    } catch (e) {
      avisos.push((e as Error).message);
      break; // sem cota ou sem chave: os outros clubes também falhariam
    }
  }

  // grava agrupando por preço (poucas consultas)
  const porPreco = new Map<number, number[]>();
  for (const [id, p] of precos) porPreco.set(p, [...(porPreco.get(p) ?? []), id]);
  for (const [p, ids] of porPreco) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await db.from("jogadores").update({ preco: p }).in("id", ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
  }

  const valores = [...precos.values()].sort((x, y) => x - y);
  const tecnicos = alvo ? null : await precificarTecnicos(camp.id);
  return {
    tecnicos,
    temporadaBase: anterior,
    jogadores: precos.size,
    comHistorico: [...precos.keys()].filter((id) => porJogo.has(id)).length,
    pelaIa,
    menor: valores[0] ?? 0,
    mediana: valores[Math.floor(valores.length / 2)] ?? 0,
    maior: valores[valores.length - 1] ?? 0,
    avisos,
  };
}

const TECNICO_MINIMO = 4;
const TECNICO_MAXIMO = 14;
const TITULARES = 11;

/** Preço de cada técnico pela força do clube (média dos `TITULARES` atletas mais caros), na proporção entre os clubes. */
export function precosTecnicos(atletas: { clube_id: number; preco: number }[], clubes: number[]) {
  const forca = new Map<number, number>();
  for (const c of clubes) {
    const top = atletas
      .filter((a) => a.clube_id === c)
      .map((a) => a.preco)
      .sort((x, y) => y - x)
      .slice(0, TITULARES);
    if (top.length) forca.set(c, top.reduce((x, y) => x + y, 0) / top.length);
  }
  const valores = [...forca.values()];
  const menor = Math.min(...valores);
  const maior = Math.max(...valores);
  const saida = new Map<number, number>();
  for (const [c, f] of forca) {
    const proporcao = maior > menor ? (f - menor) / (maior - menor) : 0.5;
    saida.set(c, Math.round((TECNICO_MINIMO + proporcao * (TECNICO_MAXIMO - TECNICO_MINIMO)) * 2) / 2);
  }
  return saida;
}

/**
 * Preço dos técnicos pela força do elenco (precisa dos preços dos atletas já definidos). Roda junto com os preços
 * iniciais; clube sem atletas fica com o preço que já tem.
 */
export async function precificarTecnicos(campeonatoId: number) {
  const db = createAdminClient();
  const [{ data: atletas, error }, { data: tecnicos }, { data: ativos }] = await Promise.all([
    db
      .from("jogadores")
      .select("clube_id, preco")
      .eq("campeonato_id", campeonatoId)
      .eq("ativo", true)
      .neq("posicao", "TEC")
      .range(0, 4999),
    db.from("jogadores").select("id, clube_id").eq("campeonato_id", campeonatoId).eq("posicao", "TEC"),
    // só os clubes do campeonato desta temporada (como no mercado): rebaixado não entra na proporção
    db.from("clubes").select("id").eq("campeonato_id", campeonatoId).eq("ativo", true),
  ]);
  if (error) throw new Error(error.message);
  const lista = (tecnicos ?? []) as { id: number; clube_id: number }[];
  const precos = precosTecnicos(
    ((atletas ?? []) as { clube_id: number; preco: number | string }[]).map((a) => ({ clube_id: a.clube_id, preco: Number(a.preco) })),
    (ativos ?? []).map((c) => c.id as number),
  );
  for (const t of lista) {
    const p = precos.get(t.clube_id);
    if (p === undefined) continue;
    const { error: e } = await db.from("jogadores").update({ preco: p }).eq("id", t.id);
    if (e) throw new Error(e.message);
  }
  const valores = [...precos.values()];
  return { tecnicos: precos.size, menor: valores.length ? Math.min(...valores) : 0, maior: valores.length ? Math.max(...valores) : 0 };
}
