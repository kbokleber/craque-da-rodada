import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Carregando } from "@/components/Carregando";
import { Camisa } from "@/components/Camisa";
import { BotaoAcao } from "@/components/BotaoAcao";
import { createAdminClient } from "@/lib/supabase/admin";
import { PixMercadoPago } from "@/components/PixMercadoPago";
import { configPagamentos, nomeTemporada, reais, type Pagamento } from "@/lib/pagamentos";
import { conferirPagamentoMP, garantirPix, mercadoPagoAtivo } from "@/lib/mercadopago";
import { informarPixPatrocinio } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pedido de patrocínio: o link é o "comprovante" da empresa (só quem fez o pedido tem). */
export default function PedidoPatrocinio({ params }: PageProps<"/patrocinar/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({ params }: { params: PageProps<"/patrocinar/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: pedido }, config] = await Promise.all([
    db
      .from("pagamentos")
      .select("*, patrocinadores(nome, logo_url, valido_ate), campeonatos(nome, virada_ano)")
      .eq("id", id)
      .eq("tipo", "patrocinio")
      .maybeSingle<
        Pagamento & {
          patrocinadores: { nome: string; logo_url: string; valido_ate: string | null } | null;
          campeonatos: { nome: string; virada_ano: boolean } | null;
        }
      >(),
    configPagamentos(),
  ]);
  if (!pedido) notFound();

  // pagamento automático: gera (ou reaproveita) o PIX do pedido no Mercado Pago
  let pix: Pagamento | null = null;
  if (mercadoPagoAtivo() && pedido.status === "aguardando") {
    // PIX em aberto: confere no Mercado Pago a cada releitura (a página relê sozinha), além do aviso do webhook
    if (pedido.mp_id && pedido.pix_copia_cola && (await conferirPagamentoMP(pedido.mp_id).catch(() => false))) {
      redirect(`/patrocinar/${pedido.id}`);
    }
    try {
      const empresa = pedido.patrocinadores?.nome;
      const camp =
        pedido.campeonatos && pedido.temporada
          ? `${pedido.campeonatos.nome} ${nomeTemporada(pedido.temporada, pedido.campeonatos.virada_ano)}`
          : null;
      pix = await garantirPix(
        pedido,
        ["Craque da Rodada · Patrocínio", empresa, camp].filter(Boolean).join(" · "),
      );
    } catch (e) {
      console.error("PIX do patrocínio", e);
    }
  }
  const p = pedido.patrocinadores;
  const campeonato =
    pedido.campeonatos && pedido.temporada
      ? `${pedido.campeonatos.nome} ${nomeTemporada(pedido.temporada, pedido.campeonatos.virada_ano)}`
      : null;
  const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titulo">Patrocínio {p?.nome ? `· ${p.nome}` : ""}</h1>
        {campeonato && <p className="text-sm opacity-70">{campeonato}, todas as rodadas</p>}
      </div>
      {p && (
        <div className="cartao flex justify-center">
          <Camisa camisa={{ modelo: "listrada", cor1: "#111827", cor2: "#ffffff" }} patrocinio={{ nome: p.nome, logo: p.logo_url }} tamanho={120} />
        </div>
      )}

      {pix?.mp_id && pix.pix_expira && (
        <PixMercadoPago
          valor={reais(pix.valor)}
          copiaCola={pix.pix_copia_cola}
          qr={pix.pix_qr}
          expira={pix.pix_expira}
        />
      )}
      {pedido.status === "aguardando" && !pix?.mp_id && config?.chave_pix && (
        <div className="cartao space-y-3 text-sm">
          <p>
            Faça um PIX de <strong>{reais(pedido.valor)}</strong> para a chave abaixo e depois toque em{" "}
            <strong>Já fiz o PIX</strong>.
          </p>
          <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{config?.chave_pix ?? ""}</p>
          <BotaoAcao acao={informarPixPatrocinio.bind(null, pedido.id)} className="botao w-full">
            Já fiz o PIX
          </BotaoAcao>
          <p className="text-xs opacity-60">Guarde o link desta página para acompanhar o pedido.</p>
        </div>
      )}
      {pedido.status === "informado" && (
        <p className="cartao text-sm">
          ✅ Recebemos o seu aviso. Assim que conferirmos o PIX de {reais(pedido.valor)}, a logo entra na lista de
          patrocinadores. Guarde o link desta página para acompanhar.
        </p>
      )}
      {pedido.status === "confirmado" && (
        <p className="cartao text-sm text-verde">
          🎉 Pagamento confirmado! A logo da {p?.nome} já está disponível para os times
          {campeonato ? ` nas ligas do ${campeonato}, até a última rodada` : p?.valido_ate ? ` até ${dia(p.valido_ate)}` : ""}.
          Obrigado pelo apoio!
        </p>
      )}
      {pedido.status === "recusado" && (
        <p className="cartao text-sm text-red-400">
          Não encontramos o pagamento deste pedido. Se você já pagou, fale com a gente pelo WhatsApp.
        </p>
      )}
    </div>
  );
}
