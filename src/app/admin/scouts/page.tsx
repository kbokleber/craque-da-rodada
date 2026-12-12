import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { NOME_POSICAO, type Clube, type Jogador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { buscarScoutsApi } from "../actions";
import { BotaoAcao } from "@/components/BotaoAcao";

export default function AdminScouts({ searchParams }: PageProps<"/admin/scouts">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/admin/scouts">["searchParams"] }) {
  const { supabase, camp } = await exigirAdmin();
  const sp = await searchParams;

  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status")
    .eq("campeonato_id", camp)
    .in("status", ["aberta", "fechada", "pontuada"])
    .order("numero", { ascending: false });
  const { data: clubes } = await supabase
    .from("clubes")
    .select("id, nome, sigla, cor")
    .eq("campeonato_id", camp)
    .eq("ativo", true)
    .order("nome")
    .returns<Clube[]>();

  const rodada = typeof sp.rodada === "string" ? Number(sp.rodada) : (rodadas?.find((r) => r.status === "fechada")?.numero ?? rodadas?.[0]?.numero);
  const clube = typeof sp.clube === "string" ? Number(sp.clube) : null;
  const statusRodada = rodadas?.find((r) => r.numero === rodada)?.status;

  let jogadores: Jogador[] = [];
  const existentes = new Map<number, Record<string, number>>();
  if (rodada && clube) {
    const { data } = await supabase
      .from("jogadores")
      .select("id, nome, posicao, preco, clube_id, ativo")
      .eq("clube_id", clube)
      .eq("ativo", true)
      .order("posicao")
      .order("nome")
      .returns<Jogador[]>();
    jogadores = data ?? [];
    const { data: sc } = await supabase
      .from("scouts")
      .select("jogador_id, valores")
      .eq("campeonato_id", camp)
      .eq("rodada", rodada)
      .in(
        "jogador_id",
        jogadores.map((j) => j.id),
      );
    for (const s of sc ?? []) existentes.set(s.jogador_id, s.valores as Record<string, number>);
  }

  return (
    <div className="space-y-4">
      <form className="cartao flex gap-2" action="/admin/scouts">
        <select name="rodada" defaultValue={rodada ?? ""} className="campo" aria-label="Rodada">
          {(rodadas ?? []).map((r) => (
            <option key={r.numero} value={r.numero}>
              Rodada {r.numero}
            </option>
          ))}
        </select>
        <select name="clube" defaultValue={clube ?? ""} className="campo" aria-label="Clube">
          <option value="">Clube...</option>
          {(clubes ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <button className="botao">Ir</button>
      </form>

      {rodada && statusRodada !== "pontuada" && (
        <div className="cartao">
          <p className="mb-2 text-xs opacity-70">
            Os scouts chegam sozinhos depois dos jogos, e a rodada é pontuada sozinha quando todos terminam. Este botão
            só força a busca agora (ESPN, grátis).
          </p>
          <BotaoAcao acao={buscarScoutsApi.bind(null, rodada)} className="botao w-full">
            Buscar scouts da rodada {rodada} agora
          </BotaoAcao>
        </div>
      )}

      {statusRodada === "pontuada" && (
        <p className="text-sm text-destaque">Esta rodada já foi pontuada. Mudanças aqui não mudam mais os pontos.</p>
      )}

      {rodada && clube && (
        <section className="cartao">
          <p className="mb-2 text-xs opacity-70">Só para conferir o que veio das APIs nesta rodada.</p>
          <ul className="divide-y divide-borda text-sm">
            {jogadores.map((j) => {
              const atual = existentes.get(j.id);
              const lista = Object.entries(atual ?? {}).filter(([, v]) => v);
              return (
                <li key={j.id} className={`flex items-start gap-2 py-2 ${atual ? "" : "opacity-40"}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{j.nome}</div>
                    <div className="text-xs opacity-70">{NOME_POSICAO[j.posicao]}</div>
                  </div>
                  <div className="text-right font-mono text-xs">
                    {!atual ? "não jogou" : lista.length ? lista.map(([s, v]) => `${v} ${s}`).join(" · ") : "jogou, sem scout"}
                  </div>
                </li>
              );
            })}
            {jogadores.length === 0 && <li className="py-2 opacity-70">Nenhum jogador neste clube.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}
