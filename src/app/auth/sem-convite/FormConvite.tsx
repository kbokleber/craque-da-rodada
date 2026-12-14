"use client";

import { useActionState } from "react";
import { usarConvite } from "./actions";

export function FormConvite() {
  const [erro, acao, enviando] = useActionState(usarConvite, null);
  return (
    <form action={acao} className="space-y-3 text-left">
      <label className="block text-sm">
        Link do convite
        <input
          name="convite"
          required
          placeholder="https://craquerodada.../convite/..."
          className="campo mt-1"
          autoComplete="off"
        />
      </label>
      <button className="botao-sec w-full" disabled={enviando}>
        {enviando ? "Entrando..." : "Entrar na liga"}
      </button>
      {erro && (
        <p className="text-sm text-red-400" role="alert">
          {erro}
        </p>
      )}
    </form>
  );
}
