import Link from "next/link";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { ConvitesLiga } from "@/components/ConvitesLiga";
import { BotaoExcluirLiga } from "@/components/BotaoExcluirLiga";
import { FormTenhoConvite } from "./FormTenhoConvite";

export default function MinhasLigas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

type Participacao = {
  inscricao_paga: boolean;
  ligas: {
    id: number;
    nome: string;
    taxa_inscricao: number | string;
    campeonato_id: number | null;
    dono_id: string | null;
    campeonatos: { nome: string } | null;
  } | null;
};

async function Conteudo() {
  const { supabase, perfil } = await exigirCadastrado();
  const { data } = await supabase
    .from("liga_membros")
    .select("inscricao_paga, ligas(id, nome, taxa_inscricao, campeonato_id, dono_id, campeonatos(nome))")
    .eq("usuario_id", perfil.id)
    .order("entrou_em");
  const minhas = ((data ?? []) as unknown as Participacao[]).filter((m) => m.ligas);
  // sem PRO: 1 liga no total (criada ou por convite); no limite, o botão de criar fica desativado
  const { data: noLimite } = await supabase.rpc("limite_ligas_atingido");

  return (
    <div className="space-y-4">
      <h1 className="titulo">Minhas ligas</h1>

      <ConvitesLiga supabase={supabase} />

      <section className="cartao">
        <ul className="divide-y divide-borda">
          {minhas.map(({ ligas: l, inscricao_paga }) => {
            const pendente = Number(l!.taxa_inscricao) > 0 && !inscricao_paga;
            return (
              <li key={l!.id} className="pb-2">
                <Link
                  // troca para o campeonato da liga e abre o ranking dela
                  href={`/campeonato/${l!.campeonato_id ?? ""}?volta=${encodeURIComponent(`/ranking?liga=${l!.id}`)}`}
                  prefetch={false}
                  className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-semibold">🏆 {l!.nome}</div>
                    <div className="text-xs opacity-70">
                      {l!.campeonatos?.nome}
                      {l!.dono_id === perfil.id ? " · você é o dono" : ""}
                    </div>
                  </div>
                  {pendente && <span className="text-xs text-red-400">Aguardando pagamento</span>}
                </Link>
                {pendente && (
                  <Link href="/inscricao" className="botao mb-2 w-full px-3 py-1.5 text-sm">
                    💸 Pagar inscrição com Pix
                  </Link>
                )}
                {(l!.dono_id === perfil.id || perfil.is_admin) && (
                  <div className="flex gap-2 pb-1">
                    <Link href={`/ligas/${l!.id}`} className="botao-sec flex-1 px-3 py-1.5 text-sm">
                      ⚙️ Gerenciar
                    </Link>
                    {Number(l!.taxa_inscricao) > 0 && (
                      <Link href={`/ligas/${l!.id}/pagamentos`} className="botao-sec flex-1 px-3 py-1.5 text-sm">
                        💰 Pagamentos
                      </Link>
                    )}
                    <BotaoExcluirLiga ligaId={l!.id} nome={l!.nome} className="botao-sec flex-1 px-3 py-1.5 text-sm text-red-400" />
                  </div>
                )}
              </li>
            );
          })}
          {!minhas.length && <li className="py-3 text-sm opacity-70">Você ainda não está em nenhuma liga.</li>}
        </ul>
      </section>

      {!perfil.pro && (
        <p className="text-center text-xs opacity-70">
          {noLimite === true
            ? "Sem o PRO você participa de 1 liga, e já está em uma. Por isso não dá para criar outra."
            : "Sem o PRO você participa de 1 liga: a que você criar ou a que entrar por convite."}{" "}
          <Link href="/pro" className="text-sky-400 underline">⭐ Com o PRO, em quantas ligas quiser.</Link>
        </p>
      )}

      {noLimite === true ? (
        <button type="button" disabled className="botao w-full cursor-not-allowed opacity-50">
          Criar minha liga
        </button>
      ) : (
        <Link href="/ligas/nova" className="botao w-full">
          Criar minha liga
        </Link>
      )}

      <section className="cartao space-y-2">
        <h2 className="font-bold">Tenho um convite</h2>
        <p className="text-xs opacity-70">
          As ligas são fechadas: só entra quem recebe convite. Cole o link ou o código que mandaram para você.
        </p>
        <FormTenhoConvite />
      </section>
    </div>
  );
}
