import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { CAMISA_PADRAO, dataHora, type Clube, type Jogador, type Rodada } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { Contagem } from "@/components/Contagem";
import { Escalador } from "./Escalador";

export default function EscalarPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, rodada: atual } = await exigirMembro();
  const rodada: Rodada | null = atual?.status === "aberta" ? atual : null;

  if (!rodada) {
    return (
      <div className="cartao mt-6 text-center">
        <h1 className="text-xl font-bold">Mercado fechado</h1>
        <p className="mt-2 text-sm opacity-80">Assim que o admin abrir a próxima rodada você consegue escalar.</p>
      </div>
    );
  }

  const [{ data: clubes }, { data: jogadores }, { data: anterior }] = await Promise.all([
    supabase.from("clubes").select("id, nome, sigla, cor, escudo_url").eq("ativo", true).order("nome").returns<Clube[]>(),
    supabase
      .from("jogadores")
      .select("id, nome, posicao, preco, clube_id, ativo, espn_id, jogos, clubes!inner(ativo)")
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
      .order("rodada", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const ej = (anterior?.escalacao_jogadores ?? []) as { jogador_id: number; reserva: boolean; luxo: boolean }[];

  return (
    <div>
      <h1 className="titulo mb-1">Escalar · Rodada {rodada.numero}</h1>
      <p className="mb-4 text-sm opacity-70">
        Mercado fecha {dataHora(rodada.fecha_em)}
        {rodada.fecha_em && (
          <>
            {" "}· <Contagem ate={rodada.fecha_em} />
          </>
        )}
      </p>
      <Escalador
          clubes={clubes ?? []}
          jogadores={(jogadores ?? []).map((j) => ({ ...j, preco: Number(j.preco) }))}
          patrimonio={Number(perfil.patrimonio)}
          nomeTime={perfil.nome_time}
          camisa={perfil.camisa ?? CAMISA_PADRAO}
          inicial={
            anterior
              ? {
                  formacao: anterior.formacao,
                  capitao: anterior.capitao_id,
                  jogadores: ej.filter((x) => !x.reserva).map((x) => x.jogador_id),
                  reservas: ej.filter((x) => x.reserva).map((x) => x.jogador_id),
                  luxo: ej.find((x) => x.luxo)?.jogador_id ?? null,
                }
              : null
          }
        />
    </div>
  );
}
