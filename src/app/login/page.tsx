import { Suspense } from "react";
import { connection } from "next/server";
import { VitrinePatrocinadores } from "@/components/VitrinePatrocinadores";
import { cookies } from "next/headers";
import { FormLogin } from "./FormLogin";
import { COOKIE_CONVITE, limparCodigo } from "@/lib/convite";
import { buscarLigaDoConvite } from "@/lib/conviteServidor";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="flex min-h-[70vh] flex-col justify-center">
      <div className="mb-8 text-center">
        <div className="text-5xl">⚽</div>
        <h1 className="mt-2 text-3xl font-extrabold">
          Craque <span className="text-destaque">da Rodada</span>
        </h1>
        <p className="mt-2 text-sm opacity-80">
          O fantasy de futebol da nossa turma. Só entra quem tem o link de convite do grupo.
        </p>
      </div>
      <div className="cartao space-y-3">
        <Suspense fallback={<FormLogin />}>
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </div>
      <div className="mt-6">
        <Suspense fallback={null}>
          <Vitrine />
        </Suspense>
      </div>
    </div>
  );
}

/** Patrocinadores e a chamada para empresas: mudam no admin, então lê a cada acesso. */
async function Vitrine() {
  await connection();
  return <VitrinePatrocinadores />;
}

/** Lê o convite e o erro da URL/cookie: dado da requisição, por isso fica dentro do Suspense. */
async function Conteudo({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const convite =
    limparCodigo(params.convite) ?? limparCodigo((await cookies()).get(COOKIE_CONVITE)?.value);
  const erro = params.erro === "1";
  const liga = convite ? await buscarLigaDoConvite(convite) : null;

  return (
    <>
      {convite && (
        <p className="text-sm text-verde">
          ✓ Convite para a liga {liga ? <strong>{liga.nome}</strong> : "do grupo"}
          {liga?.campeonatos ? ` (${liga.campeonatos.nome})` : ""}. Entre na sua conta ou, se for a primeira vez,
          receba o link de acesso no e-mail.
        </p>
      )}
      {erro && (
        <p className="text-sm text-red-400" role="alert">
          Esse link de acesso não funcionou aqui (ele já foi usado, venceu ou foi aberto em outro navegador). Se já tem
          senha, entre com ela; se não, peça um novo link neste mesmo navegador.
        </p>
      )}
      <FormLogin convite={convite} />
    </>
  );
}
