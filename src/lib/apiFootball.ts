import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Posicao } from "@/lib/futebol";

// API-Football (api-sports.io). Plano gratuito: 100 requisições por dia.
// Cada chamada passa por reservar_requisicoes() no banco, que respeita o limite diário configurado.
const API = "https://v3.football.api-sports.io";

const FINALIZADOS = ["FT", "AET", "PEN"];
// jogos que não vão acontecer nesta rodada (adiados, cancelados...) não seguram a pontuação
const FORA_DA_RODADA = ["PST", "CANC", "ABD", "AWD", "WO"];

const POSICAO_API: Record<string, Posicao> = {
  G: "GOL",
  D: "ZAG",
  M: "MEI",
  F: "ATA",
  Goalkeeper: "GOL",
  Defender: "ZAG",
  Midfielder: "MEI",
  Attacker: "ATA",
};

export type Time = { id: number; name: string; logo?: string };
type Estatistica = {
  games: { minutes: number | null; position: string | null };
  offsides: number | null;
  shots: { total: number | null; on: number | null };
  goals: { total: number | null; conceded: number | null; assists: number | null; saves: number | null };
  tackles: { total: number | null; blocks?: number | null; interceptions: number | null };
  fouls: { drawn: number | null; committed: number | null };
  cards: { yellow: number | null; red: number | null };
  penalty: { missed: number | null; saved: number | null };
};
export type Jogo = {
  fixture: { id: number; status: { short: string } };
  teams: { home: Time; away: Time };
  goals: { home: number | null; away: number | null };
  events?: { type: string; detail: string; player: { id: number | null }; team: { id: number } }[];
  players?: { team: Time; players: { player: { id: number; name: string }; statistics: Estatistica[] }[] }[];
};

export class ErroApi extends Error {}

export async function chamar<T>(db: SupabaseClient, caminho: string, params: Record<string, string | number>) {
  const chave = process.env.API_FOOTBALL_KEY;
  if (!chave) throw new ErroApi("Falta configurar API_FOOTBALL_KEY.");

  const { data: ok } = await db.rpc("reservar_requisicoes", { p_qtd: 1 });
  if (!ok) throw new ErroApi("Limite diário de consultas à API atingido. Tente de novo amanhã.");

  const url = `${API}${caminho}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;
  const resp = await fetch(url, { headers: { "x-apisports-key": chave }, cache: "no-store" });
  if (!resp.ok) throw new ErroApi(`API-Football respondeu ${resp.status}.`);
  const json = (await resp.json()) as { errors: unknown; response: T };

  // a API devolve erros (chave inválida, temporada fora do plano...) com status 200
  const erros = json.errors && typeof json.errors === "object" ? Object.values(json.errors as object) : [];
  if (erros.length) {
    const msg = erros.join(" ");
    if (/do not have access to this season/i.test(msg)) {
      throw new ErroApi(
        `O plano grátis da API-Football não libera a temporada ${params.season ?? "pedida"} (só 2022 a 2024). ` +
          "Para testar com scouts reais, apague os dados de teste e prepare a reprise com a temporada 2024.",
      );
    }
    throw new ErroApi(`API-Football: ${msg}`);
  }
  return json.response;
}

async function contexto() {
  const db = createAdminClient();
  // select("*") para não quebrar se alguma coluna nova ainda não foi criada no banco
  const { data: config, error } = await db.from("configuracao").select("*").eq("id", 1).single();
  if (error || !config) throw new ErroApi(`Não consegui ler a configuração do jogo: ${error?.message ?? "vazia"}`);
  // no modo de teste pode-se reprisar outra temporada (o plano grátis só libera temporadas antigas)
  const temporada = (config.modo_teste && config.temporada_teste) || config.temporada || new Date().getFullYear();
  return {
    db,
    temporada: Number(temporada),
    liga: Number(config.af_liga ?? 71),
    preco: Number(config.preco_inicial ?? 5),
  };
}

/** Liga os times da API aos nossos clubes (pelo id já salvo ou pelo nome). Cria o clube se não achar. */
export async function mapearClubes(db: SupabaseClient, times: Time[]) {
  const { data: clubes } = await db.from("clubes").select("id, nome, sigla, af_id");
  const lista = clubes ?? [];
  const mapa = new Map<number, number>();

  for (const t of times) {
    let clube =
      lista.find((c) => c.af_id === t.id) ??
      lista.find((c) => normalizar(c.nome) === normalizar(t.name)) ??
      lista.find((c) => normalizar(t.name).includes(normalizar(c.nome)) || normalizar(c.nome).includes(normalizar(t.name)));

    if (!clube) {
      const sigla = t.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
      const { data } = await db
        .from("clubes")
        .insert({ nome: t.name, sigla: lista.some((c) => c.sigla === sigla) ? `${sigla}${t.id % 100}` : sigla, af_id: t.id, escudo_url: t.logo })
        .select("id, nome, sigla, af_id")
        .single();
      if (!data) continue;
      clube = data;
      lista.push(data);
    } else if (clube.af_id !== t.id) {
      await db.from("clubes").update({ af_id: t.id }).eq("id", clube.id);
      clube.af_id = t.id;
    }
    mapa.set(t.id, clube.id);
  }
  return mapa;
}

/**
 * Busca os scouts dos jogos encerrados de uma rodada. Custa 2 consultas por rodada
 * (lista de jogos + detalhes de até 20 jogos de uma vez).
 */
export async function buscarScoutsRodada(rodada: number) {
  const { db, temporada, liga, preco } = await contexto();

  const jogos = await chamar<Jogo[]>(db, "/fixtures", {
    league: liga,
    season: temporada,
    round: `Regular Season - ${rodada}`,
  });
  const encerrados = jogos.filter((j) => FINALIZADOS.includes(j.fixture.status.short)).map((j) => j.fixture.id);
  const pendentes = jogos.filter(
    (j) => !FINALIZADOS.includes(j.fixture.status.short) && !FORA_DA_RODADA.includes(j.fixture.status.short),
  ).length;
  if (encerrados.length === 0) return { jogos: 0, jogadores: 0, pendentes };

  const detalhes: Jogo[] = [];
  for (let i = 0; i < encerrados.length; i += 20) {
    detalhes.push(...(await chamar<Jogo[]>(db, "/fixtures", { ids: encerrados.slice(i, i + 20).join("-") })));
  }

  const clubePorTime = await mapearClubes(
    db,
    detalhes.flatMap((j) => [j.teams.home, j.teams.away]),
  );

  const { data: existentes } = await db.from("jogadores").select("id, af_id, posicao").not("af_id", "is", null);
  const jogadorPorAf = new Map((existentes ?? []).map((j) => [j.af_id as number, j]));

  const linhas: { rodada: number; jogador_id: number; api: Record<string, number> }[] = [];

  for (const jogo of detalhes) {
    const sofridos = new Map([
      [jogo.teams.home.id, jogo.goals.away ?? 0],
      [jogo.teams.away.id, jogo.goals.home ?? 0],
    ]);
    const golsContra = new Map<number, number>();
    for (const e of jogo.events ?? []) {
      if (e.type === "Goal" && e.detail === "Own Goal" && e.player.id) {
        golsContra.set(e.player.id, (golsContra.get(e.player.id) ?? 0) + 1);
      }
    }

    for (const equipe of jogo.players ?? []) {
      const clubeId = clubePorTime.get(equipe.team.id);
      if (!clubeId) continue;

      for (const { player, statistics } of equipe.players) {
        const s = statistics[0];
        const minutos = s?.games.minutes ?? 0;
        if (!s || minutos <= 0) continue;

        let jogador = jogadorPorAf.get(player.id);
        if (!jogador) {
          // jogador novo (ex.: contratado no meio do campeonato): entra no mercado com o preço inicial
          const posicao = POSICAO_API[s.games.position ?? ""] ?? "MEI";
          const { data } = await db
            .from("jogadores")
            .upsert(
              { nome: player.name, clube_id: clubeId, posicao, preco, af_id: player.id },
              { onConflict: "nome,clube_id" },
            )
            .select("id, af_id, posicao")
            .single();
          if (!data) continue;
          jogador = data;
          jogadorPorAf.set(player.id, data);
        }

        linhas.push({
          rodada,
          jogador_id: jogador.id,
          api: scoutsDoJogador(s, jogador.posicao as Posicao, minutos, sofridos.get(equipe.team.id) ?? 0, golsContra.get(player.id) ?? 0),
        });
      }
    }
  }

  if (linhas.length) {
    // só a coluna `api` é enviada: o que o admin lançou à mão (manuais) fica intacto
    const { error } = await db.from("scouts").upsert(linhas, { onConflict: "rodada,jogador_id" });
    if (error) throw new ErroApi(error.message);
  }

  return { jogos: detalhes.length, jogadores: linhas.length, pendentes };
}

function scoutsDoJogador(s: Estatistica, posicao: Posicao, minutos: number, sofridos: number, golsContra: number) {
  const n = (v: number | null | undefined) => v ?? 0;
  const gols = n(s.goals.total);
  const r: Record<string, number> = {
    G: gols,
    A: n(s.goals.assists),
    FD: Math.max(n(s.shots.on) - gols, 0),
    FF: Math.max(n(s.shots.total) - n(s.shots.on), 0),
    DS: n(s.tackles.total),
    FS: n(s.fouls.drawn),
    FC: n(s.fouls.committed),
    CA: n(s.cards.yellow),
    CV: n(s.cards.red),
    I: n(s.offsides),
    PP: n(s.penalty.missed),
    GC: golsContra,
  };
  if (posicao === "GOL") {
    r.DE = n(s.goals.saves);
    r.DP = n(s.penalty.saved);
    r.GS = n(s.goals.conceded);
  }
  // sem sofrer gol: defensores que jogaram pelo menos 60 minutos
  if (["GOL", "ZAG", "LAT"].includes(posicao) && sofridos === 0 && minutos >= 60) r.SG = 1;

  // guarda só o que aconteceu, para a tela ficar limpa
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v > 0));
}

/**
 * Importa elencos e técnicos dos clubes. Custa 1 consulta pela lista de times + 2 por clube
 * (cerca de 41 no total). Clubes que já têm elenco importado são pulados, então dá para continuar no dia seguinte.
 */
export async function importarElencos() {
  const { db, temporada, liga, preco } = await contexto();

  const times = await chamar<{ team: Time }[]>(db, "/teams", { league: liga, season: temporada });
  const clubePorTime = await mapearClubes(
    db,
    times.map((t) => t.team),
  );

  const { data: jaImportados } = await db.from("jogadores").select("clube_id").not("af_id", "is", null);
  const comElenco = new Set((jaImportados ?? []).map((j) => j.clube_id));

  let clubes = 0;
  let jogadores = 0;
  for (const { team } of times) {
    const clubeId = clubePorTime.get(team.id);
    if (!clubeId || comElenco.has(clubeId)) continue;

    const elenco = await chamar<{ players: { id: number; name: string; position: string }[] }[]>(db, "/players/squads", {
      team: team.id,
    });
    const registros = (elenco[0]?.players ?? []).map((p) => ({
      nome: p.name,
      clube_id: clubeId,
      posicao: POSICAO_API[p.position] ?? "MEI",
      preco,
      af_id: p.id,
    }));

    const tecnicos = await chamar<{ id: number; name: string; career: { team: { id: number }; end: string | null }[] }[]>(
      db,
      "/coachs",
      { team: team.id },
    );
    const tecnico = tecnicos.find((t) => t.career.some((c) => c.team.id === team.id && !c.end)) ?? tecnicos[0];
    if (tecnico) registros.push({ nome: tecnico.name, clube_id: clubeId, posicao: "TEC", preco, af_id: -tecnico.id });

    // quem já existe (ex.: importado por planilha) só ganha o vínculo com a API; preço e posição ficam como estão
    const { data: atuais } = await db.from("jogadores").select("id, nome").eq("clube_id", clubeId);
    const porNome = new Map((atuais ?? []).map((j) => [normalizar(j.nome), j.id]));
    const novos = [];
    for (const r of registros) {
      const id = porNome.get(normalizar(r.nome));
      if (id) await db.from("jogadores").update({ af_id: r.af_id }).eq("id", id);
      else novos.push(r);
    }
    if (novos.length) {
      const { error } = await db.from("jogadores").insert(novos);
      if (error) throw new ErroApi(error.message);
    }
    clubes++;
    jogadores += registros.length;
  }
  return { clubes, jogadores };
}

// ------------------------------------------------------------------ complemento da ESPN

/** Scouts que a ESPN não informa e que vêm da API-Football. A importação da ESPN preserva estes. */
export const SCOUTS_COMPLEMENTO = ["DS"] as const;

/** Chaves de nome: completo e "inicial + sobrenome" (ex.: "Giorgian de Arrascaeta" e "G. de Arrascaeta"). */
function chavesNome(nome: string) {
  const partes = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!partes.length) return [];
  const chaves = [partes.join("")];
  if (partes.length > 1) chaves.push(`${partes[0][0]}${partes[partes.length - 1]}`);
  return chaves;
}

/**
 * Completa os scouts da ESPN com o que ela não tem (desarmes), pela API-Football.
 * Custa 2 consultas por rodada (lista de jogos + detalhes de até 20 jogos). Não cria clubes nem jogadores:
 * só acrescenta DS em quem já tem scouts da rodada. A API-Football não separa chute bloqueado nem bola na trave.
 */
export async function complementarScoutsRodada(rodada: number) {
  const { db, temporada, liga } = await contexto();

  const jogos = await chamar<Jogo[]>(db, "/fixtures", {
    league: liga,
    season: temporada,
    round: `Regular Season - ${rodada}`,
  });
  const encerrados = jogos.filter((j) => FINALIZADOS.includes(j.fixture.status.short)).map((j) => j.fixture.id);
  if (encerrados.length === 0) return { jogos: 0, jogadores: 0, semPar: 0 };

  const detalhes: Jogo[] = [];
  for (let i = 0; i < encerrados.length; i += 20) {
    detalhes.push(...(await chamar<Jogo[]>(db, "/fixtures", { ids: encerrados.slice(i, i + 20).join("-") })));
  }

  // clubes: pelo id da API já salvo ou pelo nome (sem criar clube novo)
  const { data: clubes } = await db.from("clubes").select("id, nome, af_id");
  const clubeDoTime = new Map<number, number>();
  for (const t of detalhes.flatMap((j) => [j.teams.home, j.teams.away])) {
    const c =
      (clubes ?? []).find((c) => c.af_id === t.id) ??
      (clubes ?? []).find((c) => normalizar(c.nome) === normalizar(t.name)) ??
      (clubes ?? []).find((c) => normalizar(t.name).includes(normalizar(c.nome)) || normalizar(c.nome).includes(normalizar(t.name)));
    if (!c) continue;
    clubeDoTime.set(t.id, c.id);
    if (c.af_id !== t.id) await db.from("clubes").update({ af_id: t.id }).eq("id", c.id);
  }

  // só quem já tem scouts desta rodada (veio da ESPN)
  const { data: daRodada } = await db
    .from("scouts")
    .select("jogador_id, api, jogadores!inner(id, nome, clube_id, af_id)")
    .eq("rodada", rodada);
  type Linha = { jogador_id: number; api: Record<string, number>; jogadores: { id: number; nome: string; clube_id: number; af_id: number | null } };
  const linhas = (daRodada ?? []) as unknown as Linha[];

  const atualizar = new Map<number, Record<string, number>>();
  let semPar = 0;
  for (const jogo of detalhes) {
    for (const equipe of jogo.players ?? []) {
      const clubeId = clubeDoTime.get(equipe.team.id);
      if (!clubeId) continue;
      const doClube = linhas.filter((l) => l.jogadores.clube_id === clubeId);
      for (const { player, statistics } of equipe.players) {
        const s = statistics[0];
        if (!s || (s.games.minutes ?? 0) <= 0) continue;

        let alvo = doClube.find((l) => l.jogadores.af_id === player.id);
        if (!alvo) {
          const chaves = new Set(chavesNome(player.name));
          const achados = doClube.filter(
            (l) => l.jogadores.af_id === null && chavesNome(l.jogadores.nome).some((k) => chaves.has(k)),
          );
          const exato = achados.find((l) => chavesNome(l.jogadores.nome)[0] === chavesNome(player.name)[0]);
          alvo = exato ?? (achados.length === 1 ? achados[0] : undefined);
          if (alvo) {
            await db.from("jogadores").update({ af_id: player.id }).eq("id", alvo.jogador_id);
            alvo.jogadores.af_id = player.id;
          }
        }
        if (!alvo) {
          semPar++;
          continue;
        }

        const api = { ...alvo.api };
        for (const k of SCOUTS_COMPLEMENTO) delete api[k];
        const ds = s.tackles.total ?? 0;
        if (ds > 0) api.DS = ds;
        atualizar.set(alvo.jogador_id, api);
      }
    }
  }

  for (const [jogadorId, api] of atualizar) {
    const { error } = await db.from("scouts").update({ api }).eq("rodada", rodada).eq("jogador_id", jogadorId);
    if (error) throw new ErroApi(error.message);
  }
  return { jogos: detalhes.length, jogadores: atualizar.size, semPar };
}

export async function usoHoje(db: SupabaseClient) {
  const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { data } = await db.from("uso_api").select("requisicoes").eq("dia", dia).maybeSingle();
  return data?.requisicoes ?? 0;
}

function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Todos os jogos de uma temporada da API-Football (1 consulta). Usado na reprise de temporadas antigas. */
export async function jogosDaTemporada(temporada: number) {
  const { db, liga } = await contexto();
  const jogos = await chamar<(Jogo & { league: { round: string }; fixture: { date: string } })[]>(db, "/fixtures", {
    league: liga,
    season: temporada,
  });
  return jogos
    .map((j) => ({ ...j, rodada: Number(/(\d+)\s*$/.exec(j.league.round)?.[1]) }))
    .filter((j) => j.rodada > 0);
}
