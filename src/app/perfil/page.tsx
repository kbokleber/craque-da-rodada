import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { moeda } from "@/lib/futebol";
import { BotaoSair } from "@/components/BotaoSair";
import { Carregando } from "@/components/Carregando";
import { FormPerfil } from "./FormPerfil";

export default function PerfilPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil } = await exigirMembro();
  const { data: clubes } = await supabase.from("clubes").select("nome").eq("ativo", true).eq("teste", false).order("nome");
  return (
    <div className="space-y-4">
      <h1 className="titulo">Meu time</h1>
      <div className="cartao text-sm">
        <p>{perfil.email}</p>
        <p className="text-verde">Patrimônio: {moeda(perfil.patrimonio)}</p>
        {perfil.is_admin && <p className="text-destaque">Você é admin da liga</p>}
      </div>
      <FormPerfil
        nome={perfil.nome}
        nomeTime={perfil.nome_time}
        clubeCoracao={perfil.clube_coracao}
        camisa={perfil.camisa}
        clubes={(clubes ?? []).map((c) => c.nome)}
      />
      <BotaoSair />
    </div>
  );
}
