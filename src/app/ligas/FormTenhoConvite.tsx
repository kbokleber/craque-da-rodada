"use client";

import { useActionState } from "react";
import { abrirConvite } from "./actions";

export function FormTenhoConvite() {
  const [erro, acao, enviando] = useActionState(abrirConvite, null);
  return (
    <form action={acao} className="space-y-2">
      <input
        name="convite"
        required
        placeholder="Cole aqui o link ou o código do convite"
        className="campo"
        autoComplete="off"
        autoCapitalize="off"
      />
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Abrindo..." : "Usar convite"}
      </button>
      {erro && (
        <p className="text-sm text-red-400" role="alert">
          {erro}
        </p>
      )}
    </form>
  );
}
