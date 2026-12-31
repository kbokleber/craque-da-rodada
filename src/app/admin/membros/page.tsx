import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { definirAdmin, liberarProUmMes, removerMembro, removerPro } from "../actions";
import { NomeTime } from "@/components/NomeTime";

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
  pro_ate: string | null;
  liga_membros: { inscricao_paga: boolean; ligas: { nome: string; taxa_inscricao: number } | null }[];
};

const dia = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

async function Conteudo() {
  const { supabase, perfil: eu } = await exigirAdmin();
  const { data } = await supabase
    .from("perfis")
    .select("id, email, nome, nome_time, is_admin, pro_ate, liga_membros(inscricao_paga, ligas(nome, taxa_inscricao))")
    .order("criado_em");
  const pessoas = (data ?? []) as unknown as Pessoa[];
  // PRO é mensal: vale até pro_ate. Venceu sem renovar, volta a não PRO. Ser admin não dá PRO.
  const agora = new Date().getTime();
  const ehPro = (p: Pessoa) => !!p.pro_ate && new Date(p.pro_ate).getTime() > agora;
  const quantosPro = pessoas.filter(ehPro).length;

  return (
    <section className="cartao">
      <h2 className="mb-1 font-bold">
        Todas as pessoas ({pessoas.length}) · {quantosPro} PRO
      </h2>
      <p className="mb-3 text-xs opacity-70">
        Para liberar pagamentos e convidar, abra a liga em Admin → Ligas. Admins veem e administram todas as ligas.
        PRO libera o mínimo para valorizar, a média dos técnicos, a valorização ao vivo e as parciais com amigos. É mensal, inclusive para
        admin: cada liberação vale 1 mês e, se não renovar, volta a sem PRO sozinho.
      </p>
      <ul className="divide-y divide-borda">
        {pessoas.map((p) => (
          <li key={p.id} className="space-y-2 py-3">
            <div>
              <div className="font-semibold">
                <NomeTime time={p.nome_time} dono={p.nome} />
                {p.is_admin && <span className="ml-2 rounded bg-destaque px-1.5 text-xs text-black">admin</span>}
                {ehPro(p) ? (
                  <span className="ml-2 rounded bg-sky-400 px-1.5 text-xs text-black">PRO até {dia(p.pro_ate!)}</span>
                ) : (
                  <span className="ml-2 rounded border border-borda px-1.5 text-xs opacity-60">
                    sem PRO{p.pro_ate ? ` · venceu ${dia(p.pro_ate)}` : ""}
                  </span>
                )}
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
            <div className="flex flex-wrap gap-2">
              <BotaoAcao
                acao={liberarProUmMes.bind(null, p.id)}
                confirmar={
                  ehPro(p)
                    ? `Renovar o PRO por mais 1 mês (até 1 mês depois de ${dia(p.pro_ate!)})?`
                    : "Liberar o PRO por 1 mês a partir de hoje?"
                }
              >
                {ehPro(p) ? "Renovar PRO +1 mês" : "Liberar PRO (1 mês)"}
              </BotaoAcao>
              {ehPro(p) && (
                <BotaoAcao acao={removerPro.bind(null, p.id)} confirmar="Remover o PRO agora?">
                  Remover PRO
                </BotaoAcao>
              )}
              {p.id !== eu.id && (
                <>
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
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
