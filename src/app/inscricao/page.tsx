import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { BotaoSair } from "@/components/BotaoSair";
import { Carregando } from "@/components/Carregando";
import type { Liga } from "@/lib/dados";
import { ConvitesLiga } from "@/components/ConvitesLiga";
import { PixLiga } from "@/components/PixLiga";

export default function InscricaoPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, liberado } = await exigirCadastrado();

  const { data } = await supabase
    .from("liga_membros")
    .select("inscricao_paga, ligas(id, nome, taxa_inscricao, chave_pix, instrucoes_pagamento)")
    .eq("usuario_id", perfil.id);
  const pendentes = (data ?? [])
    .filter((m) => !m.inscricao_paga)
    .map((m) => m.ligas as unknown as Liga)
    .filter((l) => l && Number(l.taxa_inscricao) > 0);
  // quem já joga em outra liga também paga aqui a inscrição de uma liga nova
  if (liberado && !pendentes.length) redirect("/");

  return (
    <div className="mt-6 space-y-4">
      <div className="text-center">
        <div className="text-5xl">🎟️</div>
        <h1 className="mt-2 text-2xl font-bold">{liberado ? "Inscrição da liga" : "Falta pouco para entrar"}</h1>
        <p className="mt-1 text-sm opacity-80">
          Faça o Pix da inscrição e mande o comprovante para o dono da liga. Assim que ele der baixa,{" "}
          {liberado ? "você aparece na classificação da liga." : "o app abre para você."}
        </p>
      </div>

      {/* convite para outra liga (ex.: uma grátis) não depende de pagar esta */}
      <ConvitesLiga supabase={supabase} />

      {pendentes.map((l) => (
        <div key={l.id} className="cartao space-y-3">
          <h2 className="font-bold">{l.nome}</h2>
          <PixLiga liga={l} usuarioId={perfil.id} />
        </div>
      ))}

      <Link href="/ligas" className="botao-sec w-full">
        {liberado ? "Voltar para minhas ligas" : "Tenho convite para outra liga"}
      </Link>
      <a href="/inscricao" className="botao-sec w-full">
        Já paguei, verificar de novo
      </a>
      {!liberado && <BotaoSair />}
    </div>
  );
}
