"use client";

import { useTransition } from "react";

type Props = {
  acao: () => Promise<unknown>;
  children: React.ReactNode;
  confirmar?: string;
  className?: string;
};

/** Botão que chama uma Server Action, com confirmação opcional. */
export function BotaoAcao({ acao, children, confirmar, className }: Props) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={pendente}
      className={className ?? "botao-sec px-3 py-1.5 text-sm"}
      onClick={() => {
        if (confirmar && !window.confirm(confirmar)) return;
        iniciar(async () => {
          const r = (await acao()) as { ok?: boolean; mensagem?: string } | undefined;
          if (r?.mensagem) window.alert(r.mensagem);
        });
      }}
    >
      {pendente ? "..." : children}
    </button>
  );
}
