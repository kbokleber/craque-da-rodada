"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import { POSICOES, type Posicao } from "@/lib/futebol";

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

// ---------------------------------------------------------------- Ligas

function dadosLiga(form: FormData) {
  const taxa = num(form.get("taxa_inscricao"));
  return {
    nome: String(form.get("nome") ?? "").trim().slice(0, 60),
    taxa_inscricao: taxa >= 0 ? taxa : NaN,
    chave_pix: String(form.get("chave_pix") ?? "").trim(),
    instrucoes_pagamento: String(form.get("instrucoes_pagamento") ?? "").trim(),
  };
}

export async function criarLiga(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const dados = dadosLiga(form);
  if (!dados.nome || Number.isNaN(dados.taxa_inscricao)) return erro("Dê um nome e confira a taxa.");
  const { error } = await supabase.from("ligas").insert(dados);
  if (error) return erro(error.message);
  revalidatePath("/admin/ligas");
  return ok(`Liga "${dados.nome}" criada. Abra ela abaixo para pegar o link de convite.`);
}

export async function salvarLiga(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const id = num(form.get("id"));
  const dados = dadosLiga(form);
  if (!dados.nome || Number.isNaN(dados.taxa_inscricao)) return erro("Dê um nome e confira a taxa.");
  const { error } = await supabase.from("ligas").update(dados).eq("id", id);
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok("Liga salva.");
}

export async function excluirLiga(ligaId: number): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.from("ligas").delete().eq("id", ligaId);
  if (error) return erro(error.message);
  revalidatePath("/admin/ligas");
  return ok("Liga excluída. Os times das pessoas continuam.");
}

export async function gerarNovoConvite(ligaId: number) {
  const { supabase } = await exigirAdmin();
  await supabase.rpc("gerar_novo_convite", { p_liga: ligaId });
  revalidatePath(`/admin/ligas/${ligaId}`);
}

export async function marcarPagamento(ligaId: number, usuarioId: string, pago: boolean) {
  const { supabase } = await exigirAdmin();
  await supabase
    .from("liga_membros")
    .update({ inscricao_paga: pago, inscricao_paga_em: pago ? new Date().toISOString() : null })
    .eq("liga_id", ligaId)
    .eq("usuario_id", usuarioId);
  revalidatePath(`/admin/ligas/${ligaId}`);
  revalidatePath("/admin/ligas");
}

export async function removerDaLiga(ligaId: number, usuarioId: string) {
  const { supabase } = await exigirAdmin();
  await supabase.from("liga_membros").delete().eq("liga_id", ligaId).eq("usuario_id", usuarioId);
  revalidatePath(`/admin/ligas/${ligaId}`);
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
  const { supabase } = await exigirAdmin();
  const numero = num(form.get("numero"));
  const fecha = String(form.get("fecha_em") ?? "");
  if (!Number.isInteger(numero) || numero < 1 || numero > 38) return erro("Rodada deve ser de 1 a 38.");
  // o campo datetime-local vem sem fuso: tratamos como horário de Brasília
  const fechaEm = fecha ? new Date(`${fecha}:00-03:00`).toISOString() : null;

  const { error } = await supabase.rpc("abrir_rodada", { p_numero: numero, p_fecha_em: fechaEm });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Mercado da rodada ${numero} aberto.`);
}

export async function fecharRodada(numero: number) {
  const { supabase } = await exigirAdmin();
  await supabase.rpc("fechar_rodada", { p_numero: numero });
  revalidatePath("/", "layout");
}

/** Quantos jogadores de linha (não técnicos) têm scouts na rodada. */
async function scoutsDaRodada(supabase: Awaited<ReturnType<typeof exigirAdmin>>["supabase"], numero: number) {
  const { count } = await supabase
    .from("scouts")
    .select("jogador_id, jogadores!inner(posicao)", { count: "exact", head: true })
    .eq("rodada", numero)
    .neq("jogadores.posicao", "TEC");
  return count ?? 0;
}

export async function pontuarRodada(numero: number): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  // nunca pontua uma rodada sem scouts: tenta buscar na ESPN antes e, se não vier nada, não pontua
  if ((await scoutsDaRodada(supabase, numero)) === 0) {
    try {
      const { buscarScoutsRodada } = await import("@/lib/fontes");
      await buscarScoutsRodada(numero);
    } catch (e) {
      console.warn("[pontuar] não consegui buscar os scouts:", (e as Error).message);
    }
    if ((await scoutsDaRodada(supabase, numero)) === 0) {
      const { data: cfg } = await supabase.from("configuracao").select("modo_teste").eq("id", 1).single();
      return erro(
        cfg?.modo_teste
          ? `A rodada ${numero} não tem scouts. No modo de teste, use "Simular próxima rodada" na tela de testes: ele revela os placares, busca os scouts reais e pontua.`
          : `A rodada ${numero} ainda não tem scouts. Busque os scouts (ou espere os jogos terminarem) antes de pontuar.`,
      );
    }
  }
  const { error } = await supabase.rpc("pontuar_rodada", { p_numero: numero });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Rodada ${numero} pontuada.`);
}

// ---------------------------------------------------------------- Jogadores

/**
 * Importa jogadores colados no formato (uma linha por jogador):
 *   Nome;Clube;SIGLA;POSICAO;PRECO
 * O clube é criado se ainda não existir. Jogador repetido (mesmo nome e clube) tem posição e preço atualizados.
 */
export async function importarJogadores(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const texto = String(form.get("csv") ?? "");
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.toLowerCase().startsWith("nome;"));

  const registros: { nome: string; clube: string; sigla: string; posicao: Posicao; preco: number }[] = [];
  for (const [i, linha] of linhas.entries()) {
    const [nome, clube, sigla, pos, preco] = linha.split(/[;\t]/).map((x) => x?.trim());
    const posicao = pos?.toUpperCase() as Posicao;
    const valor = num(preco ?? "");
    if (!nome || !clube || !sigla || !POSICOES.includes(posicao) || !(valor >= 1)) {
      return erro(`Linha ${i + 1} inválida: "${linha}". Use Nome;Clube;SIGLA;POSICAO;PRECO`);
    }
    registros.push({ nome, clube, sigla: sigla.toUpperCase(), posicao, preco: valor });
  }
  if (registros.length === 0) return erro("Cole pelo menos uma linha.");

  const clubesUnicos = [...new Map(registros.map((r) => [r.clube, { nome: r.clube, sigla: r.sigla }])).values()];
  const { error: e1 } = await supabase.from("clubes").upsert(clubesUnicos, { onConflict: "nome", ignoreDuplicates: true });
  if (e1) return erro(e1.message);

  const { data: clubes } = await supabase.from("clubes").select("id, nome");
  const idClube = new Map((clubes ?? []).map((c) => [c.nome, c.id]));

  const { error: e2 } = await supabase.from("jogadores").upsert(
    registros.map((r) => ({
      nome: r.nome,
      clube_id: idClube.get(r.clube),
      posicao: r.posicao,
      preco: r.preco,
      ativo: true,
    })),
    { onConflict: "nome,clube_id" },
  );
  if (e2) return erro(e2.message);

  revalidatePath("/admin/jogadores");
  return ok(`${registros.length} jogador(es) importado(s).`);
}

export async function salvarClube(id: number, cor: string) {
  const { supabase } = await exigirAdmin();
  await supabase.from("clubes").update({ cor }).eq("id", id);
  revalidatePath("/admin/jogadores");
}

export async function alternarJogador(id: number, ativo: boolean) {
  const { supabase } = await exigirAdmin();
  await supabase.from("jogadores").update({ ativo }).eq("id", id);
  revalidatePath("/admin/jogadores");
}

// ---------------------------------------------------------------- Scouts

export async function salvarScouts(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const rodada = num(form.get("rodada"));
  if (!Number.isInteger(rodada)) return erro("Rodada inválida.");

  // campos no formato s_<jogadorId>_<SIGLA>; campo vazio conta como 0
  const digitado = new Map<number, Record<string, number>>();
  const jogaram = new Set(form.getAll("jogou").map((v) => Number(v)));
  for (const [chave, valor] of form.entries()) {
    const m = /^s_(\d+)_([A-Z]+)$/.exec(chave);
    if (!m) continue;
    const id = Number(m[1]);
    if (!digitado.has(id)) digitado.set(id, {});
    digitado.get(id)![m[2]] = num(valor) || 0;
  }
  const ids = [...digitado.keys()];
  if (ids.length === 0) return erro("Nada para salvar.");

  const { data: atuais } = await supabase.from("scouts").select("jogador_id, api").eq("rodada", rodada).in("jogador_id", ids);
  const apiPor = new Map((atuais ?? []).map((s) => [s.jogador_id, (s.api ?? {}) as Record<string, number>]));

  const salvar: { rodada: number; jogador_id: number; manuais: Record<string, number> }[] = [];
  const apagar: number[] = [];
  for (const [id, valores] of digitado) {
    const api = apiPor.get(id) ?? {};
    // só vira "manual" o que for diferente do que a API trouxe
    const manuais = Object.fromEntries(Object.entries(valores).filter(([sigla, v]) => v !== (api[sigla] ?? 0)));
    const temAlgo = jogaram.has(id) || Object.keys(api).length > 0 || Object.values(valores).some((v) => v);
    if (temAlgo) salvar.push({ rodada, jogador_id: id, manuais });
    else if (apiPor.has(id)) apagar.push(id);
  }

  if (salvar.length) {
    const { error } = await supabase.from("scouts").upsert(salvar, { onConflict: "rodada,jogador_id" });
    if (error) return erro(error.message);
  }
  if (apagar.length) await supabase.from("scouts").delete().eq("rodada", rodada).in("jogador_id", apagar);

  revalidatePath("/admin/scouts");
  return ok(`Scouts de ${salvar.length} jogador(es) salvos.`);
}

// ---------------------------------------------------------------- Fontes de dados (ESPN, API-Football)

export async function buscarScoutsApi(rodada: number): Promise<Resultado> {
  await exigirAdmin();
  try {
    const { buscarScoutsRodada } = await import("@/lib/fontes");
    const r = await buscarScoutsRodada(rodada);
    const { createAdminClient } = await import("@/lib/supabase/admin");
    await createAdminClient().rpc("atualizar_parciais", { p_numero: rodada });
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
  await exigirAdmin();
  try {
    const { atualizarProvaveis } = await import("@/lib/provaveis");
    const r = await atualizarProvaveis();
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
  await exigirAdmin();
  try {
    const { definirPrecosIniciais } = await import("@/lib/precos");
    const r = await definirPrecosIniciais();
    revalidatePath("/admin/jogadores");
    revalidatePath("/escalar");
    return ok(
      `Preços de ${r.jogadores} atletas pela temporada ${r.temporadaBase}: ${r.comHistorico} pelo desempenho, ` +
        `${r.pelaIa} pela relevância (IA), o resto pela média da posição. ` +
        `De F$ ${r.menor.toFixed(2)} a F$ ${r.maior.toFixed(2)} (mediana F$ ${r.mediana.toFixed(2)}).` +
        (r.avisos.length ? ` IA indisponível: ${r.avisos[0]}` : ""),
    );
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function importarElencosApi(): Promise<Resultado> {
  await exigirAdmin();
  try {
    const { importarElencos } = await import("@/lib/fontes");
    const r = await importarElencos();
    revalidatePath("/admin/jogadores");
    return ok(
      `${r.jogadores} jogadores de ${r.clubes} clube(s) importados (fonte: ${r.fonte}).` +
        ("novosIds" in r ? ` ${r.novosIds.length} novo(s) com preço pela fórmula; ${r.saidas} saíram do mercado.` : "") +
        " Confira as posições: lateral e zagueiro às vezes se confundem.",
    );
  } catch (e) {
    return erro(`${(e as Error).message} O que já foi importado ficou salvo; rode de novo para continuar.`);
  }
}

export async function editarJogador(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const id = num(form.get("id"));
  const posicao = String(form.get("posicao")) as Posicao;
  const preco = num(form.get("preco"));
  const forcar_mercado = form.get("forcar_mercado") === "on";
  if (!POSICOES.includes(posicao) || !(preco >= 1)) return erro("Confira posição e preço (mínimo 1).");
  const { error } = await supabase.from("jogadores").update({ posicao, preco, forcar_mercado }).eq("id", id);
  if (error) return erro(error.message);
  revalidatePath("/admin/jogadores");
  return ok("Salvo.");
}
// ---------------------------------------------------------------- Calendário

export async function sincronizarAgora(): Promise<Resultado> {
  await exigirAdmin();
  try {
    const { sincronizarCalendario } = await import("@/lib/sincronizar");
    const r = await sincronizarCalendario();
    revalidatePath("/", "layout");
    return ok(`Calendário atualizado: ${r.partidas} jogos de ${r.clubes} clubes.`);
  } catch (e) {
    return erro((e as Error).message);
  }
}

export async function salvarCalendario(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const temporada = num(form.get("temporada"));
  const minutos = num(form.get("fechar_minutos_antes"));
  if (!Number.isInteger(temporada) || !Number.isInteger(minutos) || minutos < 0) return erro("Confira os valores.");
  const { error } = await supabase
    .from("configuracao")
    .update({ temporada, fechar_minutos_antes: minutos, abrir_automatico: form.get("abrir_automatico") === "on" })
    .eq("id", 1);
  if (error) return erro(error.message);
  return ok("Salvo. Clique em sincronizar para recalcular os prazos.");
}

// ---------------------------------------------------------------- Modo de teste

export async function testeGerarFicticio(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const n = Math.min(38, Math.max(1, Math.round(num(form.get("rodadas")) || 5)));
  const { error } = await supabase.rpc("teste_gerar", { p_rodadas: n });
  if (error) return erro(error.message);
  revalidatePath("/", "layout");
  return ok(`Temporada de teste criada com ${n} rodadas. A rodada 1 está aberta: vá escalar!`);
}

export async function testeReprise(_: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await exigirAdmin();
  const de = Math.round(num(form.get("de")));
  const ate = Math.round(num(form.get("ate")));
  const temporada = Math.round(num(form.get("temporada"))) || undefined;
  if (!(de >= 1 && ate <= 38 && de <= ate)) return erro("Escolha rodadas entre 1 e 38.");
  try {
    const { prepararReprise } = await import("@/lib/teste");
    const r = await prepararReprise(supabase, de, ate, temporada);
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
  const { supabase } = await exigirAdmin();
  try {
    const { simularProximaRodada } = await import("@/lib/teste");
    const r = await simularProximaRodada(supabase);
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
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.rpc("teste_limpar");
  if (error) return erro(error.message);
  await supabase.from("configuracao").update({ temporada_teste: null }).eq("id", 1);
  revalidatePath("/", "layout");
  return ok("Dados de teste apagados. Usuários, configurações e regras continuam.");
}
