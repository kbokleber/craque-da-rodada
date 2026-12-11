import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { definirAdmin, definirPro, removerMembro } from "../actions";

export default function AdminPessoas() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

type Pessoa = {
  id: string;
  email: string;
  nome: string;
  nome_time: string;
  is_admin: boolean;
  pro: boolean;
  liga_membros: { inscricao_paga: boolean; ligas: { nome: string; taxa_inscricao: number } | null }[];
};

async function Conteudo() {
  const { supabase, perfil: eu } = await exigirAdmin();
  const { data } = await supabase
    .from("perfis")
    .select("id, email, nome, nome_time, is_admin, pro, liga_membros(inscricao_paga, ligas(nome, taxa_inscricao))")
    .order("criado_em");
  const pessoas = (data ?? []) as unknown as Pessoa[];

  return (
    <section className="cartao">
      <h2 className="mb-1 font-bold">Todas as pessoas ({pessoas.length})</h2>
      <p className="mb-3 text-xs opacity-70">
        Para liberar pagamentos e convidar, abra a liga em Admin → Ligas. Admins veem e administram todas as ligas.
        PRO libera o mínimo para valorizar, a valorização ao vivo e as parciais com amigos (admin já tem).
      </p>
      <ul className="divide-y divide-borda">
        {pessoas.map((p) => (
          <li key={p.id} className="space-y-2 py-3">
            <div>
              <div className="font-semibold">
                {p.nome_time || p.nome}
                {p.is_admin && <span className="ml-2 rounded bg-destaque px-1.5 text-xs text-black">admin</span>}
                {p.pro && <span className="ml-2 rounded bg-sky-400 px-1.5 text-xs text-black">PRO</span>}
              </div>
              <div className="text-xs opacity-70">{p.email}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {p.liga_membros.map((m, i) => {
                  const ok = m.inscricao_paga || Number(m.ligas?.taxa_inscricao ?? 0) === 0;
                  return (
                    <span
                      key={i}
                      className={`rounded-full border px-2 text-[11px] ${ok ? "border-verde text-verde" : "border-red-400 text-red-400"}`}
                    >
                      {m.ligas?.nome}
                      {ok ? "" : " · pendente"}
                    </span>
                  );
                })}
              </div>
            </div>
            {p.id !== eu.id && (
              <div className="flex flex-wrap gap-2">
                <BotaoAcao
                  acao={definirPro.bind(null, p.id, !p.pro)}
                  confirmar={p.pro ? "Tirar o PRO?" : "Liberar o PRO para esta pessoa?"}
                >
                  {p.pro ? "Tirar PRO" : "Liberar PRO"}
                </BotaoAcao>
                <BotaoAcao
                  acao={definirAdmin.bind(null, p.id, !p.is_admin)}
                  confirmar={p.is_admin ? "Tirar o acesso de admin?" : "Tornar admin? Vai poder mexer em tudo, de todas as ligas."}
                >
                  {p.is_admin ? "Tirar admin" : "Tornar admin"}
                </BotaoAcao>
                <BotaoAcao
                  acao={removerMembro.bind(null, p.id)}
                  confirmar={`Remover ${p.email} do app? Sai de todas as ligas e o time é apagado.`}
                >
                  Remover do app
                </BotaoAcao>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
