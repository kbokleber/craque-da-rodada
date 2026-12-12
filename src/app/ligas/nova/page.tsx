import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { CamposLiga } from "@/components/CamposLiga";
import { AvisoLimiteLigas } from "@/components/AvisoLimiteLigas";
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
  const { data } = await supabase.from("campeonatos").select("id, nome").eq("ativo", true).order("id");
  // sem PRO: 1 liga por campeonato, contando a que a pessoa cria
  const todos = data ?? [];
  const noLimite = await Promise.all(
    todos.map(async (c) => (await supabase.rpc("limite_ligas_atingido", { p_campeonato: c.id })).data === true),
  );
  const campeonatos = todos.filter((_, i) => !noLimite[i]);
  const bloqueados = todos.filter((_, i) => noLimite[i]).map((c) => c.nome);

  return (
    <div className="space-y-4">
      <h1 className="titulo">Criar liga</h1>
      <p className="text-sm opacity-80">
        Você vira o dono da liga: manda o convite, confere quem entrou e, se cobrar inscrição, confirma o Pix de cada
        um. A liga é fechada, só entra quem você convidar.
      </p>
      {campeonatos.length ? (
        <section className="cartao space-y-3">
          {bloqueados.length > 0 && (
            <p className="text-xs opacity-80">
              Sem o PRO você joga em 1 liga por campeonato, e já está em uma no {bloqueados.join(" e no ")}.{" "}
              <span className="text-sky-400">⭐ Vire PRO para criar e participar de quantas ligas quiser.</span>
            </p>
          )}
          <FormAcao acao={criarLiga} botao="Criar liga">
            <CamposLiga campeonatos={campeonatos} />
          </FormAcao>
        </section>
      ) : (
        <section className="cartao">
          <AvisoLimiteLigas />
        </section>
      )}
    </div>
  );
}
