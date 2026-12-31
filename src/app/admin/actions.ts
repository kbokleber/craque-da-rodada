"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import { jogosDesde, mesmoTecnico } from "@/lib/tecnicos";

export type Resultado = { ok: boolean; mensagem: string } | null;

const ok = (mensagem: string): Resultado => ({ ok: true, mensagem });
const erro = (mensagem: string): Resultado => ({ ok: false, mensagem });

function num(v: FormDataEntryValue | null) {
  return Number(String(v ?? "").replace(",", "."));
}

// ---------------------------------------------------------------- Liga

export async function salvarConfiguracao(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const patrimonio = num(form.get("patrimonio_inicial"));
  if (!(patrimonio > 0)) return erro("Confira os valores.");

  const { error } = await supabase
    .from("configuracao")
    .update({
      patrimonio_inicial: patrimonio,
      af_limite_diario: Math.max(0, Math.min(100, Math.round(num(form.get("af_limite_diario")) || 0))),
      preco_inicial: Math.max(1, num(form.get("preco_inicial")) || 5),
    })
    .eq("id", 1);
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok("Configuração salva.");
}

export async function salvarRegrasTexto(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase
    .from("configuracao")
    .update({ regras_texto: String(form.get("regras_texto") ?? "").trim() })
    .eq("id", 1);
  if (error) return erro(error.message);
  revalidatePath("/regras");
  return ok("Regras salvas.");
}

export async function salvarRegras(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const linhas = [...form.entries()]
    .filter(([k]) => k.startsWith("regra_"))
    .map(([k, v]) => ({ sigla: k.slice(6), pontos: num(v) }));
  for (const l of linhas) {
    if (Number.isNaN(l.pontos)) return erro(`Valor inválido em ${l.sigla}.`);
    const { error } = await supabase.from("regras_pontuacao").update({ pontos: l.pontos }).eq("sigla", l.sigla);
    if (error) return erro(error.message);
  }
  return ok("Pontuação salva.");
}

// ---------------------------------------------------------------- Membros

export async function definirAdmin(usuarioId: string, admin: boolean) {
  const { supabase, perfil } = await exigirAdmin();
  if (usuarioId === perfil.id) return; // ninguém tira o próprio acesso por engano
  await supabase.from("perfis").update({ is_admin: admin }).eq("id", usuarioId);
  revalidatePath("/admin/membros");
}

/**
 * PRO é mensal: libera (ou renova) por 1 mês. Quem ainda está em dia ganha 1 mês a partir do vencimento;
 * quem não é PRO ganha 1 mês a partir de agora. Por enquanto o admin libera; a cobrança vem depois.
 */
export async function liberarProUmMes(usuarioId: string) {
  const { supabase } = await exigirAdmin();
  const { data } = await supabase.from("perfis").select("pro_ate").eq("id", usuarioId).single();
  const atual = data?.pro_ate ? new Date(data.pro_ate) : null;
  const base = atual && atual.getTime() > Date.now() ? atual : new Date();
  const ate = new Date(base);
  ate.setMonth(ate.getMonth() + 1);
  await supabase.from("perfis").update({ pro: true, pro_ate: ate.toISOString() }).eq("id", usuarioId);
  revalidatePath("/admin/membros");
}

export async function removerPro(usuarioId: string) {
  const { supabase } = await exigirAdmin();
  await supabase.from("perfis").update({ pro: false, pro_ate: null }).eq("id", usuarioId);
  revalidatePath("/admin/membros");
}

export async function removerMembro(usuarioId: string) {
  const { supabase, perfil } = await exigirAdmin();
  if (usuarioId === perfil.id) return;
  await supabase.from("perfis").delete().eq("id", usuarioId);
  revalidatePath("/admin/membros");
}

// ---------------------------------------------------------------- Rodadas

export async function abrirRodada(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  const numero = num(form.get("numero"));
  const fecha = String(form.get("fecha_em") ?? "");
  if (!Number.isInteger(numero) || numero < 1 || numero > 38) return erro("Rodada deve ser de 1 a 38.");
  // o campo datetime-local vem sem fuso: tratamos como horário de Brasília
  const fechaEm = fecha ? new Date(`${fecha}:00-03:00`).toISOString() : null;

  const { error } = await supabase.rpc("abrir_rodada", { p_numero: numero, p_fecha_em: fechaEm, p_campeonato: camp });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Mercado da rodada ${numero} aberto.`);
}

export async function fecharRodada(numero: number) {
  const { supabase, camp } = await exigirAdmin();
  await supabase.rpc("fechar_rodada", { p_numero: numero, p_campeonato: camp });
  revalidatePath("/", "layout");
}

/** Quantos jogadores de linha (não técnicos) têm scouts na rodada. */
async function scoutsDaRodada(supabase: Awaited<ReturnType<typeof exigirAdmin>>["supabase"], camp: number, numero: number) {
  const { count } = await supabase
    .from("scouts")
    .select("jogador_id, jogadores!inner(posicao)", { count: "exact", head: true })
    .eq("campeonato_id", camp)
    .eq("rodada", numero)
    .neq("jogadores.posicao", "TEC");
  return count ?? 0;
}

export async function pontuarRodada(numero: number): Promise<Resultado> {
  const { supabase, camp, campeonato } = await exigirAdmin();
  // nunca pontua uma rodada sem scouts: tenta buscar na ESPN antes e, se não vier nada, não pontua
  if ((await scoutsDaRodada(supabase, camp, numero)) === 0) {
    try {
      const { buscarScoutsRodada } = await import("@/lib/fontes");
      await buscarScoutsRodada(camp, numero);
    } catch (e) {
      console.warn("[pontuar] não consegui buscar os scouts:", (e as Error).message);
    }
    if ((await scoutsDaRodada(supabase, camp, numero)) === 0) {
      return erro(
        campeonato?.modo_teste
          ? `A rodada ${numero} não tem scouts. No modo de teste, use "Simular próxima rodada" na tela de testes: ele revela os placares, busca os scouts reais e pontua.`
          : `A rodada ${numero} ainda não tem scouts. Busque os scouts (ou espere os jogos terminarem) antes de pontuar.`,
      );
    }
  }
  const { error } = await supabase.rpc("pontuar_rodada", { p_numero: numero, p_campeonato: camp });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Rodada ${numero} pontuada.`);
}

// ---------------------------------------------------------------- Fontes de dados (ESPN, API-Football)

export async function buscarScoutsApi(rodada: number): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { buscarScoutsRodada } = await import("@/lib/fontes");
    const r = await buscarScoutsRodada(camp, rodada);
    const { createAdminClient } = await import("@/lib/supabase/admin");
    await createAdminClient().rpc("atualizar_parciais", { p_numero: rodada, p_campeonato: camp });
    revalidatePath("/admin/scouts");
    if (r.jogos === 0 && r.jogadores === 0) return ok("Nenhum jogo desta rodada começou ainda.");
    if (r.jogos === 0) return ok(`Parciais de ${r.jogadores} jogadores dos jogos em andamento (fonte: ${r.fonte}).`);
    return ok(
      `Scouts de ${r.jogadores} jogadores em ${r.jogos} jogo(s) (fonte: ${r.fonte}).` +
        (r.pendentes ? ` ${r.pendentes} jogo(s) ainda não terminaram.` : ""),
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function atualizarProvaveisAdmin(): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { atualizarProvaveis } = await import("@/lib/provaveis");
    const r = await atualizarProvaveis(camp);
    revalidatePath("/escalar");
    if (!r.rodada) return ok("Não há rodada aberta ou planejada.");
    return ok(
      `Rodada ${r.rodada}: ${r.provaveis} prováveis, ${r.duvidas} dúvidas, ${r.fora} fora e ${r.suspensos} suspensos. ` +
        `Notícias encontradas para ${r.clubesComNoticia} clube(s).` +
        (r.avisos.length ? ` Avisos: ${r.avisos.slice(0, 3).join(" | ")}` : ""),
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function definirPrecosIniciaisAdmin(): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { definirPrecosIniciais } = await import("@/lib/precos");
    const r = await definirPrecosIniciais(camp);
    revalidatePath("/admin/jogadores");
    revalidatePath("/escalar");
    return ok(
      `Preços de ${r.jogadores} atletas pela temporada ${r.temporadaBase}: ${r.comHistorico} pelo desempenho, ` +
        `${r.pelaIa} pela relevância (IA), o resto pela média da posição. ` +
        `De F$ ${r.menor.toFixed(2)} a F$ ${r.maior.toFixed(2)} (mediana F$ ${r.mediana.toFixed(2)}).` +
        (r.tecnicos?.tecnicos
          ? ` Técnicos pela força do elenco: de F$ ${r.tecnicos.menor.toFixed(2)} a F$ ${r.tecnicos.maior.toFixed(2)}.`
          : "") +
        (r.avisos.length ? ` IA indisponível: ${r.avisos[0]}` : ""),
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function importarElencosApi(): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { importarElencos } = await import("@/lib/fontes");
    const r = await importarElencos(camp);
    revalidatePath("/admin/jogadores");
    return ok(
      `${r.jogadores} jogadores de ${r.clubes} clube(s) importados (fonte: ${r.fonte}).` +
        ("novosIds" in r ? ` ${r.novosIds.length} novo(s) com preço pela fórmula; ${r.saidas} saíram do mercado.` : ""),
    );
  } catch (e) {
    return erro(`${(e as Error).message} O que já foi importado ficou salvo; rode de novo para continuar.`);
  }
}

/** Técnico conferido à mão: nome e estreia dele no campeonato. Os jogos são contados a partir dessa data. */
export async function salvarTecnico(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, camp, campeonato } = await exigirAdmin();
  const id = num(form.get("id"));
  const nome = String(form.get("nome") ?? "").trim();
  const desde = String(form.get("desde") ?? "");
  if (!nome) return erro("Informe o nome do técnico.");
  if (desde && !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return erro("Data inválida.");

  const { data: t } = await supabase
    .from("jogadores")
    .select("nome, clube_id, tecnico_desde, jogos")
    .eq("id", id)
    .eq("campeonato_id", camp)
    .eq("posicao", "TEC")
    .single();
  if (!t) return erro("Técnico não encontrado.");

  let jogos = desde && desde === t.tecnico_desde ? (t.jogos as number) : 0;
  if (desde && desde !== t.tecnico_desde) {
    const { data: partidas, error } = await supabase
      .from("partidas")
      .select("data_hora")
      .eq("campeonato_id", camp)
      .eq("status", "FINISHED")
      .or(`mandante_id.eq.${t.clube_id},visitante_id.eq.${t.clube_id}`);
    if (error) return erro(error.message);
    jogos = jogosDesde((partidas ?? []).flatMap((p) => (p.data_hora ? [p.data_hora as string] : [])), desde);
  }
  const outro = !mesmoTecnico(nome, t.nome);
  const { error } = await supabase
    .from("jogadores")
    .update({ nome, tecnico_desde: desde || null, jogos, ...(outro ? { tecnico_ignorar: t.nome, foto_url: null } : {}) })
    .eq("id", id);
  if (error) return erro(error.message);
  revalidatePath("/admin/jogadores");
  revalidatePath("/escalar");
  return ok(
    !desde
      ? "Técnico salvo. Sem a data, o mercado não mostra jogos nem média."
      : `Técnico salvo com ${jogos} jogo(s).` +
          (campeonato?.modo_teste ? " No modo de teste, importe os elencos para contar a temporada inteira." : ""),
  );
}

export async function atualizarFotosAdmin(): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { atualizarFotos, resumoFotos } = await import("@/lib/fotos");
    // pedido pelo admin: procura de novo também quem foi conferido nesta semana
    const r = await atualizarFotos(camp, true);
    revalidatePath("/escalar");
    return (r.erroFonte ? erro : ok)(resumoFotos(r) + ".");
  } catch (e) {
    return erro((e as Error).message);
  }
}

// ---------------------------------------------------------------- Calendário

export async function sincronizarAgora(): Promise<Resultado> {
  const { camp } = await exigirAdmin();
  try {
    const { sincronizarCalendario } = await import("@/lib/sincronizar");
    const { lerCampeonato } = await import("@/lib/campeonato");
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const r = await sincronizarCalendario(await lerCampeonato(createAdminClient(), camp), true);
    if ("modoTeste" in r) return ok("Modo de teste ligado: o calendário real não é sincronizado.");
    revalidatePath("/", "layout");
    return ok(`Calendário atualizado: ${r.partidas} jogos de ${r.clubes} clubes.`);
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function salvarCalendario(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  const temporada = num(form.get("temporada"));
  const minutos = num(form.get("fechar_minutos_antes"));
  if (!Number.isInteger(temporada) || !Number.isInteger(minutos) || minutos < 0) return erro("Confira os valores.");
  // temporada e abertura automática são do campeonato; o prazo antes do 1º jogo vale para todos
  const { error } = await supabase
    .from("campeonatos")
    .update({ temporada, abrir_automatico: form.get("abrir_automatico") === "on" })
    .eq("id", camp);
  if (error) return erro(error.message);
  const { error: e2 } = await supabase.from("configuracao").update({ fechar_minutos_antes: minutos }).eq("id", 1);
  if (e2) return erro(e2.message);
  return ok("Salvo. Clique em sincronizar para recalcular os prazos.");
}

// ---------------------------------------------------------------- Modo de teste

export async function testeGerarFicticio(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  const n = Math.min(38, Math.max(1, Math.round(num(form.get("rodadas")) || 5)));
  const { error } = await supabase.rpc("teste_gerar", { p_rodadas: n, p_campeonato: camp });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Temporada de teste criada com ${n} rodadas. A rodada 1 está aberta: vá escalar!`);
}

export async function testeReprise(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  const de = Math.round(num(form.get("de")));
  const ate = Math.round(num(form.get("ate")));
  const temporada = Math.round(num(form.get("temporada"))) || undefined;
  if (!(de >= 1 && ate <= 38 && de <= ate)) return erro("Escolha rodadas entre 1 e 38.");
  try {
    const { prepararReprise } = await import("@/lib/teste");
    const r = await prepararReprise(supabase, camp, de, ate, temporada);
    revalidatePath("/", "layout");
    return ok(
      `Reprise ${r.temporada} pronta: ${r.jogos} jogos reais das rodadas ${r.rodadas.join(", ")} (${r.clubes} clubes, elencos ${r.elencos}). ` +
        `A rodada ${r.rodadas[0]} está aberta: vá escalar!`,
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function testeSimular(): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  try {
    const { simularProximaRodada } = await import("@/lib/teste");
    const r = await simularProximaRodada(supabase, camp);
    revalidatePath("/", "layout");
    return ok(
      `Rodada ${r.rodada} jogada e pontuada (${r.scoutsReais ? "scouts reais da API" : "scouts sorteados"}). ` +
        "Se houver próxima, o mercado dela já abriu.",
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function testeLimpar(): Promise<Resultado> {
  const { supabase, camp } = await exigirAdmin();
  const { error } = await supabase.rpc("teste_limpar", { p_campeonato: camp });
  if (error) return erro(error.message);
  await supabase.from("campeonatos").update({ temporada_teste: null }).eq("id", camp);
  revalidatePath("/", "layout");
  return ok("Dados de teste deste campeonato apagados. Usuários, ligas, configurações, regras e os outros campeonatos continuam.");
}
