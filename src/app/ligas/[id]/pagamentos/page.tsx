import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirGerenciarLiga } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { NomeTime } from "@/components/NomeTime";
import { marcarPagamento } from "../actions";

/** Pagamentos da liga: o dono confere os comprovantes e dá baixa em quem pagou (só aí a pessoa entra). */
export default function PagamentosDaLiga({ params }: PageProps<"/ligas/[id]/pagamentos">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

type Membro = {
  usuario_id: string;
  inscricao_paga: boolean;
  inscricao_paga_em: string | null;
  entrou_em: string;
  perfis: { email: string; nome: string; nome_time: string } | null;
};

const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

async function Conteudo({ params }: { params: PageProps<"/ligas/[id]/pagamentos">["params"] }) {
  const id = Number((await params).id);
  const { supabase, perfil } = await exigirGerenciarLiga(id);

  const [{ data: liga }, { data: lista }] = await Promise.all([
    supabase.from("ligas").select("id, nome, taxa_inscricao, chave_pix, dono_id").eq("id", id).maybeSingle(),
    supabase
      .from("liga_membros")
      .select("usuario_id, inscricao_paga, inscricao_paga_em, entrou_em, perfis(email, nome, nome_time)")
      .eq("liga_id", id)
      .order("entrou_em"),
  ]);
  if (!liga) notFound();

  const taxa = Number(liga.taxa_inscricao);
  // o dono não paga a própria liga
  const membros = ((lista ?? []) as unknown as Membro[]).filter((m) => m.usuario_id !== liga.dono_id);
  const pendentes = membros.filter((m) => !m.inscricao_paga);
  const pagos = membros
    .filter((m) => m.inscricao_paga)
    .sort((a, b) => (b.inscricao_paga_em ?? "").localeCompare(a.inscricao_paga_em ?? ""));

  const linha = (m: Membro) => (
    <li key={m.usuario_id} className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="truncate font-semibold">
          <NomeTime time={m.perfis?.nome_time} dono={m.perfis?.nome} />
        </div>
        <div className="truncate text-xs opacity-70">{m.perfis?.email}</div>
        <div className={`text-xs ${m.inscricao_paga ? "text-verde" : "opacity-70"}`}>
          {m.inscricao_paga
            ? `Pago${m.inscricao_paga_em ? ` · baixa em ${data(m.inscricao_paga_em)}` : ""}`
            : `Entrou em ${data(m.entrou_em)}`}
        </div>
      </div>
      {m.usuario_id !== perfil.id && (
        <BotaoAcao
          acao={marcarPagamento.bind(null, id, m.usuario_id, !m.inscricao_paga)}
          className={
            m.inscricao_paga ? "botao-sec shrink-0 px-3 py-1.5 text-sm" : "botao shrink-0 px-3 py-1.5 text-sm"
          }
          confirmar={
            m.inscricao_paga ? "Desfazer a baixa? A pessoa volta a ficar bloqueada nesta liga." : undefined
          }
        >
          {m.inscricao_paga ? "Desfazer" : "✓ Pagou"}
        </BotaoAcao>
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/ligas/${id}`} className="text-sm text-sky-400">
          ← Gerenciar liga
        </Link>
        <h1 className="mt-1 text-xl font-bold">💰 Pagamentos · {liga.nome}</h1>
        <p className="text-sm opacity-70">Inscrição de {real(taxa)} por Pix, direto na sua chave.</p>
      </div>

      {taxa <= 0 ? (
        <p className="cartao text-sm">Esta liga é grátis. Para cobrar, coloque a taxa e a chave Pix em Gerenciar liga.</p>
      ) : (
        <>
          {!liga.chave_pix && (
            <p className="cartao text-sm text-amber-300">
              Falta cadastrar sua chave Pix em <Link href={`/ligas/${id}`} className="underline">Gerenciar liga</Link>.
              Sem ela, ninguém consegue gerar o QR code para pagar.
            </p>
          )}

          <section className="grid grid-cols-3 gap-2 text-center">
            <div className="cartao">
              <div className="text-xs opacity-70">Pagaram</div>
              <div className="text-lg font-bold text-verde">{pagos.length}</div>
            </div>
            <div className="cartao">
              <div className="text-xs opacity-70">Faltam</div>
              <div className="text-lg font-bold text-red-400">{pendentes.length}</div>
            </div>
            <div className="cartao">
              <div className="text-xs opacity-70">Recebido</div>
              <div className="text-lg font-bold">{real(pagos.length * taxa)}</div>
            </div>
          </section>

          <p className="text-xs opacity-70">
            O app não enxerga a sua conta: confira o comprovante (no grupo ou no extrato do banco, que mostra o nome de
            quem pagou) e toque em &quot;✓ Pagou&quot;. Na mesma hora a pessoa entra na liga e aparece na classificação.
          </p>

          <section className="cartao">
            <h2 className="mb-1 font-bold">Aguardando pagamento ({pendentes.length})</h2>
            <ul className="divide-y divide-borda">
              {pendentes.map(linha)}
              {!pendentes.length && <li className="py-3 text-sm opacity-70">Ninguém pendente. 🎉</li>}
            </ul>
          </section>

          <section className="cartao">
            <h2 className="mb-1 font-bold">Pagos ({pagos.length})</h2>
            <ul className="divide-y divide-borda">
              {pagos.map(linha)}
              {!pagos.length && <li className="py-3 text-sm opacity-70">Ainda ninguém deu baixa.</li>}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
