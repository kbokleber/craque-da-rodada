import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Carregando } from "@/components/Carregando";
import { temSenha } from "@/lib/senha";
import { FormSenha } from "./FormSenha";

export default function SenhaPage({ searchParams }: PageProps<"/senha">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

/** Lê a sessão e a URL: dado da requisição, por isso fica dentro do Suspense. */
async function Conteudo({ searchParams }: { searchParams: PageProps<"/senha">["searchParams"] }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  const jaTem = temSenha(claims.user_metadata);
  const redefinir = params.redefinir === "1";
  const titulo = redefinir ? "Crie uma senha nova" : jaTem ? "Trocar senha" : "Crie sua senha";

  return (
    <div className="space-y-4">
      <div className="text-center">
        <div className="text-4xl">🔑</div>
        <h1 className="mt-2 text-2xl font-bold">{titulo}</h1>
        <p className="text-sm opacity-80">
          {jaTem || redefinir
            ? "Escolha a nova senha para entrar com e-mail e senha."
            : "Daqui para frente você entra com seu e-mail e esta senha, sem precisar de link no e-mail."}
        </p>
        {typeof claims.email === "string" && <p className="mt-1 text-sm text-verde">{claims.email}</p>}
      </div>
      <div className="cartao">
        <FormSenha botao={jaTem || redefinir ? "Salvar nova senha" : "Criar senha e entrar"} />
      </div>
      {jaTem && !redefinir && (
        <Link href="/perfil" className="botao-sec block w-full text-center">
          Voltar
        </Link>
      )}
    </div>
  );
}
