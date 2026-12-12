import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { type Clube, type Jogador } from "@/lib/futebol";
import { EditarJogador } from "./EditarJogador";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import {
  alternarJogador,
  atualizarProvaveisAdmin,
  definirPrecosIniciaisAdmin,
  importarElencosApi,
  atualizarFotosAdmin,
  importarJogadores,
} from "../actions";

export default function AdminJogadores({ searchParams }: PageProps<"/admin/jogadores">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/admin/jogadores">["searchParams"] }) {
  const { supabase, camp, campeonato } = await exigirAdmin();
  const sp = await searchParams;
  const clubeSel = typeof sp.clube === "string" ? Number(sp.clube) : null;

  const { data: clubes } = await supabase
    .from("clubes")
    .select("id, nome, sigla, cor")
    .eq("campeonato_id", camp)
    .eq("ativo", true)
    .order("nome")
    .returns<Clube[]>();
  const { data: jogadores } = clubeSel
    ? await supabase
        .from("jogadores")
        .select("id, nome, posicao, preco, clube_id, ativo, jogos, forcar_mercado")
        .eq("clube_id", clubeSel)
        .order("posicao")
        .order("nome")
        .returns<Jogador[]>()
    : { data: [] as Jogador[] };

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Importar elencos da API · {campeonato?.nome}</h2>
        <p className="mb-3 text-xs opacity-70">
          Busca os elencos atuais dos 20 clubes na ESPN (grátis). Laterais são reconhecidos pelo último jogo de cada time.
          A ESPN não informa técnico: cada clube ganha um &quot;Técnico do clube&quot;, que pontua pelo resultado. Pode rodar
          de novo quando quiser para trazer contratações; preços e posições ajustados não são alterados.
          Quem ainda não jogou na temporada (a base) fica fora do mercado; na lista do clube, marque a caixinha ao lado
          do número de jogos para liberar um atleta mesmo assim.
        </p>
        <BotaoAcao acao={importarElencosApi} className="botao w-full" confirmar="Importar os elencos da ESPN?">
          Importar elencos
        </BotaoAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-semibold">Fotos dos atletas</h2>
        <p className="mb-2 text-xs opacity-70">
          Busca as fotos dos atletas do campeonato selecionado. De onde vem a foto:
        </p>
        <ul className="mb-2 list-disc pl-5 text-xs opacity-70">
          <li>Brasileirão: elenco de cada clube na API-Football (1 consulta por clube com atleta sem foto)</li>
          <li>Premier League: Fantasy Premier League e, para quem faltar, API-Football</li>
          <li>Quem ainda faltar, em qualquer campeonato: ESPN</li>
        </ul>
        <p className="mb-3 text-xs opacity-70">
          Roda sozinho uma vez por dia e logo depois de cada importação de elencos, então não precisa clicar. Quem não
          tem foto em lugar nenhum aparece com o escudo do clube.
        </p>
        <BotaoAcao acao={atualizarFotosAdmin} className="botao w-full">
          Atualizar fotos
        </BotaoAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-semibold">Preços iniciais</h2>
        <p className="mb-3 text-xs opacity-70">
          Como no Cartola: cada atleta começa com um preço pelo desempenho na temporada anterior (Série A, ou Série B
          valendo 80%), de F$ 2 a F$ 20. Quem jogou pouco puxa para a média da posição. Quem não jogou o Brasileirão
          (veio de fora, base) recebe da IA uma nota pela carreira. Só funciona antes da 1ª rodada ser pontuada.
          Rode depois de importar os elencos.
        </p>
        <BotaoAcao
          acao={definirPrecosIniciaisAdmin}
          className="botao w-full"
          confirmar="Recalcular o preço de todos os atletas pela temporada anterior?"
        >
          Calcular preços iniciais
        </BotaoAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-semibold">Prováveis da rodada</h2>
        <p className="mb-3 text-xs opacity-70">
          Marca cada jogador como provável, dúvida, fora ou suspenso. Suspensos saem dos cartões; o resto vem de uma IA
          (Gemini, grátis) que lê as notícias de provável escalação de cada clube. Clube sem notícia: quem foi titular no
          último jogo fica como provável. A sincronização automática faz isso sozinha a cada 6 horas.
        </p>
        <BotaoAcao acao={atualizarProvaveisAdmin} className="botao w-full" confirmar="Atualizar os prováveis agora?">
          Atualizar prováveis
        </BotaoAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Importar jogadores por planilha</h2>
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
                <span className="min-w-0 flex-1 truncate">{j.nome}</span>
                <EditarJogador jogador={{ ...j, preco: Number(j.preco) }} />
                <BotaoAcao acao={alternarJogador.bind(null, j.id, !j.ativo)}>{j.ativo ? "Tirar" : "Voltar"}</BotaoAcao>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
