"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/BotaoAcao";
import { NomeTime } from "@/components/NomeTime";
import { cancelarConviteLiga, convidarParaLiga } from "../../actions";

export type Cadastrado = { id: string; nome: string; nome_time: string | null; email: string; convidado: boolean };

/** Quem já tem conta no app e não está nesta liga: convida com um toque. */
export function ConvidarCadastrados({ ligaId, pessoas }: { ligaId: number; pessoas: Cadastrado[] }) {
  const [busca, setBusca] = useState("");
  const termo = busca.trim().toLowerCase();
  const lista = termo
    ? pessoas.filter((p) => `${p.nome} ${p.nome_time ?? ""} ${p.email}`.toLowerCase().includes(termo))
    : pessoas;

  if (!pessoas.length) return <p className="text-sm opacity-70">Todo mundo que tem conta já está nesta liga.</p>;

  return (
    <div className="space-y-2">
      {pessoas.length > 6 && (
        <input
          className="campo"
          placeholder="Buscar por nome, time ou e-mail"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      )}
      <ul className="divide-y divide-borda">
        {lista.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">
                <NomeTime time={p.nome_time} dono={p.nome} />
              </div>
              <div className="truncate text-xs opacity-70">
                {p.convidado ? "Convite enviado, aguardando aceitar" : p.email}
              </div>
            </div>
            {p.convidado ? (
              <BotaoAcao acao={cancelarConviteLiga.bind(null, ligaId, p.id)}>Cancelar</BotaoAcao>
            ) : (
              <BotaoAcao acao={convidarParaLiga.bind(null, ligaId, p.id)} className="botao px-3 py-1.5 text-sm">
                Convidar
              </BotaoAcao>
            )}
          </li>
        ))}
        {!lista.length && <li className="py-2 text-sm opacity-70">Ninguém encontrado.</li>}
      </ul>
    </div>
  );
}
