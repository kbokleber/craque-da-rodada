import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { NOME_STATUS } from "@/lib/dados";
import { dataHora, type Rodada } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { abrirRodada, fecharRodada, pontuarRodada, salvarCalendario, sincronizarAgora } from "../actions";

export default function AdminRodadas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, config, camp, campeonato } = await exigirAdmin();
  await supabase.rpc("atualizar_rodadas", { p_campeonato: camp });
  const { data: rodadas } = await supabase
    .from("rodadas")
    .select("numero, status, fecha_em")
    .eq("campeonato_id", camp)
    .order("numero", { ascending: false })
    .returns<Rodada[]>();
  const proxima = (rodadas?.[0]?.numero ?? 0) + 1;

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Calendário automático · {campeonato?.nome}</h2>
        <p className="mb-3 text-xs opacity-70">
          Os jogos de {campeonato?.nome ?? "cada campeonato"} vêm do football-data.org. As rodadas são criadas e o mercado fecha sozinho antes do
          primeiro jogo. Quando você pontua uma rodada, a próxima abre sozinha.
          {config?.ultima_sincronizacao && <> Última atualização: {dataHora(config.ultima_sincronizacao)}.</>}
        </p>
        <div className="mb-4">
          <BotaoAcao acao={sincronizarAgora} className="botao w-full">
            Sincronizar calendário agora
          </BotaoAcao>
        </div>
        <FormAcao acao={salvarCalendario} botao="Salvar">
          <label className="block text-sm">
            Temporada{campeonato?.virada_ano ? " (ano em que começa: 2026 = 2026/27)" : ""}
            <input name="temporada" type="number" defaultValue={config?.temporada} className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Fechar o mercado quantos minutos antes do 1º jogo
            <input
              name="fechar_minutos_antes"
              type="number"
              min={0}
              defaultValue={config?.fechar_minutos_antes}
              className="campo mt-1"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="abrir_automatico" defaultChecked={config?.abrir_automatico} className="h-5 w-5" />
            Abrir a próxima rodada automaticamente
          </label>
        </FormAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Abrir mercado manualmente</h2>
        <p className="mb-3 text-xs opacity-70">
          Abrir uma rodada fecha a que estiver aberta. No horário de fechamento ninguém consegue mais mexer no time.
        </p>
        <FormAcao acao={abrirRodada} botao="Abrir mercado">
          <label className="block text-sm">
            Rodada
            <input name="numero" type="number" min={1} max={38} defaultValue={proxima} className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Fecha em (horário de Brasília). Em branco = usa o horário calculado pelos jogos.
            <input name="fecha_em" type="datetime-local" className="campo mt-1" />
          </label>
        </FormAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Rodadas</h2>
        <p className="mb-3 text-xs opacity-70">
          Tudo automático: mercado abre → fecha antes do 1º jogo → scouts chegam da API → rodada é pontuada quando o último jogo termina → próxima abre. Os botões abaixo servem só para forçar.
        </p>
        <ul className="divide-y divide-borda">
          {(rodadas ?? []).map((r) => (
            <li key={r.numero} className="flex items-center justify-between gap-2 py-3">
              <div>
                <div className="font-semibold">Rodada {r.numero}</div>
                <div className="text-xs opacity-70">
                  {NOME_STATUS[r.status]}
                  {r.status === "aberta" && ` · fecha ${dataHora(r.fecha_em)}`}
                </div>
              </div>
              {r.status === "aberta" && (
                <BotaoAcao acao={fecharRodada.bind(null, r.numero)} confirmar="Fechar o mercado agora?">
                  Fechar mercado
                </BotaoAcao>
              )}
              {r.status === "fechada" && (
                <BotaoAcao
                  acao={pontuarRodada.bind(null, r.numero)}
                  className="botao px-3 py-1.5 text-sm"
                  confirmar="Pontuar a rodada? Confira se os scouts de todos os jogos já chegaram. Isso não pode ser desfeito."
                >
                  Pontuar
                </BotaoAcao>
              )}
            </li>
          ))}
          {!rodadas?.length && <li className="py-3 text-sm opacity-70">Nenhuma rodada ainda.</li>}
        </ul>
      </section>
    </div>
  );
}
