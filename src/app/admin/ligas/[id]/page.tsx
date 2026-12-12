import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import type { Liga } from "@/lib/dados";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { CamposLiga } from "@/components/CamposLiga";
import { LinkConvite } from "@/components/LinkConvite";
import { excluirLiga, gerarNovoConvite, marcarPagamento, removerDaLiga, salvarLiga } from "../../actions";
import { NomeTime } from "@/components/NomeTime";
import { ConvidarCadastrados } from "./ConvidarCadastrados";

export default function AdminLiga({ params }: PageProps<"/admin/ligas/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

type Membro = {
  usuario_id: string;
  inscricao_paga: boolean;
  perfis: { email: string; nome: string; nome_time: string } | null;
};

async function Conteudo({ params }: { params: PageProps<"/admin/ligas/[id]">["params"] }) {
  const { supabase } = await exigirAdmin();
  const id = Number((await params).id);
  const { data: liga } = await supabase
    .from("ligas")
    .select("id, nome, codigo_convite, taxa_inscricao, chave_pix, instrucoes_pagamento, campeonatos(nome)")
    .eq("id", id)
    .maybeSingle<Liga & { campeonatos: { nome: string } | null }>();
  if (!liga) notFound();

  const { data } = await supabase
    .from("liga_membros")
    .select("usuario_id, inscricao_paga, perfis(email, nome, nome_time)")
    .eq("liga_id", id)
    .order("entrou_em");
  const [{ data: perfis }, { data: convites }] = await Promise.all([
    supabase.from("perfis").select("id, nome, nome_time, email").order("nome"),
    supabase.from("liga_convites").select("usuario_id").eq("liga_id", id),
  ]);
  const naLiga = new Set(((data ?? []) as { usuario_id: string }[]).map((m) => m.usuario_id));
  const convidados = new Set((convites ?? []).map((c) => c.usuario_id as string));
  const foraDaLiga = ((perfis ?? []) as { id: string; nome: string; nome_time: string | null; email: string }[])
    .filter((p) => !naLiga.has(p.id))
    .map((p) => ({ ...p, convidado: convidados.has(p.id) }))
    .sort((a, b) => Number(b.convidado) - Number(a.convidado));
  const cobra = Number(liga.taxa_inscricao) > 0;
  const membros = ((data ?? []) as unknown as Membro[]).sort(
    (a, b) => Number(cobra && !b.inscricao_paga) - Number(cobra && !a.inscricao_paga),
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">🏆 {liga.nome}</h2>
        {liga.campeonatos && <p className="text-sm opacity-70">Campeonato: {liga.campeonatos.nome}</p>}
      </div>

      <section className="cartao">
        <h3 className="mb-1 font-bold">Link de convite</h3>
        <p className="mb-3 text-xs opacity-70">
          Quem entrar por este link entra só nesta liga{cobra ? " e fica aguardando você conferir o Pix" : ""}. Quem já
          tem conta (de outra liga) abre o link e entra com um toque; quem é novo cria a conta e já cai nesta liga.
        </p>
        <LinkConvite
          caminho={`/convite/${liga.codigo_convite}`}
          liga={liga.nome}
          campeonato={liga.campeonatos?.nome}
        />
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
        <h3 className="mb-1 font-bold">Convidar quem já joga</h3>
        <p className="mb-3 text-xs opacity-70">
          Quem já tem conta no app recebe o convite na tela inicial e entra com um toque em Aceitar
          {cobra ? ", ficando aguardando você conferir o Pix" : ""}.
        </p>
        <ConvidarCadastrados ligaId={id} pessoas={foraDaLiga} />
      </section>

      <section className="cartao">
        <h3 className="mb-2 font-bold">Participantes ({membros.length})</h3>
        <ul className="divide-y divide-borda">
          {membros.map((m) => (
            <li key={m.usuario_id} className="space-y-2 py-3">
              <div>
                <div className="font-semibold"><NomeTime time={m.perfis?.nome_time} dono={m.perfis?.nome} /></div>
                <div className="text-xs opacity-70">{m.perfis?.email}</div>
                {cobra && (
                  <div className={`text-xs ${m.inscricao_paga ? "text-verde" : "text-red-400"}`}>
                    {m.inscricao_paga ? "Inscrição paga" : "Aguardando pagamento"}
                  </div>
                )}
              </div>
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
            </li>
          ))}
          {membros.length === 0 && <li className="py-3 text-sm opacity-70">Ninguém entrou ainda.</li>}
        </ul>
      </section>

      <section className="cartao">
        <h3 className="mb-3 font-bold">Dados da liga</h3>
        <FormAcao acao={salvarLiga} botao="Salvar liga">
          <input type="hidden" name="id" value={id} />
          <CamposLiga liga={liga} />
        </FormAcao>
      </section>

      <BotaoAcao
        acao={excluirLiga.bind(null, id)}
        className="botao-sec w-full"
        confirmar={`Excluir a liga "${liga.nome}"? Os participantes saem dela, mas os times continuam.`}
      >
        Excluir liga
      </BotaoAcao>
    </div>
  );
}
