import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { moeda, NOME_POSICAO, type Clube, type Jogador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { alternarJogador, importarJogadores } from "../actions";

export default function AdminJogadores({ searchParams }: PageProps<"/admin/jogadores">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/admin/jogadores">["searchParams"] }) {
  const { supabase } = await exigirAdmin();
  const sp = await searchParams;
  const clubeSel = typeof sp.clube === "string" ? Number(sp.clube) : null;

  const { data: clubes } = await supabase.from("clubes").select("id, nome, sigla, cor").order("nome").returns<Clube[]>();
  const { data: jogadores } = clubeSel
    ? await supabase
        .from("jogadores")
        .select("id, nome, posicao, preco, clube_id, ativo")
        .eq("clube_id", clubeSel)
        .order("posicao")
        .order("nome")
        .returns<Jogador[]>()
    : { data: [] as Jogador[] };

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Importar jogadores</h2>
        <p className="mb-3 text-xs opacity-70">
          Cole uma linha por jogador no formato <code>Nome;Clube;SIGLA;POSIÇÃO;PREÇO</code>. Posições: GOL, LAT, ZAG,
          MEI, ATA, TEC. Clubes novos são criados sozinhos e jogador repetido é atualizado. Dá para copiar direto de uma
          planilha.
        </p>
        <FormAcao acao={importarJogadores} botao="Importar">
          <textarea
            name="csv"
            rows={6}
            className="campo font-mono text-xs"
            placeholder={"Fulano da Silva;Clube Exemplo;EXE;ATA;12,5\nTécnico Exemplo;Clube Exemplo;EXE;TEC;8"}
          />
        </FormAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-bold">Clubes ({clubes?.length ?? 0})</h2>
        <div className="flex flex-wrap gap-2">
          {(clubes ?? []).map((c) => (
            <a
              key={c.id}
              href={`/admin/jogadores?clube=${c.id}`}
              className={`rounded-full border px-3 py-1 text-sm ${clubeSel === c.id ? "border-destaque" : "border-borda"}`}
            >
              {c.sigla}
            </a>
          ))}
        </div>
      </section>

      {clubeSel && (
        <section className="cartao">
          <h2 className="mb-2 font-bold">{clubes?.find((c) => c.id === clubeSel)?.nome}</h2>
          <ul className="divide-y divide-borda">
            {(jogadores ?? []).map((j) => (
              <li key={j.id} className={`flex items-center gap-2 py-2 text-sm ${j.ativo ? "" : "opacity-40"}`}>
                <span className="w-16 text-xs opacity-70">{NOME_POSICAO[j.posicao]}</span>
                <span className="flex-1">{j.nome}</span>
                <span>{moeda(j.preco)}</span>
                <BotaoAcao acao={alternarJogador.bind(null, j.id, !j.ativo)}>{j.ativo ? "Tirar" : "Voltar"}</BotaoAcao>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
