import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { NOME_POSICAO, type Clube, type Jogador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { FormAcao } from "@/components/FormAcao";
import {
  atualizarProvaveisAdmin,
  definirPrecosIniciaisAdmin,
  importarElencosApi,
  atualizarFotosAdmin,
  salvarTecnico,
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
        .select("*")
        .eq("clube_id", clubeSel)
        .order("posicao")
        .order("nome")
        .returns<(Jogador & { tecnico_desde?: string | null })[]>()
    : { data: [] as (Jogador & { tecnico_desde?: string | null })[] };
  const tecnico = (jogadores ?? []).find((j) => j.posicao === "TEC" && j.ativo);

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Importar elencos da API · {campeonato?.nome}</h2>
        <p className="mb-3 text-xs opacity-70">
          Busca os elencos atuais dos 20 clubes na ESPN (grátis). Laterais são reconhecidos pelo último jogo de cada time.
          A ESPN não informa técnico: cada clube ganha um técnico, que recebe o nome de verdade em &quot;Atualizar fotos&quot; (Fantasy Premier League ou API-Football). Pode rodar
          de novo quando quiser para trazer contratações; preços de quem já existe não são alterados.
          Quem ainda não jogou na temporada (a base) fica fora do mercado até entrar em campo.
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
          (veio de fora, base) recebe da IA uma nota pela carreira. O técnico sai pela força do elenco (média dos 11
          atletas mais caros do clube): de F$ 4 no elenco mais fraco a F$ 14 no mais forte. Só funciona antes da 1ª
          rodada ser pontuada.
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
          <h2 className="mb-1 font-bold">{clubes?.find((c) => c.id === clubeSel)?.nome}</h2>
          <p className="mb-2 text-xs opacity-70">
            Só para conferir: posição, jogos e preço vêm das APIs. Apagados estão fora do mercado.
          </p>
          {tecnico && (
            <FormAcao key={tecnico.id} acao={salvarTecnico} botao="Salvar técnico" className="mb-4 space-y-2">
              <input type="hidden" name="id" value={tecnico.id} />
              <label className="block text-xs">
                Técnico
                <input name="nome" defaultValue={tecnico.nome} required className="campo mt-1" />
              </label>
              <label className="block text-xs">
                Primeiro jogo dele no campeonato (ou início da temporada, se já estava no clube)
                <input type="date" name="desde" defaultValue={tecnico.tecnico_desde ?? ""} className="campo mt-1" />
              </label>
              <p className="text-xs opacity-70">
                Os jogos e a média contam só a partir dessa data. Quando o técnico muda, a data fica em branco e o
                mercado esconde os dois até você preencher.
              </p>
            </FormAcao>
          )}
          <ul className="divide-y divide-borda">
            {(jogadores ?? []).map((j) => (
              <li key={j.id} className={`flex items-center gap-2 py-2 text-sm ${j.ativo ? "" : "opacity-40"}`}>
                <span className="min-w-0 flex-1 truncate">{j.nome}</span>
                <span className="w-20 text-xs opacity-70">{NOME_POSICAO[j.posicao]}</span>
                <span className="w-10 text-right text-xs opacity-70">{j.jogos ?? 0}j</span>
                <span className="w-16 text-right font-mono text-xs">F$ {Number(j.preco).toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
