import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirCadastrado } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormPerfil } from "@/app/perfil/FormPerfil";
import { nomeEhDoEmail } from "@/components/NomeTime";

export default function CadastroPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil } = await exigirCadastrado({ permitirSemTime: true });
  if (perfil.nome_time) redirect("/");
  const { data: clubes } = await supabase
    .from("clubes")
    .select("nome")
    // clube do coração: os brasileiros (campeonato 1)
    .eq("campeonato_id", 1)
    .eq("ativo", true)
    .eq("teste", false)
    .order("nome");

  return (
    <div className="space-y-4">
      <div className="text-center">
        <div className="text-4xl">👕</div>
        <h1 className="mt-2 text-2xl font-bold">Monte seu time</h1>
        <p className="text-sm opacity-80">Escolha o nome, a camisa e o time do coração. Dá para mudar depois.</p>
      </div>
      <FormPerfil
        nome={nomeEhDoEmail(perfil.nome, perfil.email) ? "" : perfil.nome}
        nomeTime=""
        clubeCoracao=""
        camisa={perfil.camisa}
        clubes={(clubes ?? []).map((c) => c.nome)}
        primeiroAcesso
      />
    </div>
  );
}
