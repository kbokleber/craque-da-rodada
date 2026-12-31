import { Suspense } from "react";
import { FaixaPatrocinadores } from "@/components/FaixaPatrocinadores";
import { exigirMembro } from "@/lib/sessao";
import { CAMISA_PADRAO, dataHora, type Clube, type Jogador, type Rodada } from "@/lib/futebol";
import { BotaoPro } from "@/components/BotaoPro";
import { Carregando } from "@/components/Carregando";
import { Contagem } from "@/components/Contagem";
import { Escalador, type Confronto } from "./Escalador";
import { MercadoFechado } from "./MercadoFechado";

export default function EscalarPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, rodada: atual, camp, campeonato } = await exigirMembro();
  const rodada: Rodada | null = atual?.status === "aberta" ? atual : null;

  if (!rodada) return <MercadoFechado />;

  const [{ data: clubes }, { data: jogadores }, { data: anterior }, { data: variacoes }, { data: partidas }, { data: numeros }] = await Promise.all([
    supabase
      .from("clubes")
      .select("id, nome, sigla, cor, escudo_url")
      .eq("campeonato_id", camp)
      .eq("ativo", true)
      .order("nome")
      .returns<Clube[]>(),
    supabase
      .from("jogadores")
      .select("id, nome, posicao, preco, clube_id, ativo, espn_id, foto_url, jogos, forcar_mercado, status, status_motivo, clubes!inner(ativo)")
      .eq("campeonato_id", camp)
      .eq("ativo", true)
      .eq("clubes.ativo", true)
      // regulares primeiro: mais jogos na temporada, depois os mais caros
      .order("jogos", { ascending: false })
      .order("preco", { ascending: false })
      .returns<Jogador[]>(),
    // a escalação desta rodada ou, se não houver, a da última rodada
    supabase
      .from("escalacoes")
      .select("formacao, capitao_id, rodada, escalacao_jogadores(jogador_id, reserva, luxo)")
      .eq("usuario_id", perfil.id)
      .eq("campeonato_id", camp)
      .order("rodada", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // quanto cada atleta subiu ou caiu de preço na rodada anterior
    supabase
      .from("scouts")
      .select("jogador_id, variacao")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero - 1)
      .neq("variacao", 0)
      .limit(2000),
    // jogos da rodada: ao tocar num atleta do mercado mostramos o confronto do clube dele
    supabase
      .from("partidas")
      .select("id, data_hora, status, mandante_id, visitante_id")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada.numero)
      .order("data_hora")
      .returns<Confronto[]>(),
    // técnicos: jogos e média só do período em que comandaram o time
    supabase.rpc("numeros_tecnicos", { p_campeonato: camp }),
  ]);
  // a média é recurso PRO: para os outros ela nem sai do servidor, só o aviso de que existe
  const pro = !!perfil.pro;
  const tecnicoPor = new Map(
    ((numeros ?? []) as { jogador_id: number; jogos: number; rodadas: number; media: number | null }[]).map((n) => [
      n.jogador_id,
      {
        jogos: n.jogos,
        rodadas: n.rodadas,
        media: n.media === null || !pro ? null : Number(n.media),
        mediaBloqueada: n.media !== null && !pro,
      },
    ]),
  );
  const variacaoPor = new Map((variacoes ?? []).map((v) => [v.jogador_id as number, Number(v.variacao)]));

  const ej = (anterior?.escalacao_jogadores ?? []) as { jogador_id: number; reserva: boolean; luxo: boolean }[];
  // Time de uma rodada anterior: volta só com os titulares escalados; o banco começa vazio
  const mesmaRodada = anterior?.rodada === rodada.numero;

  // só profissionais no mercado: some quem não jogou na temporada (a base). Ficam sempre: técnicos,
  // quem o admin liberou, quem já está no seu time, e todo o elenco de um clube que ainda não
  // tem jogos registrados (início de temporada, quando ninguém tem jogos ainda).
  const lista = (jogadores ?? []).map((j) => ({ ...j, preco: Number(j.preco), variacao: variacaoPor.get(j.id) ?? 0, tecnico: tecnicoPor.get(j.id) }));
  const maxJogosClube = new Map<number, number>();
  // sem o técnico: os jogos dele não dizem se os atletas já têm jogos registrados
  for (const j of lista.filter((x) => x.posicao !== "TEC"))
    maxJogosClube.set(j.clube_id, Math.max(maxJogosClube.get(j.clube_id) ?? 0, j.jogos ?? 0));
  const noMeuTime = new Set(ej.map((x) => x.jogador_id));
  const mercado = lista.filter(
    (j) =>
      (j.jogos ?? 0) > 0 ||
      j.posicao === "TEC" ||
      j.forcar_mercado ||
      noMeuTime.has(j.id) ||
      (maxJogosClube.get(j.clube_id) ?? 0) < 3,
  );

  // quem estava no time e saiu do clube (transferido para fora do campeonato, ou o clube saiu): avisa quem foi removido
  const naLista = new Set(lista.map((j) => j.id));
  const foraIds = [...noMeuTime].filter((id) => !naLista.has(id));
  const { data: fora } = foraIds.length
    ? await supabase.from("jogadores").select("nome, posicao").in("id", foraIds)
    : { data: [] as { nome: string; posicao: string }[] };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h1 className="titulo mb-0!">Escalar · Rodada {rodada.numero}</h1>
        <BotaoPro pro={pro} />
      </div>
      {campeonato && <p className="text-sm font-semibold text-destaque">{campeonato.nome}</p>}
      <p className="mb-4 text-sm opacity-70">
        Mercado fecha {dataHora(rodada.fecha_em)}
        {rodada.fecha_em && (
          <>
            {" "}· <Contagem ate={rodada.fecha_em} />
          </>
        )}
      </p>
      <div className="mb-4">
        <Suspense fallback={null}>
          <FaixaPatrocinadores campeonatoId={camp} />
        </Suspense>
      </div>
      <Escalador
          clubes={clubes ?? []}
          jogadores={mercado}
          partidas={partidas ?? []}
          patrimonio={Number(perfil.patrimonio)}
          nomeTime={perfil.nome_time}
          camisa={perfil.camisa ?? CAMISA_PADRAO}
          pro={pro}
          saidas={(fora ?? []).map((j) => j.nome as string)}
          inicial={
            anterior
              ? {
                  formacao: anterior.formacao,
                  capitao: anterior.capitao_id,
                  jogadores: ej.filter((x) => !x.reserva).map((x) => x.jogador_id),
                  reservas: mesmaRodada ? ej.filter((x) => x.reserva).map((x) => x.jogador_id) : [],
                  luxo: mesmaRodada ? (ej.find((x) => x.luxo)?.jogador_id ?? null) : null,
                }
              : null
          }
        />
    </div>
  );
}
