"use client";

import { useActionState } from "react";
import type { Resultado } from "@/app/admin/actions";

type Props = {
  acao: (estado: Resultado, form: FormData) => Promise<Resultado>;
  botao: string;
  children: React.ReactNode;
  className?: string;
};

/** Formulário com mensagem de retorno e botão que mostra "Salvando...". */
export function FormAcao({ acao, botao, children, className }: Props) {
  const [estado, executar, pendente] = useActionState(acao, null);
  return (
    <form action={executar} className={className ?? "space-y-3"}>
      {children}
      <button className="botao w-full" disabled={pendente}>
        {pendente ? "Salvando..." : botao}
      </button>
      {estado && (
        <p className={`text-sm ${estado.ok ? "text-verde" : "text-red-400"}`} role="status">
          {estado.mensagem}
        </p>
      )}
    </form>
  );
}
