import Link from "next/link";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { CAMISA_PADRAO, moeda, pontos, type Camisa as TipoCamisa } from "@/lib/futebol";
import { parcialDoTime, type AtletaRodada, type MembroEscalado, type ScoutRodada } from "@/lib/parciais";
import { Carregando } from "@/components/Carregando";
import { Camisa } from "@/components/Camisa";
import { BotaoAcao } from "@/components/BotaoAcao";
import { AtualizarSozinho } from "@/components/AtualizarSozinho";
import { adicionarAmigo, removerAmigo } from "./actions";
import { NomeTime } from "@/components/NomeTime";

const LIMITE_AMIGOS = 20;

export default function ParciaisPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

type Pessoa = { id: string; nome: string; nome_time: string; camisa: TipoCamisa };

async function Conteudo() {
  const { supabase, perfil, ligas, camp } = await exigirMembro();

  if (!perfil.pro) {
    return (
      <div className="space-y-4">
        <h1 className="titulo">Parciais com amigos</h1>
        <section className="cartao space-y-3 text-sm">
          <div className="text-lg font-bold">🔒 Recurso PRO</div>
          <p className="opacity-80">Com o PRO você ganha:</p>
          <ul className="list-disc space-y-1 pl-5 opacity-80">
            <li>O mínimo de pontos que cada atleta precisa fazer para valorizar, direto no mercado.</li>
            <li>A média de pontos de cada técnico no mercado.</li>
            <li>A valorização do seu time em tempo real durante a rodada.</li>
            <li>As parciais ao vivo lado a lado com até 20 amigos.</li>
          </ul>
          <Link href="/pro" className="botao block w-full text-center">
            Contratar o PRO
          </Link>
        </section>
      </div>
    );
  }

  const [{ data: rodadaData }, { data: amigosData }, { data: daLiga }] = await Promise.all([
    supabase
      .from("rodadas")
      .select("numero, status")
      .eq("campeonato_id", camp)
      .in("status", ["fechada", "pontuada"])
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("pro_amigos").select("amigo_id").eq("usuario_id", perfil.id),
    ligas.length
      ? supabase
          .from("ranking_liga")
          .select("usuario_id, nome, nome_time, camisa")
          .in(
            "liga_id",
            ligas.map((l) => l.id),
          )
      : Promise.resolve({ data: [] as { usuario_id: string; nome: string; nome_time: string; camisa: TipoCamisa }[] }),
  ]);
  const rodada = rodadaData as { numero: number; status: string } | null;
  const pontuada = rodada?.status === "pontuada";

  // quem pode ser adicionado: quem divide alguma liga com você
  const pessoas = new Map<string, Pessoa>();
  for (const p of daLiga ?? [])
    pessoas.set(p.usuario_id, { id: p.usuario_id, nome: p.nome, nome_time: p.nome_time, camisa: p.camisa ?? CAMISA_PADRAO });
  const amigos = new Set((amigosData ?? []).map((a) => a.amigo_id as string));
  const comparar = [perfil.id, ...amigos];

  type Linha = Pessoa & { escalou: boolean; pontos: number; valorizacao: number; jogaram: number; titulares: number };
  let linhas: Linha[] = [];
  if (rodada) {
    const [{ data: escalacoes }, { data: scoutsData }] = await Promise.all([
      supabase
        .from("escalacoes")
        .select("usuario_id, pontos, capitao_id, escalacao_jogadores(jogador_id, reserva, luxo, entrou)")
        .eq("campeonato_id", camp)
        .eq("rodada", rodada.numero)
        .in("usuario_id", comparar),
      supabase
        .from("scouts")
        .select("jogador_id, pontos, variacao")
        .eq("campeonato_id", camp)
        .eq("rodada", rodada.numero)
        .limit(2000),
    ]);
    const lista = (escalacoes ?? []) as unknown as {
      usuario_id: string;
      pontos: number | null;
      capitao_id: number;
      escalacao_jogadores: MembroEscalado[];
    }[];
    const ids = [...new Set(lista.flatMap((e) => e.escalacao_jogadores.map((m) => m.jogador_id)))];
    const { data: atletasData } = ids.length
      ? await supabase.from("jogadores").select("id, posicao, preco").in("id", ids)
      : { data: [] };
    const atletas = new Map(((atletasData ?? []) as AtletaRodada[]).map((a) => [a.id, a]));
    const scouts = new Map(((scoutsData ?? []) as ScoutRodada[]).map((s) => [s.jogador_id, s]));
    const porUsuario = new Map(lista.map((e) => [e.usuario_id, e]));

    linhas = comparar.map((id) => {
      const p = pessoas.get(id) ?? { id, nome: perfil.nome, nome_time: perfil.nome_time, camisa: perfil.camisa ?? CAMISA_PADRAO };
      const e = porUsuario.get(id);
      if (!e) return { ...p, escalou: false, pontos: 0, valorizacao: 0, jogaram: 0, titulares: 0 };
      return { ...p, escalou: true, ...parcialDoTime(e.escalacao_jogadores, e.capitao_id, e.pontos, pontuada, atletas, scouts) };
    });
    linhas.sort((a, b) => Number(b.escalou) - Number(a.escalou) || b.pontos - a.pontos);
  }

  const candidatos = [...pessoas.values()]
    .filter((p) => p.id !== perfil.id && !amigos.has(p.id))
    .sort((a, b) => (a.nome_time || a.nome).localeCompare(b.nome_time || b.nome));
  const cheio = amigos.size >= LIMITE_AMIGOS;

  return (
    <div className="space-y-4">
      <h1 className="titulo">Parciais com amigos</h1>
      {rodada && !pontuada && <AtualizarSozinho segundos={60} />}

      <section className="cartao p-0">
        <div className="border-b border-borda px-4 py-3">
          <div className="font-bold">{rodada ? `Rodada ${rodada.numero}` : "Nenhuma rodada fechou ainda"}</div>
          {rodada && (
            <div className="text-xs opacity-60">
              {pontuada ? "Pontuação final" : "Ao vivo: atualiza sozinho a cada minuto durante os jogos"}
            </div>
          )}
        </div>
        <ol className="divide-y divide-borda">
          {linhas.map((l, i) => (
            <li key={l.id} className={l.id === perfil.id ? "bg-destaque/10" : ""}>
              <Link
                href={`/pontuacao?${new URLSearchParams({
                  rodada: String(rodada?.numero ?? ""),
                  ...(l.id === perfil.id ? {} : { time: l.id }),
                })}`}
                className="flex items-center gap-3 px-4 py-3"
              >
                <span className="w-6 text-center font-bold opacity-70">{l.escalou ? i + 1 : "–"}</span>
                <Camisa camisa={l.camisa} tamanho={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    <NomeTime time={l.nome_time} dono={l.nome} />
                  </div>
                  <div className="truncate text-xs opacity-60">
                    {l.escalou ? `${l.jogaram} de ${l.titulares} titulares já jogaram` : "não escalou"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-destaque">{l.escalou ? pontos(l.pontos) : "–"}</div>
                  {l.escalou && (
                    <div
                      className={`whitespace-nowrap text-[11px] font-semibold ${
                        l.valorizacao > 0 ? "text-verde" : l.valorizacao < 0 ? "text-red-400" : "opacity-60"
                      }`}
                    >
                      {l.valorizacao > 0 ? "▲ +" : l.valorizacao < 0 ? "▼ −" : ""}
                      {moeda(Math.abs(l.valorizacao))}
                    </div>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="cartao p-0">
        <div className="border-b border-borda px-4 py-3">
          <div className="font-bold">
            Amigos ({amigos.size} de {LIMITE_AMIGOS})
          </div>
          <div className="text-xs opacity-60">Escolha quem aparece na comparação, entre quem está nas suas ligas.</div>
        </div>
        <ul className="divide-y divide-borda">
          {[...amigos].map((id) => {
            const p = pessoas.get(id);
            return (
              <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1 truncate text-sm font-semibold">{p ? <NomeTime time={p.nome_time} dono={p.nome} /> : "Fora das suas ligas"}</div>
                <BotaoAcao acao={removerAmigo.bind(null, id)}>Remover</BotaoAcao>
              </li>
            );
          })}
          {candidatos.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{p.nome_time || p.nome}</div>
                {p.nome_time && <div className="truncate text-xs opacity-60">{p.nome}</div>}
              </div>
              {!cheio && <BotaoAcao acao={adicionarAmigo.bind(null, p.id)}>Adicionar</BotaoAcao>}
            </li>
          ))}
          {amigos.size === 0 && candidatos.length === 0 && (
            <li className="p-6 text-center text-sm opacity-70">Ninguém mais nas suas ligas por enquanto.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
