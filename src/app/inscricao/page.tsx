import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { BotaoSair } from "@/components/BotaoSair";
import { Carregando } from "@/components/Carregando";

export default function InscricaoPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { config, liberado } = await exigirCadastrado();
  if (liberado) redirect("/");

  const valor = Number(config?.taxa_inscricao ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  return (
    <div className="mt-6 space-y-4">
      <div className="text-center">
        <div className="text-5xl">🎟️</div>
        <h1 className="mt-2 text-2xl font-bold">Falta pouco para entrar na liga</h1>
        <p className="mt-1 text-sm opacity-80">{config?.nome_liga}</p>
      </div>

      <div className="cartao space-y-3">
        <p>
          A inscrição custa <strong className="text-destaque">{valor}</strong>. Faça o Pix e aguarde o admin
          conferir. Assim que ele liberar, o app abre para você.
        </p>
        {config?.chave_pix && (
          <div>
            <p className="text-sm opacity-70">Chave Pix</p>
            <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{config.chave_pix}</p>
          </div>
        )}
        {config?.instrucoes_pagamento && (
          <p className="whitespace-pre-line text-sm opacity-80">{config.instrucoes_pagamento}</p>
        )}
      </div>

      <a href="/inscricao" className="botao-sec w-full">
        Já paguei, verificar de novo
      </a>
      <BotaoSair />
    </div>
  );
}
