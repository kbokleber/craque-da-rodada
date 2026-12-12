"use client";

import { useActionState } from "react";
import { definirSenha } from "./actions";
import { SENHA_MINIMA } from "@/lib/senha";

export function FormSenha({ botao }: { botao: string }) {
  const [erro, acao, salvando] = useActionState(definirSenha, null);
  return (
    <form action={acao} className="space-y-3">
      <label className="block text-sm">
        Nova senha
        <input
          name="senha"
          type="password"
          autoComplete="new-password"
          minLength={SENHA_MINIMA}
          required
          className="campo mt-1"
        />
      </label>
      <label className="block text-sm">
        Repita a senha
        <input
          name="confirmacao"
          type="password"
          autoComplete="new-password"
          minLength={SENHA_MINIMA}
          required
          className="campo mt-1"
        />
      </label>
      <p className="text-xs opacity-70">Pelo menos {SENHA_MINIMA} caracteres.</p>
      <button className="botao w-full" disabled={salvando}>
        {salvando ? "Salvando..." : botao}
      </button>
      {erro && (
        <p className="text-sm text-red-400" role="alert">
          {erro}
        </p>
      )}
    </form>
  );
}
