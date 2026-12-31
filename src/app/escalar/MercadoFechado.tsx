import { Suspense } from "react";
import { FaixaPatrocinadores } from "@/components/FaixaPatrocinadores";
import Link from "next/link";
import { exigirMembro } from "@/lib/sessao";
import { CAMISA_PADRAO, quemPontua, type Clube, type Jogador } from "@/lib/futebol";
import { parcialDoTime, type MembroEscalado } from "@/lib/parciais";
import { BotaoPro } from "@/components/BotaoPro";
import { AtualizarSozinho } from "@/components/AtualizarSozinho";
import { Escalador } from "./Escalador";

/**
 * Mercado fechado: mostra o time escalado na rodada em andamento (ou na última que fechou),
 * só para ver. Nada pode ser alterado aqui; o banco também recusa salvar fora da rodada aberta.
 */
export async function MercadoFechado() {
  const { supabase, perfil, camp, campeonato } = await exigirMembro();

  const aviso = (texto: string) => (
    <div className="cartao text-center">
      <h1 className="text-xl font-bold">Mercado fechado</h1>
      <p className="mt-2 text-sm opacity-80">{texto}</p>
    </div>
  );

  const { data: rodada } = await supabase
    .from("rodadas")
    .select("numero, status")
    .eq("campeonato_id", camp)
    .in("status", ["fechada", "pontuada"])
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle<{ numero: number; status: "fechada" | "pontuada" }>();

  const proxima = "Assim que o admin abrir a próxima rodada você consegue escalar.";
  const faixa = (
    <Suspense fallback={null}>
      <FaixaPatrocinadores campeonatoId={camp} />
    </Suspense>
  );

  if (!rodada)
    return (
      <div className="mt-6 space-y-4">
        {aviso(proxima)}
        <BotaoPro pro={!!perfil.pro} className="w-full py-2.5" />
        {faixa}
      </div>
    );
  const pontuada = rodada.status === "pontuada";

  const [{ data: escalacao }, { data: clubes }, { data: scoutsData }] = await Promise.all([
    supabase
      .from("escalacoes")
      .select("formacao, capitao_id, pontos, escalacao_jogadores(jogador_id, reserva, luxo, entrou)")
      .eq("usuario_id", perfil.id)
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .maybeSingle(),
    supabase
      .from("clubes")
      .select("id, nome, sigla, cor, escudo_url")
      .eq("campeonato_id", camp)
      .returns<Clube[]>(),
    supabase
      .from("scouts")
      .select("jogador_id, pontos, variacao")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .limit(2000),
  ]);

  const titulo = (
    <>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h1 className="titulo mb-0!">Meu time · Rodada {rodada.numero}</h1>
        <BotaoPro pro={!!perfil.pro} />
      </div>
      {campeonato && <p className="text-sm font-semibold text-destaque">{campeonato.nome}</p>}
    </>
  );

  if (!escalacao) {
    return (
      <div className="space-y-4">
        {aviso(proxima)}
        {faixa}
        <div>{titulo}</div>
        <p className="cartao text-center text-sm opacity-70">Você não escalou time nesta rodada.</p>
      </div>
    );
  }

  const membros = (escalacao.escalacao_jogadores ?? []) as MembroEscalado[];
  const ids = membros.map((m) => m.jogador_id);
  // sem filtrar por ativo: quem saiu do clube depois da rodada continua aparecendo no time dela
  const { data: jogadoresData } = ids.length
    ? await supabase
        .from("jogadores")
        .select("id, nome, posicao, preco, clube_id, ativo, espn_id, foto_url")
        .in("id", ids)
        .returns<Jogador[]>()
    : { data: [] as Jogador[] };
  const jogadores = (jogadoresData ?? []).map((j) => ({ ...j, preco: Number(j.preco), status: null }));
  const atletas = new Map(jogadores.map((j) => [j.id, j]));

  const scouts = new Map(
    (scoutsData ?? []).map((s) => [
      s.jogador_id as number,
      { jogador_id: s.jogador_id as number, pontos: Number(s.pontos), variacao: Number(s.variacao) },
    ]),
  );
  const parcial = parcialDoTime(membros, escalacao.capitao_id, escalacao.pontos, pontuada, atletas, scouts);

  // quem contou pontos para o time (titulares que jogaram e reservas que entraram)
  const doTime = membros.filter((m) => atletas.has(m.jogador_id));
  const contam = pontuada
    ? new Set(doTime.filter((m) => m.entrou ?? !m.reserva).map((m) => m.jogador_id))
    : quemPontua(
        doTime.map((m) => ({ id: m.jogador_id, posicao: atletas.get(m.jogador_id)!.posicao, reserva: m.reserva, luxo: m.luxo })),
        escalacao.capitao_id,
        new Map([...scouts].map(([id, s]) => [id, s.pontos])),
      );

  return (
    <div className="space-y-4">
      {aviso(
        pontuada
          ? `A rodada ${rodada.numero} já foi pontuada. ${proxima}`
          : "A rodada está em andamento. Seu time não pode mais ser alterado até a próxima rodada abrir.",
      )}
      {faixa}
      {!pontuada && <AtualizarSozinho segundos={60} />}
      <div>
        {titulo}
        <p className="text-sm opacity-70">
          {pontuada ? "Pontuação final" : "Pontos parciais: atualizam sozinhos durante os jogos"}
        </p>
      </div>
      <Escalador
        clubes={clubes ?? []}
        jogadores={jogadores}
        partidas={[]}
        patrimonio={Number(perfil.patrimonio)}
        nomeTime={perfil.nome_time}
        camisa={perfil.camisa ?? CAMISA_PADRAO}
        pro={!!perfil.pro}
        inicial={{
          formacao: escalacao.formacao,
          capitao: escalacao.capitao_id,
          jogadores: membros.filter((m) => !m.reserva).map((m) => m.jogador_id),
          reservas: membros.filter((m) => m.reserva).map((m) => m.jogador_id),
          luxo: membros.find((m) => m.luxo)?.jogador_id ?? null,
        }}
        somenteLeitura={{
          pontos: parcial.pontos,
          pontosPor: Object.fromEntries([...scouts].filter(([id]) => atletas.has(id)).map(([id, s]) => [id, s.pontos])),
          contam: [...contam],
        }}
      />
      <Link
        href={`/pontuacao?rodada=${rodada.numero}`}
        className="block text-center text-sm font-semibold text-destaque"
      >
        Ver a pontuação detalhada de cada atleta →
      </Link>
    </div>
  );
}
