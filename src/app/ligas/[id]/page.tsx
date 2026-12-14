import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirGerenciarLiga } from "@/lib/sessao";
import type { Liga } from "@/lib/dados";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { CamposLiga } from "@/components/CamposLiga";
import { LinkConvite } from "@/components/LinkConvite";
import { NomeTime } from "@/components/NomeTime";
import { gerarNovoConvite, marcarPagamento, removerDaLiga, salvarLiga } from "./actions";
import { BotaoExcluirLiga } from "@/components/BotaoExcluirLiga";
import { ConvidarConhecidos, type Conhecido } from "./ConvidarConhecidos";

/** Gerenciar a liga: só a dona (ou o admin geral). */
export default function GerenciarLiga({ params, searchParams }: PageProps<"/ligas/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type Membro = {
  usuario_id: string;
  inscricao_paga: boolean;
  perfis: { email: string; nome: string; nome_time: string } | null;
};

async function Conteudo({
  params,
  searchParams,
}: {
  params: PageProps<"/ligas/[id]">["params"];
  searchParams: PageProps<"/ligas/[id]">["searchParams"];
}) {
  const id = Number((await params).id);
  const { supabase, perfil } = await exigirGerenciarLiga(id);
  const nova = (await searchParams).nova === "1";

  const [{ data: liga }, { data }, { data: conhecidos }, { data: porEmail }] = await Promise.all([
    supabase
      .from("ligas")
      .select("id, nome, codigo_convite, taxa_inscricao, chave_pix, instrucoes_pagamento, campeonatos(nome)")
      .eq("id", id)
      .maybeSingle<Liga & { campeonatos: { nome: string } | null }>(),
    supabase
      .from("liga_membros")
      .select("usuario_id, inscricao_paga, perfis(email, nome, nome_time)")
      .eq("liga_id", id)
      .order("entrou_em"),
    supabase.rpc("conhecidos_para_convidar", { p_liga: id }),
    supabase.from("liga_convites_email").select("email").eq("liga_id", id).order("criado_em"),
  ]);
  if (!liga) notFound();

  const cobra = Number(liga.taxa_inscricao) > 0;
  const membros = ((data ?? []) as unknown as Membro[]).sort(
    (a, b) => Number(cobra && !b.inscricao_paga) - Number(cobra && !a.inscricao_paga),
  );
  const lista = ((conhecidos ?? []) as Conhecido[]).sort(
    (a, b) => Number(b.convidado) - Number(a.convidado) || (a.nome ?? "").localeCompare(b.nome ?? ""),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">🏆 {liga.nome}</h1>
        {liga.campeonatos && <p className="text-sm opacity-70">Campeonato: {liga.campeonatos.nome}</p>}
        {nova && <p className="mt-2 text-sm text-verde">✓ Liga criada! Agora convide a turma.</p>}
      </div>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Link de convite</h2>
        <p className="mb-3 text-xs opacity-70">
          Mande para quem você quer na liga{cobra ? " (a pessoa fica aguardando você conferir o Pix)" : ""}. Quem já
          tem conta abre o link e entra com um toque; quem é novo cria a conta e já cai nesta liga. A liga não aparece
          em busca nenhuma: só entra quem tem o link.
        </p>
        <LinkConvite caminho={`/convite/${liga.codigo_convite}`} liga={liga.nome} campeonato={liga.campeonatos?.nome} />
        <div className="mt-3">
          <BotaoAcao
            acao={gerarNovoConvite.bind(null, id)}
            confirmar="Gerar um link novo? O antigo para de funcionar para quem ainda não entrou."
          >
            Gerar link novo
          </BotaoAcao>
        </div>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Convidar quem já joga</h2>
        <p className="mb-3 text-xs opacity-70">
          Aparecem aqui só as pessoas que já estão em outra liga com você. Para qualquer outra, use o e-mail dela. O
          convite aparece no app da pessoa (quando ela entrar com esse e-mail) para aceitar ou recusar.
        </p>
        <ConvidarConhecidos
          ligaId={id}
          conhecidos={lista}
          emails={(porEmail ?? []).map((c) => c.email as string)}
        />
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-bold">Participantes ({membros.length})</h2>
        <ul className="divide-y divide-borda">
          {membros.map((m) => (
            <li key={m.usuario_id} className="space-y-2 py-3">
              <div>
                <div className="font-semibold">
                  <NomeTime time={m.perfis?.nome_time} dono={m.perfis?.nome} />
                </div>
                <div className="text-xs opacity-70">{m.perfis?.email}</div>
                {cobra && (
                  <div className={`text-xs ${m.inscricao_paga ? "text-verde" : "text-red-400"}`}>
                    {m.inscricao_paga ? "Inscrição paga" : "Aguardando pagamento"}
                  </div>
                )}
              </div>
              {m.usuario_id !== perfil.id && (
                <div className="flex flex-wrap gap-2">
                  {cobra && (
                    <BotaoAcao
                      acao={marcarPagamento.bind(null, id, m.usuario_id, !m.inscricao_paga)}
                      className={m.inscricao_paga ? "botao-sec px-3 py-1.5 text-sm" : "botao px-3 py-1.5 text-sm"}
                      confirmar={m.inscricao_paga ? "Desfazer o pagamento nesta liga?" : undefined}
                    >
                      {m.inscricao_paga ? "Desfazer pagamento" : "Confirmar pagamento e liberar"}
                    </BotaoAcao>
                  )}
                  <BotaoAcao
                    acao={removerDaLiga.bind(null, id, m.usuario_id)}
                    confirmar="Tirar esta pessoa da liga? O time dela continua nas outras ligas do mesmo campeonato."
                  >
                    Tirar da liga
                  </BotaoAcao>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="cartao">
        <h2 className="mb-3 font-bold">Dados da liga</h2>
        <FormAcao acao={salvarLiga} botao="Salvar liga">
          <input type="hidden" name="id" value={id} />
          <CamposLiga liga={liga} />
        </FormAcao>
      </section>

      <section className="cartao space-y-2 border border-red-500/40">
        <h2 className="font-bold text-red-400">Excluir liga</h2>
        <p className="text-xs opacity-70">Apaga a liga, o ranking, os pagamentos e os convites dela. Não tem volta.</p>
        <BotaoExcluirLiga
          ligaId={id}
          nome={liga.nome}
          participantes={membros.length}
          voltarPara="/ligas"
          className="botao-sec w-full text-red-400"
        >
          🗑️ Excluir liga
        </BotaoExcluirLiga>
      </section>
    </div>
  );
}
