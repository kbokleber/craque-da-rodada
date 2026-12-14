import { NextResponse, type NextRequest } from "next/server";
import { sincronizarCalendario } from "@/lib/sincronizar";
import { buscarScoutsRodada, importarElencos, temReserva } from "@/lib/fontes";
import { createAdminClient } from "@/lib/supabase/admin";
import { atualizarProvaveis, provaveisRecentes } from "@/lib/provaveis";
import { campeonatosAtivos, type Campeonato } from "@/lib/campeonato";
import { atualizarFotos, copiarFotos, nomearTecnicos, resumoFotos } from "@/lib/fotos";
import { comLog, registrarLog, type Registro } from "@/lib/logsAutomacao";

/**
 * Chamado por um agendador (cron). Exige o cabeçalho Authorization: Bearer <CRON_SECRET>.
 * Basta uma tarefa a cada 5 minutos (`node scripts/sincronizar.mjs`). Para cada campeonato ativo, em cada chamada:
 *   - relógio do mercado (só o banco): abre e fecha as rodadas pelos prazos
 *   - calendário e placares (football-data.org, grátis) a cada 6 horas; a cada 30 minutos nas 3 horas antes do
 *     mercado fechar e a cada 15 minutos com jogo rolando
 *   - scouts da rodada em andamento (ESPN grátis; API-Football de reserva no Brasileirão), só quando tem jogo
 *     começando, rolando ou recém-terminado; com jogo rolando grava as parciais e, quando todos terminam, pontua
 *   - elencos da ESPN 1 vez por dia (e na hora, num campeonato novo): atletas novos com preço pela fórmula,
 *     transferidos mudam de clube e quem saiu deixa o mercado
 *   - prováveis da próxima rodada a cada 6 horas (suspensos, notícias via Gemini, titulares do último jogo)
 *   - fotos dos atletas 1 vez por dia (Fantasy da Premier League, API-Football ou ESPN); com ?fotos=1, na hora
 * No modo de teste o relógio é do admin: só o que for pedido (?scouts=1, ?provaveis=1).
 */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  const db = createAdminClient();
  let campeonatos: Campeonato[];
  try {
    campeonatos = await campeonatosAtivos(db);
  } catch (e) {
    await registrarLog(db, { campeonato: null, tarefa: "geral", resultado: "erro", resumo: "Não leu os campeonatos", erro: (e as Error).message });
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
  // cada campeonato à parte: um erro num (ex.: API fora do ar) não impede os outros
  const resultados: Record<string, unknown> = {};
  let falhou = false;
  for (const camp of campeonatos) {
    const inicio = Date.now();
    try {
      resultados[camp.nome] = await sincronizarCampeonato(db, camp, request.nextUrl.searchParams);
    } catch (e) {
      falhou = true;
      resultados[camp.nome] = { erro: (e as Error).message };
      await registrarLog(db, {
        campeonato: camp.id,
        tarefa: "geral",
        resultado: "erro",
        resumo: "Sincronização interrompida",
        erro: (e as Error).message,
        duracaoMs: Date.now() - inicio,
      });
    }
  }
  // a tabela de logs guarda 30 dias (erros, 90)
  const { error } = await db.rpc("limpar_logs_automacao");
  if (error) console.warn("[logs]", error.message);
  return NextResponse.json(resultados, { status: falhou ? 500 : 200 });
}

async function sincronizarCampeonato(db: ReturnType<typeof createAdminClient>, camp: Campeonato, params: URLSearchParams) {
  const calendario = await comLog(db, camp.id, "calendario", "football-data.org", () => sincronizarCalendario(camp), (r) =>
    "modoTeste" in r
      ? { resultado: "pulada", resumo: "Modo de teste: o calendário real não é usado", fonte: null }
      : "rapido" in r
        ? { resultado: "pulada", resumo: "Só o relógio do mercado (calendário completo a cada 6 horas)", fonte: null }
        : { resumo: `${r.partidas} jogos e ${r.clubes} clubes conferidos (${r.motivo})` },
  );
  // campeonato de verdade: tudo automático a cada chamada (cada parte só trabalha quando é a hora dela).
  // No modo de teste o relógio é do admin: scouts só se pedidos, e elencos/prováveis ficam com a tela de testes.
  const real = !camp.modo_teste;
  const reserva = temReserva(camp.id) ? "ESPN (reserva: API-Football)" : "ESPN";
  const pular = (tarefa: Registro["tarefa"], resumo: string) =>
    registrarLog(db, { campeonato: camp.id, tarefa, resultado: "pulada", resumo });

  let scouts = null;
  if (real || params.get("scouts")) {
    const { data: rodada } = await db
      .from("rodadas")
      .select("numero")
      .eq("campeonato_id", camp.id)
      .eq("status", "fechada")
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle();
    // só busca quando tem jogo: algum começou nas últimas 4 horas (ou começa em 10 minutos), ou todos já
    // aconteceram e a rodada ainda espera a pontuação. Sem jogo (ex.: terça vazia), não faz nada.
    const temJogo = rodada ? await temJogoAgora(db, camp.id, rodada.numero) : false;
    if (!rodada) await pular("scouts", "Nenhuma rodada com mercado fechado");
    if (rodada && !temJogo) {
      scouts = { rodada: rodada.numero, semJogoAgora: true };
      await pular("scouts", `Sem jogo agora (rodada ${rodada.numero})`);
    }
    if (rodada && temJogo) {
      const r = await comLog(db, camp.id, "scouts", reserva, () => buscarScoutsRodada(camp.id, rodada.numero), (r) => ({
        fonte: r.fonte,
        resumo:
          `Rodada ${rodada.numero}: ${r.jogos} jogos encerrados, ${r.jogadores} atletas com scouts` +
          ("aoVivo" in r && r.aoVivo ? `, ${r.aoVivo} ao vivo` : "") +
          (r.pendentes ? `, ${r.pendentes} por terminar` : ""),
      }));
      // todos os jogos terminaram e os scouts chegaram: pontua sozinho
      let pontuada = false;
      if (r.jogos > 0 && r.pendentes === 0 && r.jogadores > 0) {
        // se faltar scout de algum clube (ex.: técnico ou atletas sem dados), o banco recusa e a rodada segue
        // fechada: fica o erro nos logs e a próxima chamada busca os scouts e tenta de novo, sem parar o resto
        pontuada = await comLog(
          db,
          camp.id,
          "pontuacao",
          `Sistema (scouts da ${r.fonte})`,
          async () => {
            // placares finais antes de pontuar: o técnico é pontuado pelo resultado do jogo, e o calendário
            // completo só vem de 15 em 15 minutos com jogo rolando
            if (real) await sincronizarCalendario(camp, true);
            const { error } = await db.rpc("pontuar_rodada_sistema", { p_numero: rodada.numero, p_campeonato: camp.id });
            if (error) throw new Error(error.message);
            return { rodada: rodada.numero };
          },
          () => ({ resumo: `Rodada ${rodada.numero} pontuada` }),
        ).then(
          () => true,
          () => false,
        );
      } else if (r.jogadores > 0) {
        // rodada rolando: atualiza as parciais (pontos dos atletas e do técnico) para quem acompanha ao vivo
        const { error } = await db.rpc("atualizar_parciais", { p_numero: rodada.numero, p_campeonato: camp.id });
        if (error) {
          console.warn("[parciais]", error.message);
          await registrarLog(db, { campeonato: camp.id, tarefa: "pontuacao", resultado: "erro", resumo: `Parciais da rodada ${rodada.numero}`, erro: error.message, fonte: `Sistema (scouts da ${r.fonte})` });
        }
      }
      scouts = { rodada: rodada.numero, ...r, pontuada };
    }
  } else {
    await pular("scouts", "Modo de teste: scouts só pela tela de testes");
  }

  // conferência: a última rodada pontuada tem todos os técnicos? Repara o que der e avisa nos logs
  const { data: conferencia, error: erroConferencia } = await db.rpc("conferir_tecnicos", { p_campeonato: camp.id });
  if (erroConferencia) {
    await registrarLog(db, { campeonato: camp.id, tarefa: "pontuacao", resultado: "erro", resumo: "Conferência dos técnicos falhou", erro: erroConferencia.message });
  } else if (conferencia) {
    const c = conferencia as { rodada: number; reparados: number; pendentes: string[] };
    await registrarLog(db, {
      campeonato: camp.id,
      tarefa: "pontuacao",
      resultado: "erro",
      resumo:
        `Alerta rodada ${c.rodada}: ` +
        [c.reparados ? `${c.reparados} técnicos estavam sem pontuação e foram corrigidos` : "", c.pendentes.length ? `sem scouts: ${c.pendentes.join(", ")}` : ""]
          .filter(Boolean)
          .join("; "),
      detalhes: c,
      fonte: "Sistema (conferência dos técnicos)",
    });
  }

  // elencos: 1 vez por dia (e logo na primeira chamada de um campeonato novo). Atletas novos entram com o preço
  // pela temporada anterior (ou pela relevância da IA), transferidos mudam de clube e quem saiu deixa o mercado.
  let elencos = null;
  if (!real) await pular("elencos", "Modo de teste: elencos pela tela de testes");
  else if (calendario.clubes === 0) await pular("elencos", "Sem clubes no calendário ainda");
  else if (!(await reservar(db, camp.id, "ultima_importacao_elencos", 20))) await pular("elencos", "Já importados nas últimas 20 horas");
  else {
    try {
      const r = await comLog(db, camp.id, "elencos", reserva, () => importarElencos(camp.id), (r) => {
        const mudancas = "novosIds" in r ? `, ${r.novosIds.length} reforços (${r.precificados} com preço), ${r.saidas} saídas${"voltaram" in r && r.voltaram ? `, ${r.voltaram} voltaram` : ""}` : "";
        return { resumo: `${r.jogadores} atletas de ${r.clubes} clubes${mudancas}`, fonte: r.fonte };
      });
      elencos = {
        clubes: r.clubes,
        jogadores: r.jogadores,
        ...("novosIds" in r ? { reforcos: r.novosIds.length, precificados: r.precificados, saidas: r.saidas } : {}),
      };
    } catch (e) {
      await liberar(db, camp.id, "ultima_importacao_elencos", 20);
      throw e;
    }
  }

  // prováveis da próxima rodada: a cada 6 horas, quando já há atletas
  let provaveis = null;
  const descreverProvaveis = (r: Awaited<ReturnType<typeof atualizarProvaveis>>) =>
    r.rodada === null
      ? { resultado: "pulada" as const, resumo: "Sem próxima rodada", fonte: null }
      : {
          fonte: r.fonte,
          resumo: `Rodada ${r.rodada}: ${r.provaveis} prováveis, ${r.duvidas} dúvidas, ${r.fora} fora, ${r.suspensos} suspensos, notícias de ${r.clubesComNoticia} clubes`,
        };
  if (real) {
    if (!(await temAtletas(db, camp.id))) await pular("provaveis", "Ainda sem atletas");
    else if (!(await reservar(db, camp.id, "ultima_provaveis", 6))) await pular("provaveis", "Já atualizados nas últimas 6 horas");
    else {
      try {
        provaveis = await comLog(db, camp.id, "provaveis", "Gemini + ESPN", () => atualizarProvaveis(camp.id), descreverProvaveis);
      } catch (e) {
        await liberar(db, camp.id, "ultima_provaveis", 6);
        provaveis = { erro: (e as Error).message };
      }
    }
  } else if (params.get("provaveis") && !(await provaveisRecentes(camp.id, 6))) {
    provaveis = await comLog(db, camp.id, "provaveis", "Gemini + ESPN", () => atualizarProvaveis(camp.id), descreverProvaveis);
  } else {
    await pular("provaveis", "Modo de teste: prováveis pela tela de testes");
  }

  let fotos = null;
  const ultimaFoto = camp.ultima_atualizacao_fotos ? new Date(camp.ultima_atualizacao_fotos).getTime() : 0;
  // vale também no modo de teste: os atletas são os reais, só a rodada é reprise
  if (params.get("fotos") || elencos || Date.now() - ultimaFoto > 20 * HORA) {
    // foto é enfeite: se falhar, o resto da sincronização vale igual
    try {
      fotos = await comLog(db, camp.id, "fotos", null, () => atualizarFotos(camp.id, Boolean(params.get("fotos"))), (r) => ({
        resumo: resumoFotos(r),
        fonte: fontesFotos(r),
      }));
    } catch (e) {
      fotos = { erro: (e as Error).message };
    }
  } else {
    await pular("fotos", "Já atualizadas nas últimas 20 horas");
    // técnico ainda sem nome (ex.: o limite do dia da API-Football acabou): tenta de novo 1 vez por hora,
    // sem esperar a próxima atualização das fotos
    if (new Date().getMinutes() < 5) {
      const { count } = await db
        .from("jogadores")
        .select("id", { count: "exact", head: true })
        .eq("campeonato_id", camp.id)
        .eq("ativo", true)
        .eq("posicao", "TEC")
        .ilike("nome", "Técnico d%");
      if (count) {
        try {
          await comLog(db, camp.id, "fotos", "técnicos", () => nomearTecnicos(db, camp), (r) => ({
            resultado: r.nomeados || r.vagos || !r.erros.length ? ("sucesso" as const) : ("erro" as const),
            resumo:
              `Técnicos: ${r.comNome} de ${r.total} com nome` +
              (r.nomeados ? ` (${r.nomeados} atualizados)` : "") +
              (r.vagos ? `, ${r.vagos} clubes ficaram sem técnico` : "") +
              (r.erros.length ? `; falhou ${r.erros.slice(0, 3).join("; ")}` : ""),
          }));
        } catch {
          // já ficou no log; a sincronização segue
        }
      }
    }
  }
  // fotos da API-Football vão para o nosso Storage aos poucos (o servidor de imagens dela limita o navegador)
  let copia = null;
  try {
    copia = await comLog(db, camp.id, "fotos", "API-Football", () => copiarFotos(camp.id), (r) =>
      r.pendentes === 0
        ? null
        : {
            resultado: r.parou && !r.copiadas ? ("erro" as const) : ("sucesso" as const),
            resumo:
              `${r.copiadas} fotos copiadas para o nosso Storage` +
              (r.semFoto ? `, ${r.semFoto} não existiam mais` : "") +
              (r.parou ? `; parou: ${r.parou}` : ""),
          },
    );
  } catch (e) {
    copia = { erro: (e as Error).message };
  }
  return { calendario, scouts, elencos, provaveis, fotos, copia };
}

/** Fontes das fotos nesta execução: a do campeonato e as que trouxeram foto nova (API-Football, ESPN). */
function fontesFotos(r: Awaited<ReturnType<typeof atualizarFotos>>) {
  const fontes = [r.fonte, r.daApiFootball || r.erroFonte?.includes("API-Football") ? "API-Football" : null, r.daEspn ? "ESPN" : null].filter(Boolean);
  return [...new Set(fontes)].join(" + ") || "ESPN";
}

type Marca = "ultima_importacao_elencos" | "ultima_provaveis";

/**
 * Reserva a vez de uma tarefa demorada: grava "agora" na marca só se a última foi há mais de `horas`.
 * Duas chamadas ao mesmo tempo (a tarefa roda a cada 5 minutos) não fazem o mesmo trabalho duas vezes.
 */
async function reservar(db: ReturnType<typeof createAdminClient>, campeonatoId: number, marca: Marca, horas: number) {
  const limite = new Date(Date.now() - horas * HORA).toISOString();
  const { data, error } = await db
    .from("campeonatos")
    .update({ [marca]: new Date().toISOString() })
    .eq("id", campeonatoId)
    .or(`${marca}.is.null,${marca}.lt.${limite}`)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/** Deu erro: tenta de novo em 1 hora, em vez de esperar o intervalo inteiro. */
async function liberar(db: ReturnType<typeof createAdminClient>, campeonatoId: number, marca: Marca, horas: number) {
  const daquiUmaHora = new Date(Date.now() - (horas - 1) * HORA).toISOString();
  await db.from("campeonatos").update({ [marca]: daquiUmaHora }).eq("id", campeonatoId);
}

async function temAtletas(db: ReturnType<typeof createAdminClient>, campeonatoId: number) {
  const { count } = await db
    .from("jogadores")
    .select("id", { count: "exact", head: true })
    .eq("campeonato_id", campeonatoId)
    .eq("ativo", true);
  return (count ?? 0) > 0;
}

const HORA = 3600_000;

/** Tem jogo da rodada começando, rolando ou recém-terminado, ou a rodada já acabou e falta pontuar? */
async function temJogoAgora(db: ReturnType<typeof createAdminClient>, campeonatoId: number, rodada: number) {
  const { data: jogos } = await db
    .from("partidas")
    .select("data_hora, status")
    .eq("campeonato_id", campeonatoId)
    .eq("rodada", rodada);
  const agora = Date.now();
  const validos = (jogos ?? []).filter((j) => j.data_hora && !["POSTPONED", "CANCELLED", "SUSPENDED"].includes(j.status));
  if (!validos.length) return false;
  const inicio = (j: { data_hora: string }) => new Date(j.data_hora).getTime();
  // começou há até 4 horas (jogo + atraso dos números) ou começa nos próximos 10 minutos
  if (validos.some((j) => inicio(j) <= agora + 10 * 60_000 && inicio(j) >= agora - 4 * HORA)) return true;
  // todos já começaram há mais de 4 horas: a rodada acabou e espera os scouts para pontuar
  return validos.every((j) => inicio(j) < agora - 4 * HORA);
}
