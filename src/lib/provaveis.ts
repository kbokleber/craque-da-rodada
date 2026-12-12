import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { titularesDaRodadaEspn } from "@/lib/espn";
import { lerCampeonato, type Campeonato } from "@/lib/campeonato";

// Prováveis da próxima rodada, tudo grátis e automático:
//   1. suspenso: pelos cartões que já importamos da ESPN (vermelho na rodada anterior ou 3º amarelo)
//   2. provável / dúvida / fora: o Gemini pesquisa no Google as notícias de provável escalação de cada clube
//      (ge, UOL, Lance...). Plano grátis do Gemini com pesquisa Google: 500 pedidos por dia; usamos 20 por vez.
//   3. sem notícia do clube: quem foi titular no último jogo fica como provável
// Se a IA falhar (sem chave, limite do dia), os passos 1 e 3 continuam valendo.
// No modo de teste (reprise de rodadas já disputadas) não há notícia recente: a IA não roda, e quem foi
// titular no jogo real daquela rodada (ESPN) fica como provável.

export type StatusJogador = "provavel" | "duvida" | "fora" | "suspenso";

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";
// o 2.5-flash-lite saiu do ar para contas novas (dez/2026); dá para trocar pela variável GEMINI_MODEL
const MODELO_PADRAO = "gemini-3.5-flash-lite";

type JogadorDb = { id: number; nome: string; clube_id: number; posicao: string };
type Clube = { id: number; nome: string };
type Situacao = { status: StatusJogador; motivo: string };

function chave(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Busca todas as linhas, de 1.000 em 1.000 (o Supabase corta cada resposta em 1.000 linhas). */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    saida.push(...(data ?? []));
    if (!data || data.length < 1000) return saida;
  }
}

/**
 * Rodada aberta (mercado aberto) ou, se não houver, a próxima planejada depois da última já jogada.
 * Num campeonato que entrou no meio da temporada, as rodadas que já passaram ficam "planejada" e não contam.
 */
async function proximaRodada(db: SupabaseClient, campeonatoId: number) {
  const { data: aberta } = await db
    .from("rodadas")
    .select("numero")
    .eq("campeonato_id", campeonatoId)
    .eq("status", "aberta")
    .order("numero")
    .limit(1)
    .maybeSingle();
  if (aberta) return aberta.numero as number;
  const { data: ultima } = await db
    .from("rodadas")
    .select("numero")
    .eq("campeonato_id", campeonatoId)
    .not("status", "eq", "planejada")
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data } = await db
    .from("rodadas")
    .select("numero")
    .eq("campeonato_id", campeonatoId)
    .eq("status", "planejada")
    .gt("numero", (ultima?.numero as number | undefined) ?? 0)
    .order("numero")
    .limit(1)
    .maybeSingle();
  return data?.numero as number | undefined;
}

/** Suspensos pelos cartões: vermelho na rodada anterior, ou o amarelo da rodada anterior fechou um ciclo de 3. */
async function suspensos(db: SupabaseClient, campeonatoId: number, rodada: number) {
  const data = await todas<{ jogador_id: number; rodada: number; valores: Record<string, number> | null }>((de, ate) =>
    db.from("scouts").select("jogador_id, rodada, valores").eq("campeonato_id", campeonatoId).lt("rodada", rodada).order("rodada").order("jogador_id").range(de, ate),
  );
  const porJogador = new Map<number, { amarelos: number; ultimaCa: number; vermelho: boolean }>();
  for (const s of data ?? []) {
    const v = (s.valores ?? {}) as Record<string, number>;
    const r = porJogador.get(s.jogador_id) ?? { amarelos: 0, ultimaCa: 0, vermelho: false };
    r.amarelos += v.CA ?? 0;
    if (s.rodada === rodada - 1) {
      r.ultimaCa = v.CA ?? 0;
      r.vermelho = (v.CV ?? 0) > 0;
    }
    porJogador.set(s.jogador_id, r);
  }
  const saida = new Map<number, Situacao>();
  for (const [id, r] of porJogador) {
    if (r.vermelho) saida.set(id, { status: "suspenso", motivo: "Cartão vermelho na rodada anterior" });
    else if (r.ultimaCa > 0 && Math.floor(r.amarelos / 3) > Math.floor((r.amarelos - r.ultimaCa) / 3))
      saida.set(id, { status: "suspenso", motivo: "3º cartão amarelo" });
  }
  return saida;
}

/** Quem começou jogando no último jogo de cada clube (gravado na importação da ESPN). */
async function titularesDoUltimoJogo(db: SupabaseClient, campeonatoId: number, rodada: number, jogadores: JogadorDb[]) {
  const data = await todas<{ jogador_id: number; rodada: number; titular: boolean | null }>((de, ate) =>
    db
      .from("scouts")
      .select("jogador_id, rodada, titular")
      .eq("campeonato_id", campeonatoId)
      .lt("rodada", rodada)
      .not("titular", "is", null)
      .order("rodada")
      .order("jogador_id")
      .range(de, ate),
  );
  const clubeDe = new Map(jogadores.map((j) => [j.id, j.clube_id]));
  const ultimaDoClube = new Map<number, number>();
  for (const s of data ?? []) {
    const c = clubeDe.get(s.jogador_id);
    if (c !== undefined) ultimaDoClube.set(c, Math.max(ultimaDoClube.get(c) ?? 0, s.rodada));
  }
  return new Set(
    data
      .filter((s) => s.titular && ultimaDoClube.get(clubeDe.get(s.jogador_id) ?? -1) === s.rodada)
      .map((s) => s.jogador_id as number),
  );
}

/** Pergunta ao Gemini, com pesquisa Google, a provável escalação de um clube. */
async function perguntarIa(camp: Campeonato, clube: Clube, rodada: number, elenco: JogadorDb[]) {
  const chaveApi = process.env.GEMINI_API_KEY;
  if (!chaveApi) throw new Error("Falta configurar GEMINI_API_KEY (grátis em aistudio.google.com).");
  const modelo = process.env.GEMINI_MODEL || MODELO_PADRAO;
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const nomes = elenco.filter((j) => j.posicao !== "TEC").map((j) => j.nome);

  const fontes = camp.pais === "Brasil" ? "ge.globo, UOL, Lance, ESPN, sites do clube" : "imprensa esportiva local, ESPN, BBC Sport, sites do clube";
  const pergunta = `Hoje é ${hoje}. Pesquise na internet notícias recentes (últimos 4 dias; ${fontes})
sobre a provável escalação do ${clube.nome} para o próximo jogo do campeonato ${camp.nome} (${camp.pais}, rodada ${rodada}).
Elenco cadastrado: ${nomes.join(", ")}.
Responda SOMENTE com um JSON, sem texto antes ou depois, no formato:
{"encontrou": true, "jogadores": [{"nome": "nome como está no elenco", "status": "provavel" | "duvida" | "fora", "motivo": "frase curta"}]}
Regras: "provavel" = está na provável escalação titular; "duvida" = dúvida para o jogo; "fora" = lesionado, suspenso,
poupado, convocado ou fora dos relacionados. Inclua só jogadores citados nas notícias. Se não achar notícia recente
dessa rodada, responda {"encontrou": false, "jogadores": []}. Não invente.`;

  const resp = await fetch(`${GEMINI}/${modelo}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": chaveApi },
    body: JSON.stringify({
      contents: [{ parts: [{ text: pergunta }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0 },
    }),
    cache: "no-store",
  });
  if (!resp.ok) {
    const corpo = await resp.text().catch(() => "");
    throw new Error(`Gemini respondeu ${resp.status}${resp.status === 429 ? " (limite grátis do dia)" : ""}: ${corpo.slice(0, 200)}`);
  }
  const json = (await resp.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  const bloco = /\{[\s\S]*\}/.exec(texto)?.[0];
  if (!bloco) return [];
  try {
    const r = JSON.parse(bloco) as { encontrou?: boolean; jogadores?: { nome?: string; status?: string; motivo?: string }[] };
    if (!r.encontrou) return [];
    return (r.jogadores ?? []).filter(
      (j): j is { nome: string; status: "provavel" | "duvida" | "fora"; motivo?: string } =>
        typeof j.nome === "string" && ["provavel", "duvida", "fora"].includes(String(j.status)),
    );
  } catch {
    return [];
  }
}

/** Acha o jogador do elenco pelo nome que a IA devolveu (completo, ou apelido contido no nome). */
function acharNoElenco(elenco: JogadorDb[], nome: string) {
  const k = chave(nome);
  if (!k) return undefined;
  const exato = elenco.find((j) => chave(j.nome) === k);
  if (exato) return exato;
  const parecidos = elenco.filter((j) => chave(j.nome).includes(k) || k.includes(chave(j.nome)));
  return parecidos.length === 1 ? parecidos[0] : undefined;
}

/**
 * Titulares do último jogo já disputado de cada clube, direto da ESPN. Olha a rodada anterior e, para os clubes
 * que ainda não jogaram nela (rodada em andamento, jogo adiado), até 3 rodadas para trás.
 */
async function titularesRecentesEspn(campeonatoId: number, rodada: number, lista: JogadorDb[], avisos: string[]) {
  const clubeDe = new Map(lista.map((j) => [j.id, j.clube_id]));
  const clubesFeitos = new Set<number>();
  const saida = new Set<number>();
  for (let r = rodada - 1; r >= Math.max(1, rodada - 3); r--) {
    let titulares: Set<number>;
    try {
      titulares = (await titularesDaRodadaEspn(campeonatoId, r)).titulares;
    } catch (e) {
      avisos.push(`Titulares da rodada ${r}: ${(e as Error).message}`);
      continue;
    }
    const daRodada = new Set<number>();
    for (const id of titulares) {
      const c = clubeDe.get(id);
      if (c === undefined || clubesFeitos.has(c)) continue;
      saida.add(id);
      daRodada.add(c);
    }
    for (const c of daRodada) clubesFeitos.add(c);
  }
  return saida;
}

/**
 * Atualiza a situação de todos os jogadores ativos para a próxima rodada.
 * Custa 1 pedido ao Gemini por clube (20 por vez).
 */
export async function atualizarProvaveis(campeonatoId: number) {
  const db = createAdminClient();
  const camp = await lerCampeonato(db, campeonatoId);
  const rodada = await proximaRodada(db, campeonatoId);
  if (!rodada)
    return { rodada: null, clubesComNoticia: 0, suspensos: 0, provaveis: 0, duvidas: 0, fora: 0, avisos: [] as string[], fonte: null as string | null };

  const [{ data: clubes }, lista] = await Promise.all([
    db.from("clubes").select("id, nome").eq("ativo", true).eq("campeonato_id", campeonatoId),
    todas<JogadorDb>((de, ate) =>
      db
        .from("jogadores")
        .select("id, nome, clube_id, posicao")
        .eq("campeonato_id", campeonatoId)
        .eq("ativo", true)
        .order("id")
        .range(de, ate),
    ),
  ]);

  const situacao = new Map<number, Situacao>();
  const avisos: string[] = [];
  let clubesComNoticia = 0;

  const reprise = camp.modo_teste;
  if (reprise) {
    try {
      const r = await titularesDaRodadaEspn(campeonatoId, rodada);
      for (const id of r.titulares) situacao.set(id, { status: "provavel", motivo: "Titular no jogo real desta rodada" });
      if (r.jogos === 0) avisos.push("Reprise: a ESPN não tem os jogos reais desta rodada.");
    } catch (e) {
      avisos.push(`Reprise: ${(e as Error).message}`);
    }
  }

  // notícias (IA): um clube de cada vez, para não estourar o limite por minuto
  let iaParou = reprise;
  for (const clube of (clubes ?? []) as Clube[]) {
    if (iaParou) break;
    const elenco = lista.filter((j) => j.clube_id === clube.id);
    try {
      const achados = await perguntarIa(camp, clube, rodada, elenco);
      if (achados.length) clubesComNoticia++;
      for (const a of achados) {
        const j = acharNoElenco(elenco, a.nome);
        if (j) situacao.set(j.id, { status: a.status, motivo: (a.motivo ?? "").slice(0, 200) });
      }
    } catch (e) {
      avisos.push(`${clube.nome}: ${(e as Error).message}`);
      // sem chave ou sem cota: não adianta tentar os outros clubes
      if (/GEMINI_API_KEY|429|403/.test((e as Error).message)) iaParou = true;
    }
  }

  // clube sem notícia: titular do último jogo é provável
  const comNoticia = new Set([...situacao.keys()].map((id) => lista.find((j) => j.id === id)?.clube_id));
  let titularesAntes = await titularesDoUltimoJogo(db, campeonatoId, rodada, lista);
  let titularesDaEspn = reprise;
  // campeonato que entrou no meio da temporada (ex.: Premier League) não tem scouts das rodadas passadas:
  // pega na ESPN os titulares do último jogo já disputado de cada clube (até 3 rodadas para trás)
  if (!reprise && titularesAntes.size === 0) {
    titularesAntes = await titularesRecentesEspn(campeonatoId, rodada, lista, avisos);
    titularesDaEspn = titularesAntes.size > 0;
  }
  for (const id of titularesAntes) {
    const j = lista.find((x) => x.id === id);
    if (j && !comNoticia.has(j.clube_id) && !situacao.has(id))
      situacao.set(id, { status: "provavel", motivo: "Titular no último jogo" });
  }

  // suspensão pelos cartões vale mais que qualquer notícia
  const susp = await suspensos(db, campeonatoId, rodada);
  for (const [id, s] of susp) situacao.set(id, s);

  // grava só as colunas de situação (nada de nome ou clube: a busca na ESPN pode ter juntado duplicados
  // ou corrigido o clube de alguém, e a lista lida no começo já estaria velha)
  const agora = new Date().toISOString();
  const { error: e0 } = await db
    .from("jogadores")
    .update({ status: null, status_motivo: null, status_em: agora })
    .eq("campeonato_id", campeonatoId)
    .eq("ativo", true);
  if (e0) throw new Error(e0.message);
  const grupos = new Map<string, { status: StatusJogador; motivo: string | null; ids: number[] }>();
  for (const [id, s] of situacao) {
    const k = `${s.status}|${s.motivo}`;
    const g = grupos.get(k) ?? { status: s.status, motivo: s.motivo || null, ids: [] };
    g.ids.push(id);
    grupos.set(k, g);
  }
  for (const g of grupos.values()) {
    for (let i = 0; i < g.ids.length; i += 200) {
      const { error } = await db
        .from("jogadores")
        .update({ status: g.status, status_motivo: g.motivo, status_em: agora })
        .in("id", g.ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
  }

  const contar = (st: StatusJogador) => [...situacao.values()].filter((s) => s.status === st).length;
  return {
    rodada,
    clubesComNoticia,
    suspensos: contar("suspenso"),
    provaveis: contar("provavel"),
    duvidas: contar("duvida"),
    fora: contar("fora"),
    avisos,
    // de onde veio: notícias pelo Gemini (pesquisa Google), titulares pela ESPN ou pelos scouts já gravados
    fonte:
      [
        clubesComNoticia > 0 ? "Gemini" : null,
        titularesDaEspn ? "ESPN" : titularesAntes.size > 0 ? "scouts gravados" : null,
      ]
        .filter(Boolean)
        .join(" + ") || null,
  };
}

/** Já atualizou nas últimas `horas`? Evita gastar a cota a cada sincronização. */
export async function provaveisRecentes(campeonatoId: number, horas: number) {
  const db = createAdminClient();
  const desde = new Date(Date.now() - horas * 3600_000).toISOString();
  const { count } = await db
    .from("jogadores")
    .select("id", { count: "exact", head: true })
    .eq("campeonato_id", campeonatoId)
    .gte("status_em", desde);
  return (count ?? 0) > 0;
}
