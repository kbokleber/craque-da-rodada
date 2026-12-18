import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { campeonatosPatrocinaveis, nomeTemporada, reais, textoMeses, type Pagamento } from "@/lib/pagamentos";
import { mercadoPagoAtivo } from "@/lib/mercadopago";
import { confirmarPagamento, recusarPagamento, salvarPrecos } from "./actions";

export default function AdminPagamentos() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

type Linha = Pagamento & {
  patrocinadores: { nome: string; logo_url: string } | null;
  campeonatos: { nome: string; virada_ano: boolean } | null;
};

const ROTULO: Record<Pagamento["status"], string> = {
  aguardando: "ainda não avisou que pagou",
  informado: "disse que pagou",
  confirmado: "confirmado",
  recusado: "recusado",
};

async function Conteudo() {
  const { supabase } = await exigirAdmin();
  const [{ data: config }, { data: abertos, error }, { data: historico }, campeonatos] = await Promise.all([
    supabase
      .from("configuracao")
      .select("chave_pix, pro_valor, patrocinio_valor, pro_desconto_campeonato")
      .eq("id", 1)
      .maybeSingle<{ chave_pix: string; pro_valor: number; patrocinio_valor: number; pro_desconto_campeonato: number }>(),
    supabase
      .from("pagamentos")
      .select("*, patrocinadores(nome, logo_url), campeonatos(nome, virada_ano)")
      .in("status", ["informado", "aguardando"])
      .order("status", { ascending: false }) // informado antes de aguardando
      .order("criado_em", { ascending: false })
      .limit(50)
      .returns<Linha[]>(),
    supabase
      .from("pagamentos")
      .select("*, patrocinadores(nome, logo_url), campeonatos(nome, virada_ano)")
      .in("status", ["confirmado", "recusado"])
      .order("resolvido_em", { ascending: false })
      .limit(20)
      .returns<Linha[]>(),
    campeonatosPatrocinaveis(),
  ]);
  if (error) {
    return <p className="cartao text-sm text-red-400">Falta rodar as migrações de pagamentos (0036 e 0042) no Supabase.</p>;
  }
  // PIX do Mercado Pago ainda não pago: é automático, o admin não precisa conferir
  // (os vencidos sem pagamento somem da lista)
  const agora = new Date().getTime();
  const esperando = (abertos ?? []).filter(
    (p) => p.mp_id && p.status === "aguardando" && !!p.pix_expira && new Date(p.pix_expira).getTime() > agora,
  );
  // pedidos do PIX manual (chave PIX), de antes do Mercado Pago
  const paraConferir = (abertos ?? []).filter((p) => !(p.mp_id && p.status === "aguardando"));
  // mesmas regras das páginas /pro e /patrocinar
  const automatico = mercadoPagoAtivo();
  const pagamentoOk = automatico || !!config?.chave_pix;
  const situacao = (preco: number, pagamento: boolean, temCampeonato: boolean, aberto: string) =>
    preco <= 0 ? (
      <span className="text-red-400">fechado (preço R$ 0)</span>
    ) : !pagamento ? (
      <span className="text-red-400">fechado (pagamento não configurado)</span>
    ) : !temCampeonato ? (
      <span className="text-red-400">fechado (nenhum campeonato ativo)</span>
    ) : (
      <span className="text-verde">{aberto}</span>
    );
  const valor = (v: number | undefined) => Number(v ?? 0).toFixed(2).replace(".", ",");
  const quando = (d: string) =>
    new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  const periodo = (p: Linha) => {
    if (p.tipo === "pro") return ` por ${textoMeses(p.meses ?? 1)}`;
    if (p.campeonatos && p.temporada) return ` · ${p.campeonatos.nome} ${nomeTemporada(p.temporada, p.campeonatos.virada_ano)}`;
    return p.dias ? ` por ${p.dias} dias` : "";
  };

  const item = (p: Linha, acoes: boolean) => (
    <li key={p.id} className="space-y-2 px-4 py-3 text-sm">
      <div className="flex items-center gap-3">
        {p.tipo === "patrocinio" && p.patrocinadores ? (
          <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.patrocinadores.logo_url} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <span className="w-16 shrink-0 text-center text-xl">⭐</span>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            {p.tipo === "pro" ? `PRO · ${p.nome}` : `Patrocínio · ${p.patrocinadores?.nome ?? "empresa excluída"}`}
          </div>
          <div className="text-xs opacity-70">
            {reais(p.valor)}
            {periodo(p)} ·{" "}
            {p.mp_id && p.status === "aguardando" ? "PIX automático gerado, ainda não pago" : ROTULO[p.status]}
            {p.mp_id && p.status === "confirmado" ? " pelo Mercado Pago" : ""}
            {p.informado_em ? ` em ${quando(p.informado_em)}` : ` · pedido em ${quando(p.criado_em)}`}
          </div>
          {p.tipo === "patrocinio" && (
            <div className="text-xs opacity-70">
              {p.nome} · {p.email} · {p.telefone}
            </div>
          )}
          {p.tipo === "pro" && p.email && <div className="text-xs opacity-70">{p.email}</div>}
        </div>
      </div>
      {acoes && (
        <div className="flex gap-2">
          <BotaoAcao
            acao={confirmarPagamento.bind(null, p.id)}
            className="botao px-3 py-1.5 text-sm"
            confirmar={`Conferiu o PIX de ${reais(p.valor)}? ${
              p.tipo === "pro"
                ? `O PRO será liberado por ${textoMeses(p.meses ?? 1)}.`
                : `A logo entra na lista de patrocinadores${periodo(p).replace(" · ", " do ")}.`
            }`}
          >
            Confirmar pagamento
          </BotaoAcao>
          <BotaoAcao acao={recusarPagamento.bind(null, p.id)} confirmar="Recusar este pagamento?">
            Recusar
          </BotaoAcao>
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="cartao text-sm">
        {automatico ? (
          <>
            Pagamento automático pelo <strong>Mercado Pago</strong> ligado: o PIX é gerado na hora e, quando cai, o PRO é
            liberado pelos meses escolhidos, ou a logo entra nas ligas do campeonato escolhido, valendo todas as rodadas da temporada.
            Aqui ficam só os pagamentos que ainda não caíram, para conferir se precisar.
          </>
        ) : (
          <>
            A pessoa paga o PIX e toca em <strong>Já paguei</strong>. Confira no banco e confirme aqui: o PRO é liberado por
            1 mês, ou a logo do patrocinador entra na lista de escolha das ligas do campeonato que ele escolheu, valendo
            todas as rodadas da temporada. Para confirmar sozinho, cadastre o Access Token do Mercado Pago no servidor
            (MERCADOPAGO_ACCESS_TOKEN).
          </>
        )}{" "}
        Página para as empresas:{" "}
        <Link href="/patrocinar" className="underline">
          /patrocinar
        </Link>
        {" · "}para o PRO:{" "}
        <Link href="/pro" className="underline">
          /pro
        </Link>
      </div>

      <FormAcao acao={salvarPrecos} botao="Salvar preços" className="cartao space-y-3">
        <p className="font-semibold">Preços de venda</p>
        <ul className="space-y-1 text-sm">
          <li>PRO: {situacao(Number(config?.pro_valor ?? 0), pagamentoOk, true, "à venda em /pro")}</li>
          <li>
            Patrocínio:{" "}
            {situacao(Number(config?.patrocinio_valor ?? 0), pagamentoOk, campeonatos.length > 0, "aberto em /patrocinar")}
          </li>
          <li>
            Pagamento:{" "}
            {automatico ? (
              <span className="text-verde">automático pelo Mercado Pago</span>
            ) : pagamentoOk ? (
              <span className="text-amber-300">manual pela chave PIX (Mercado Pago não configurado)</span>
            ) : (
              <span className="text-red-400">não configurado (falta o MERCADOPAGO_ACCESS_TOKEN no servidor)</span>
            )}
          </li>
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            PRO (R$ por mês)
            <input name="pro_valor" defaultValue={valor(config?.pro_valor)} inputMode="decimal" className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Patrocínio (R$ por campeonato)
            <input name="patrocinio_valor" defaultValue={valor(config?.patrocinio_valor)} inputMode="decimal" className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Desconto do PRO pelo campeonato inteiro (%)
            <input
              name="pro_desconto_campeonato"
              defaultValue={config?.pro_desconto_campeonato ?? 0}
              inputMode="numeric"
              className="campo mt-1"
            />
          </label>
        </div>
        <p className="text-xs opacity-60">Com preço 0 a venda fica fechada e a página mostra que abre em breve. O PRO pode ser pago por 1, 3, 6 ou 12 meses, ou pelo campeonato inteiro (os meses até a última rodada) com o desconto acima. O patrocínio vale a temporada inteira do campeonato escolhido.</p>
      </FormAcao>

      {!!paraConferir.length && (
        <section>
          <h2 className="mb-2 font-semibold">Para conferir ({paraConferir.length})</h2>
          <ul className="cartao divide-y divide-borda p-0">{paraConferir.map((p) => item(p, true))}</ul>
        </section>
      )}

      <section>
        <h2 className="mb-1 font-semibold">PIX gerados, esperando pagamento ({esperando.length})</h2>
        <p className="mb-2 text-xs opacity-60">
          Não precisa fazer nada: quando o PIX cai, o Mercado Pago avisa e o PRO ou a logo é liberado sozinho. PIX não pago
          vence em 1 hora.
        </p>
        {esperando.length ? (
          <ul className="cartao divide-y divide-borda p-0">{esperando.map((p) => item(p, false))}</ul>
        ) : (
          <p className="cartao text-sm opacity-70">Nenhum PIX em aberto.</p>
        )}
      </section>


      {!!historico?.length && (
        <section>
          <h2 className="mb-2 font-semibold">Últimos resolvidos</h2>
          <ul className="cartao divide-y divide-borda p-0">{historico.map((p) => item(p, false))}</ul>
        </section>
      )}
    </div>
  );
}
