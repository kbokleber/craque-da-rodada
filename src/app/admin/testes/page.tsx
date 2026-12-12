import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { NOME_STATUS } from "@/lib/dados";
import type { Rodada } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { testeGerarFicticio, testeLimpar, testeReprise, testeSimular } from "../actions";

export default function AdminTestes() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, config, camp, campeonato } = await exigirAdmin();
  const modo = campeonato;
  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status, fecha_em")
    .eq("campeonato_id", camp)
    .order("numero")
    .returns<Rodada[]>();
  const emTeste = !!modo?.modo_teste;
  const { count: escalacoes } = await supabase
    .from("escalacoes")
    .select("id", { count: "exact", head: true })
    .eq("campeonato_id", camp);
  const campeonatoComecou = (escalacoes ?? 0) > 0 || (rodadas ?? []).some((r) => r.status === "pontuada");

  return (
    <div className="space-y-6">
      <div className="cartao text-sm">
        <p>
          Teste o jogo inteiro sem esperar o campeonato: você controla o relógio. Escale, clique em{" "}
          <strong>Jogar próxima rodada</strong> e veja pontuação, ranking e valorização. No fim, apague tudo antes do
          campeonato de verdade.
        </p>
        <p className="mt-2 opacity-70">
          Campeonato: <strong>{campeonato?.nome}</strong> (os outros campeonatos não são afetados). Modo de teste: <strong>{modo?.modo_teste ? "ligado" : "desligado"}</strong>. Enquanto estiver ligado, o calendário
          real não é sincronizado.
        </p>
      </div>

      {!emTeste && campeonatoComecou && (
        <p className="cartao text-sm text-destaque">
          O campeonato de verdade já começou (há escalações ou rodadas pontuadas), então não dá para testar por cima.
        </p>
      )}

      {!emTeste && !campeonatoComecou && (
        <>
          <section className="cartao">
            <h2 className="mb-1 font-bold">Reprise de {campeonato?.nome ?? "rodadas reais"}</h2>
            <p className="mb-3 text-xs opacity-70">
              Usa clubes, jogos, placares, jogadores e scouts reais das rodadas escolhidas (jogos do football-data,
              elencos e scouts da ESPN, tudo grátis). Ao simular cada rodada, os scouts reais daquela rodada são
              carregados e pontuados. O calendário real volta quando você apagar os dados de teste.
            </p>
            <FormAcao acao={testeReprise} botao="Preparar reprise">
              <div className="flex gap-2">
                <label className="block flex-1 text-sm">
                  Temporada
                  <input name="temporada" type="number" min={2022} max={2030} defaultValue={campeonato?.temporada ?? config?.temporada ?? 2026} className="campo mt-1" />
                </label>
                <label className="block flex-1 text-sm">
                  Da rodada
                  <input name="de" type="number" min={1} max={38} defaultValue={camp === 1 ? 34 : 1} className="campo mt-1" />
                </label>
                <label className="block flex-1 text-sm">
                  Até a rodada
                  <input name="ate" type="number" min={1} max={38} defaultValue={38} className="campo mt-1" />
                </label>
              </div>
            </FormAcao>
          </section>

          <section className="cartao">
            <h2 className="mb-1 font-bold">Temporada fictícia</h2>
            <p className="mb-3 text-xs opacity-70">10 clubes inventados, jogadores e placares sorteados. Não usa API.</p>
            <FormAcao acao={testeGerarFicticio} botao="Criar temporada de teste">
              <label className="block text-sm">
                Quantas rodadas
                <input name="rodadas" type="number" min={1} max={38} defaultValue={5} className="campo mt-1" />
              </label>
            </FormAcao>
          </section>
        </>
      )}

      {emTeste && (
        <section className="cartao">
          <h2 className="mb-2 font-bold">Rodadas</h2>
          <ul className="mb-4 divide-y divide-borda text-sm">
            {(rodadas ?? []).map((r) => (
              <li key={r.numero} className="flex justify-between py-1.5">
                <span>Rodada {r.numero}</span>
                <span className="opacity-70">{NOME_STATUS[r.status]}</span>
              </li>
            ))}
          </ul>
          {(rodadas ?? []).some((r) => r.status !== "pontuada") ? (
            <BotaoAcao
              acao={testeSimular}
              className="botao w-full"
              confirmar="Jogar a rodada agora? O mercado fecha, os jogos acontecem e a rodada é pontuada."
            >
              ⚽ Jogar próxima rodada
            </BotaoAcao>
          ) : (
            <p className="text-sm text-verde">Todas as rodadas de teste foram jogadas. Confira o ranking!</p>
          )}
        </section>
      )}

      <section className="cartao">
        <h2 className="mb-1 font-bold">Apagar dados de teste</h2>
        <p className="mb-3 text-xs opacity-70">
          Apaga rodadas, jogos, scouts e escalações, volta preços e patrimônios ao início e desliga o modo de teste.
          Só deste campeonato: usuários, pagamentos, configurações, regras e os outros campeonatos continuam.
        </p>
        <BotaoAcao
          acao={testeLimpar}
          className="botao-sec w-full"
          confirmar="Apagar TODAS as rodadas, jogos, scouts e escalações? Não dá para desfazer."
        >
          Apagar dados de teste
        </BotaoAcao>
      </section>
    </div>
  );
}
