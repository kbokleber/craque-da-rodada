import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { BotaoAcao } from "@/components/BotaoAcao";
import { configPagamentos, reais } from "@/lib/pagamentos";
import { informarPagamentoPro } from "./actions";

export default function PaginaPro() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil } = await exigirCadastrado();
  const [config, { data: pendente }] = await Promise.all([
    configPagamentos(),
    supabase
      .from("pagamentos")
      .select("id")
      .eq("usuario_id", perfil.id)
      .eq("tipo", "pro")
      .eq("status", "informado")
      .limit(1)
      .maybeSingle(),
  ]);
  const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const aVenda = !!config && config.pro_valor > 0 && !!config.chave_pix;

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

      {perfil.pro && perfil.pro_ate && (
        <p className="cartao text-sm text-sky-400">Seu PRO está ativo até {dia(perfil.pro_ate)}. Pode renovar abaixo.</p>
      )}

      {!aVenda ? (
        <p className="cartao text-sm">O PRO ainda não está à venda. Fale com o admin.</p>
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
