import { cookies } from "next/headers";
import { FormLogin } from "./FormLogin";
import { COOKIE_CONVITE, limparCodigo } from "@/lib/convite";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const convite =
    limparCodigo(params.convite) ?? limparCodigo((await cookies()).get(COOKIE_CONVITE)?.value);
  const erro = params.erro === "1";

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
        {convite && <p className="text-sm text-verde">✓ Convite reconhecido. Digite seu e-mail para entrar na liga.</p>}
        {erro && (
          <p className="text-sm text-red-400" role="alert">
            Esse link de acesso não funcionou aqui (ele já foi usado, venceu ou foi aberto em outro navegador). Peça um
            novo link abaixo, neste mesmo navegador.
          </p>
        )}
        <FormLogin convite={convite} />
      </div>
    </div>
  );
}
