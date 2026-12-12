import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { BotaoSair } from "@/components/BotaoSair";
import { Carregando } from "@/components/Carregando";
import type { Liga } from "@/lib/dados";
import { ConvitesLiga } from "@/components/ConvitesLiga";

export default function InscricaoPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, liberado } = await exigirCadastrado();
  if (liberado) redirect("/");

  const { data } = await supabase
    .from("liga_membros")
    .select("inscricao_paga, ligas(id, nome, taxa_inscricao, chave_pix, instrucoes_pagamento)")
    .eq("usuario_id", perfil.id);
  const pendentes = (data ?? [])
    .filter((m) => !m.inscricao_paga)
    .map((m) => m.ligas as unknown as Liga)
    .filter(Boolean);

  return (
    <div className="mt-6 space-y-4">
      <div className="text-center">
        <div className="text-5xl">🎟️</div>
        <h1 className="mt-2 text-2xl font-bold">Falta pouco para entrar</h1>
        <p className="mt-1 text-sm opacity-80">
          Faça o Pix da inscrição e aguarde o admin conferir. Assim que ele liberar, o app abre para você.
        </p>
      </div>

      {/* convite para outra liga (ex.: uma grátis) não depende de pagar esta */}
      <ConvitesLiga supabase={supabase} />

      {pendentes.map((l) => (
        <div key={l.id} className="cartao space-y-3">
          <h2 className="font-bold">{l.nome}</h2>
          <p>
            Inscrição:{" "}
            <strong className="text-destaque">
              {Number(l.taxa_inscricao).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </strong>
          </p>
          {l.chave_pix && (
            <div>
              <p className="text-sm opacity-70">Chave Pix</p>
              <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{l.chave_pix}</p>
            </div>
          )}
          {l.instrucoes_pagamento && <p className="whitespace-pre-line text-sm opacity-80">{l.instrucoes_pagamento}</p>}
        </div>
      ))}

      <Link href="/ligas" className="botao-sec w-full">
        Tenho convite para outra liga
      </Link>
      <a href="/inscricao" className="botao-sec w-full">
        Já paguei, verificar de novo
      </a>
      <BotaoSair />
    </div>
  );
}
