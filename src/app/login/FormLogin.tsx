"use client";

import { useActionState } from "react";
import { enviarLink, type EstadoLogin } from "./actions";

export function FormLogin() {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(enviarLink, null);

  return (
    <form action={acao} className="space-y-3">
      <label className="block text-sm" htmlFor="email">
        Seu e-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        placeholder="voce@email.com"
        className="campo"
      />
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Enviando..." : "Receber link de acesso"}
      </button>
      {estado && (
        <p className={estado.ok ? "text-verde" : "text-red-400"} role="status">
          {estado.mensagem}
        </p>
      )}
    </form>
  );
}
