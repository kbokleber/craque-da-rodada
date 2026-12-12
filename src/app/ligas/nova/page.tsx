import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { CamposLiga } from "@/components/CamposLiga";
import { criarLiga } from "./actions";

export default function NovaLiga() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase } = await exigirCadastrado();
  const { data: campeonatos } = await supabase.from("campeonatos").select("id, nome").eq("ativo", true).order("id");

  return (
    <div className="space-y-4">
      <h1 className="titulo">Criar liga</h1>
      <p className="text-sm opacity-80">
        Você vira o dono da liga: manda o convite, confere quem entrou e, se cobrar inscrição, confirma o Pix de cada
        um. A liga é fechada, só entra quem você convidar.
      </p>
      <section className="cartao">
        <FormAcao acao={criarLiga} botao="Criar liga">
          <CamposLiga campeonatos={campeonatos ?? []} />
        </FormAcao>
      </section>
    </div>
  );
}
