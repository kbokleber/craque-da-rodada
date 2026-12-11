"use client";

import { useActionState } from "react";
import { NOME_POSICAO, POSICOES, type Jogador } from "@/lib/futebol";
import { editarJogador, type Resultado } from "../actions";

export function EditarJogador({ jogador }: { jogador: Jogador }) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(editarJogador, null);
  return (
    <form action={acao} className="flex items-center gap-1">
      <input type="hidden" name="id" value={jogador.id} />
      <select name="posicao" defaultValue={jogador.posicao} className="campo w-24 px-1 py-1.5 text-xs" aria-label="Posição">
        {POSICOES.map((p) => (
          <option key={p} value={p}>
            {NOME_POSICAO[p]}
          </option>
        ))}
      </select>
      <input
        name="preco"
        defaultValue={String(jogador.preco)}
        inputMode="decimal"
        className="campo w-16 px-1 py-1.5 text-right text-xs"
        aria-label="Preço"
      />
      <label
        className="flex items-center gap-1 text-[10px] leading-tight opacity-80"
        title="Sem jogos na temporada o atleta fica fora do mercado. Marque para mostrar mesmo assim (ex.: contratação que ainda não estreou)."
      >
        <input type="checkbox" name="forcar_mercado" defaultChecked={!!jogador.forcar_mercado} />
        {jogador.jogos ?? 0}j
      </label>
      <button className="botao-sec px-2 py-1.5 text-xs" disabled={pendente} title={estado?.mensagem}>
        {pendente ? "..." : estado?.ok ? "✓" : "OK"}
      </button>
    </form>
  );
}
