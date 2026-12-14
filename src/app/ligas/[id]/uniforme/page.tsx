import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import type { Escudo, Patrocinador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormUniforme } from "./FormUniforme";

/**
 * Ao entrar numa liga (criando, por convite ou com ela já em andamento) a pessoa escolhe
 * o uniforme, o escudo e o patrocínio da camisa nesta liga.
 */
export default function UniformeDaLiga({ params }: PageProps<"/ligas/[id]/uniforme">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo params={params} />
    </Suspense>
  );
}

async function Conteudo({ params }: { params: PageProps<"/ligas/[id]/uniforme">["params"] }) {
  const ligaId = Number((await params).id);
  const { supabase, perfil } = await exigirCadastrado({ permitirSemUniforme: true });
  if (!Number.isInteger(ligaId) || ligaId <= 0) redirect("/");

  const [{ data: inscricao }, { data: liga }, { data: patrocinadores }, { data: meu }] = await Promise.all([
    supabase
      .from("liga_membros")
      .select("patrocinador_id")
      .eq("liga_id", ligaId)
      .eq("usuario_id", perfil.id)
      .maybeSingle<{ patrocinador_id: number | null }>(),
    supabase.from("ligas").select("nome").eq("id", ligaId).maybeSingle<{ nome: string }>(),
    supabase.rpc("patrocinadores_da_liga", { p_liga: ligaId }),
    supabase.from("perfis").select("escudo").eq("id", perfil.id).maybeSingle<{ escudo: Escudo | null }>(),
  ]);
  if (!inscricao) redirect("/");
  // já escolheu antes: está trocando (pode trocar quando quiser)
  const atual = inscricao.patrocinador_id;
  const lista = (patrocinadores ?? []) as Patrocinador[];
  // o atual pode ter saído da lista (venceu ou foi desativado): continua aparecendo para manter
  if (atual && !lista.some((p) => p.id === atual)) {
    const { data: antigo } = await supabase.from("patrocinadores").select("*").eq("id", atual).maybeSingle<Patrocinador>();
    if (antigo) lista.push(antigo);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titulo">Seu uniforme na liga</h1>
        {atual ? (
          <p className="text-sm opacity-80">
            Troque o patrocínio da camisa na liga <strong>{liga?.nome ?? ""}</strong> quando quiser. A camisa e o escudo
            valem para todas as suas ligas.
          </p>
        ) : (
          <p className="text-sm opacity-80">
            Bem-vindo à liga <strong>{liga?.nome ?? ""}</strong>! Antes de jogar, confira a camisa e o escudo do{" "}
            <strong>{perfil.nome_time}</strong> e escolha o patrocínio que vai no peito da camisa nesta liga.
          </p>
        )}
      </div>
      <FormUniforme
        ligaId={ligaId}
        nomeTime={perfil.nome_time}
        camisa={perfil.camisa}
        escudo={meu?.escudo ?? null}
        patrocinadores={lista}
        atual={atual}
      />
    </div>
  );
}
