import Link from "next/link";
import { Suspense } from "react";
import { exigirLogadoParaCriarLiga } from "@/lib/sessao";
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
  const { supabase, user, perfil } = await exigirLogadoParaCriarLiga();
  // sem PRO: 1 liga no total, contando as que a pessoa criou e as que entrou por convite
  const [{ data: campeonatos }, { data: noLimite }, { count: criadas }] = await Promise.all([
    supabase.from("campeonatos").select("id, nome").eq("ativo", true).order("id"),
    supabase.rpc("limite_ligas_atingido"),
    supabase.from("ligas").select("id", { count: "exact", head: true }).eq("dono_id", user.id),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="titulo">Criar liga</h1>
      <p className="text-sm opacity-80">
        Você vira o dono da liga: manda o convite, confere quem entrou e, se cobrar inscrição, confirma o Pix de cada
        um. A liga é fechada, só entra quem você convidar.
      </p>
      {noLimite === true ? (
        <section className="cartao">
          <AvisoLimiteLigas acao="criar" jaCriou={(criadas ?? 0) > 0} />
        </section>
      ) : (
        <section className="cartao space-y-3">
          {!perfil?.pro && (
            <p className="text-xs opacity-80">
              Sem o PRO você participa de 1 liga: criando esta, você não entra em outras por convite.{" "}
              <Link href="/pro" className="text-sky-400 underline">⭐ Com o PRO, em quantas ligas quiser.</Link>
            </p>
          )}
          <FormAcao acao={criarLiga} botao="Criar liga">
            <CamposLiga campeonatos={campeonatos ?? []} />
          </FormAcao>
        </section>
      )}
    </div>
  );
}
