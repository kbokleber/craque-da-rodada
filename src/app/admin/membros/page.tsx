import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { LinkConvite } from "@/components/LinkConvite";
import { definirAdmin, gerarNovoConvite, marcarPagamento, removerMembro } from "../actions";

export default function AdminMembros() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil: eu, config } = await exigirAdmin();
  const { data: lista } = await supabase
    .from("perfis")
    .select("id, email, nome, nome_time, is_admin, inscricao_paga, inscricao_paga_em")
    .order("criado_em");

  const cobra = Number(config?.taxa_inscricao ?? 0) > 0;
  const aguardando = (m: { inscricao_paga: boolean; is_admin: boolean }) => cobra && !m.inscricao_paga && !m.is_admin;
  // quem está aguardando liberação aparece primeiro
  const membros = [...(lista ?? [])].sort((a, b) => Number(aguardando(b)) - Number(aguardando(a)));
  const qtdAguardando = membros.filter(aguardando).length;

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-1 font-bold">Link de convite</h2>
        <p className="mb-3 text-xs opacity-70">
          Mande no grupo do WhatsApp. Quem entrar pelo link fica aguardando você liberar
          {cobra ? " depois de conferir o Pix" : ""}.
        </p>
        <LinkConvite caminho={`/convite/${config?.codigo_convite ?? ""}`} />
        <div className="mt-3">
          <BotaoAcao
            acao={gerarNovoConvite}
            confirmar="Gerar um link novo? O link antigo para de funcionar para quem ainda não entrou."
          >
            Gerar link novo
          </BotaoAcao>
        </div>
      </section>

      <section className="cartao">
        <h2 className="mb-2 font-bold">Membros ({membros.length})</h2>
        {qtdAguardando > 0 && (
          <p className="mb-2 text-sm text-destaque">{qtdAguardando} aguardando liberação</p>
        )}
        <ul className="divide-y divide-borda">
          {membros.map((m) => (
            <li key={m.id} className="space-y-2 py-3">
              <div>
                <div className="font-semibold">
                  {m.nome_time || m.nome}
                  {m.is_admin && <span className="ml-2 rounded bg-destaque px-1.5 text-xs text-black">admin</span>}
                </div>
                <div className="text-xs opacity-70">{m.email}</div>
                {cobra && (
                  <div className={`text-xs ${m.inscricao_paga || m.is_admin ? "text-verde" : "text-red-400"}`}>
                    {m.inscricao_paga
                      ? "Inscrição paga"
                      : m.is_admin
                        ? "Admin (liberado)"
                        : "Aguardando pagamento: app bloqueado"}
                  </div>
                )}
              </div>
              {m.id !== eu.id && (
                <div className="flex flex-wrap gap-2">
                  {cobra && (
                    <BotaoAcao
                      acao={marcarPagamento.bind(null, m.id, !m.inscricao_paga)}
                      className={m.inscricao_paga ? "botao-sec px-3 py-1.5 text-sm" : "botao px-3 py-1.5 text-sm"}
                      confirmar={m.inscricao_paga ? "Bloquear de novo o acesso deste membro?" : undefined}
                    >
                      {m.inscricao_paga ? "Desfazer pagamento" : "Confirmar pagamento e liberar"}
                    </BotaoAcao>
                  )}
                  <BotaoAcao
                    acao={definirAdmin.bind(null, m.id, !m.is_admin)}
                    confirmar={m.is_admin ? "Tirar o acesso de admin?" : "Tornar admin? Ele vai poder mexer em tudo da liga."}
                  >
                    {m.is_admin ? "Tirar admin" : "Tornar admin"}
                  </BotaoAcao>
                  <BotaoAcao
                    acao={removerMembro.bind(null, m.id)}
                    confirmar={`Remover ${m.email} da liga? Os times e pontos serão apagados. Para impedir que volte, gere um link novo.`}
                  >
                    Remover
                  </BotaoAcao>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
