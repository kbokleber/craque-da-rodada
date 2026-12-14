import { Suspense } from "react";
import Link from "next/link";
import { BotaoSair } from "@/components/BotaoSair";
import { FormConvite } from "./FormConvite";

/** Primeiro acesso sem liga: cria a própria liga ou entra numa pelo link de convite. */
export default function SemConvite({ searchParams }: PageProps<"/auth/sem-convite">) {
  return (
    <div className="cartao mt-10 space-y-5 text-center">
      <div className="text-4xl">⚽</div>
      <h1 className="text-xl font-bold">Bem-vindo ao Craque da Rodada</h1>
      <p className="text-sm opacity-80">
        Para jogar você precisa estar em uma liga. Crie a sua e chame a turma, ou entre na liga de alguém com o link
        de convite.
      </p>
      <Suspense>
        <AvisoInvalido searchParams={searchParams} />
      </Suspense>

      <section className="space-y-2">
        <Link href="/ligas/nova" className="botao block w-full">
          Criar minha liga
        </Link>
        <p className="text-xs opacity-70">Você vira o dono: manda o convite e confere quem entrou.</p>
      </section>

      <div className="flex items-center gap-3 text-xs opacity-60">
        <span className="h-px flex-1 bg-current" />
        ou
        <span className="h-px flex-1 bg-current" />
      </div>

      <section className="space-y-2">
        <p className="text-sm opacity-80">
          Recebeu um convite? Abra o link (você já está logado, então entra direto) ou cole aqui embaixo.
        </p>
        <FormConvite />
      </section>

      <BotaoSair />
    </div>
  );
}

/** O aviso lê searchParams: fica num Suspense para o resto da página continuar pré-renderizado. */
async function AvisoInvalido({ searchParams }: { searchParams: PageProps<"/auth/sem-convite">["searchParams"] }) {
  if ((await searchParams).invalido !== "1") return null;
  return (
    <p className="text-sm text-red-400" role="alert">
      Esse link de convite não vale mais. Peça um novo a quem te convidou ou crie a sua liga.
    </p>
  );
}
