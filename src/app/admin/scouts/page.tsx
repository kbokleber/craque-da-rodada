import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { NOME_POSICAO, type Clube, type Jogador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { buscarScoutsApi, salvarScouts } from "../actions";
import { BotaoAcao } from "@/components/BotaoAcao";

// Scouts que fazem sentido para cada posição (o resto fica escondido para a tela caber no celular)
const POR_POSICAO: Record<string, string[]> = {
  GOL: ["SG", "DE", "DP", "GS", "G", "A", "FS", "FC", "CA", "CV", "GC", "PP"],
  ZAG: ["SG", "DS", "G", "A", "FS", "FC", "CA", "CV", "GC", "FD", "FF"],
  LAT: ["SG", "DS", "G", "A", "FS", "FC", "CA", "CV", "GC", "FD", "FF"],
  MEI: ["G", "A", "DS", "FD", "FF", "FS", "FC", "I", "PP", "CA", "CV", "GC"],
  ATA: ["G", "A", "FD", "FF", "FS", "FC", "I", "PP", "DS", "CA", "CV", "GC"],
  TEC: ["V", "E", "D"],
};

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
            só força a busca agora (ESPN, grátis). Corrigir à mão abaixo é opcional.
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
        <FormAcao acao={salvarScouts} botao="Salvar scouts deste clube">
          <input type="hidden" name="rodada" value={rodada} />
          <p className="text-xs opacity-70">
            Marque “jogou” para quem entrou em campo (mesmo sem scout) e preencha as quantidades. O que vier
            diferente da API fica valendo como correção manual.
          </p>
          {jogadores.map((j) => {
            const atual = existentes.get(j.id);
            return (
              <fieldset key={j.id} className="cartao p-3">
                <legend className="sr-only">{j.nome}</legend>
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{j.nome}</div>
                    <div className="text-xs opacity-70">{NOME_POSICAO[j.posicao]}</div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="jogou" value={j.id} defaultChecked={!!atual} className="h-5 w-5" />
                    jogou
                  </label>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {POR_POSICAO[j.posicao].map((sigla) => (
                    <label key={sigla} className="text-center text-xs">
                      {sigla}
                      <input
                        name={`s_${j.id}_${sigla}`}
                        type="number"
                        min={0}
                        inputMode="numeric"
                        defaultValue={atual?.[sigla] ?? ""}
                        className="campo mt-0.5 px-1 py-2 text-center"
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
          {jogadores.length === 0 && <p className="text-sm opacity-70">Nenhum jogador neste clube.</p>}
        </FormAcao>
      )}
    </div>
  );
}
