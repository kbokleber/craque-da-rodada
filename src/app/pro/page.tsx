import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { PixMercadoPago } from "@/components/PixMercadoPago";
import {
  configPagamentos,
  mesesAteFimDoCampeonato,
  reais,
  textoMeses,
  totalPro,
  totalProCampeonato,
  type Pagamento,
} from "@/lib/pagamentos";
import { EscolherMesesPro } from "./EscolherMesesPro";
import { redirect } from "next/navigation";
import { conferirPagamentoMP, garantirPix, mercadoPagoAtivo } from "@/lib/mercadopago";
import { informarPagamentoPro, trocarPlano } from "./actions";

export default function PaginaPro() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, camp, campeonato } = await exigirCadastrado();
  const automatico = mercadoPagoAtivo();
  const mesesCampeonato = automatico ? await mesesAteFimDoCampeonato(camp) : null;
  const [config, { data: pendente }, { data: ultimoLido }] = await Promise.all([
    configPagamentos(),
    supabase
      .from("pagamentos")
      .select("id")
      .eq("usuario_id", perfil.id)
      .eq("tipo", "pro")
      .eq("status", "informado")
      .limit(1)
      .maybeSingle(),
    // último pedido pelo Mercado Pago: PIX em aberto ou recém-confirmado
    supabase
      .from("pagamentos")
      .select("*")
      .eq("usuario_id", perfil.id)
      .eq("tipo", "pro")
      .not("mp_id", "is", null)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle<Pagamento>(),
  ]);
  // PIX em aberto: confere no Mercado Pago a cada releitura (a página relê sozinha), além do aviso do webhook
  if (automatico && ultimoLido?.status === "aguardando" && ultimoLido.mp_id && ultimoLido.pix_copia_cola) {
    if (await conferirPagamentoMP(ultimoLido.mp_id).catch(() => false)) redirect("/pro");
  }
  const agora = new Date().getTime();
  // o Mercado Pago ainda estava gerando o PIX quando o pedido foi criado: busca o QR code agora
  const ultimo =
    automatico && ultimoLido?.status === "aguardando" && ultimoLido.mp_id && !ultimoLido.pix_copia_cola
      ? await garantirPix(ultimoLido).catch(() => ultimoLido)
      : ultimoLido;
  const pixAberto =
    automatico &&
    ultimo?.status === "aguardando" &&
    !!ultimo.mp_id &&
    !!ultimo.pix_expira &&
    new Date(ultimo.pix_expira).getTime() > agora &&
    // preço mudou no admin depois que o PIX foi gerado: mostra o preço novo (o botão gera outro PIX)
    !!config &&
    (Number(ultimo.valor) === totalPro(config.pro_valor, ultimo.meses ?? 1) ||
      Number(ultimo.valor) === totalProCampeonato(config.pro_valor, ultimo.meses ?? 1, config.pro_desconto_campeonato))
      ? ultimo
      : null;
  const acabouDePagar =
    ultimo?.status === "confirmado" &&
    !!ultimo.resolvido_em &&
    agora - new Date(ultimo.resolvido_em).getTime() < 10 * 60_000;
  const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const aVenda = !!config && config.pro_valor > 0 && (automatico || !!config.chave_pix);

  return (
    <div className="space-y-4">
      <h1 className="titulo">⭐ Plano PRO</h1>
      <div className="cartao text-sm">
        <ul className="list-disc space-y-1 pl-5">
          <li>Mínimo de pontos para cada atleta valorizar</li>
          <li>Valorização do time ao vivo durante a rodada</li>
          <li>Parciais ao vivo com até 20 amigos</li>
          <li>Participar de quantas ligas quiser</li>
        </ul>
      </div>

      {acabouDePagar && <p className="cartao text-sm text-verde">🎉 Pagamento confirmado! Seu PRO já está liberado.</p>}

      {perfil.pro && perfil.pro_ate && (
        <p className="cartao text-sm text-sky-400">Seu PRO está ativo até {dia(perfil.pro_ate)}. Pode renovar abaixo.</p>
      )}

      {!aVenda ? (
        <p className="cartao text-sm">O PRO abre para contratação em breve. Volte mais tarde!</p>
      ) : automatico && pixAberto ? (
        <>
          <p className="text-sm opacity-80">
            PRO por <strong>{textoMeses(pixAberto.meses ?? 1)}</strong>.{" "}
            <BotaoAcao acao={trocarPlano} className="underline">
              Trocar
            </BotaoAcao>
          </p>
          <PixMercadoPago
          valor={reais(pixAberto.valor)}
          copiaCola={pixAberto.pix_copia_cola}
          qr={pixAberto.pix_qr}
          expira={pixAberto.pix_expira!}
          />
        </>
      ) : automatico ? (
        <EscolherMesesPro
          precoMes={config.pro_valor}
          campeonato={
            mesesCampeonato && mesesCampeonato > 1
              ? {
                  nome: campeonato?.nome ?? "campeonato",
                  meses: mesesCampeonato,
                  desconto: config.pro_desconto_campeonato,
                }
              : null
          }
        />
      ) : pendente ? (
        <p className="cartao text-sm">
          ✅ Recebemos o seu aviso de pagamento. Assim que o admin conferir o PIX, o PRO é liberado.
        </p>
      ) : (
        <div className="cartao space-y-3 text-sm">
          <p>
            O PRO custa <strong>{reais(config.pro_valor)}</strong> por mês. Faça o PIX para a chave abaixo e depois toque
            em <strong>Já paguei</strong>.
          </p>
          <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{config.chave_pix}</p>
          <BotaoAcao acao={informarPagamentoPro} className="botao w-full">
            Já paguei
          </BotaoAcao>
          <p className="text-xs opacity-60">O admin confere o pagamento e libera o PRO por 1 mês.</p>
        </div>
      )}
    </div>
  );
}
