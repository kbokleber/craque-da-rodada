"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  FORMATOS_ESCUDO,
  MODELOS_CAMISA,
  PADROES_ESCUDO,
  SIMBOLOS_ESCUDO,
  siglaDoTime,
  type Camisa as TipoCamisa,
  type Escudo as TipoEscudo,
} from "@/lib/futebol";
import { Camisa } from "@/components/Camisa";
import { Escudo } from "@/components/Escudo";

/**
 * Escolha da camisa (modelo e cores) e montagem do escudo. Usado em Meu time e ao entrar numa liga.
 * Manda os campos do formulário (modelo, cor1, cor2, escudo_*) para lerUniforme() no servidor.
 */
export function EditorUniforme({
  camisa,
  setCamisa,
  escudo,
  setEscudo,
  nomeTime,
}: {
  camisa: TipoCamisa;
  setCamisa: Dispatch<SetStateAction<TipoCamisa>>;
  escudo: TipoEscudo;
  setEscudo: Dispatch<SetStateAction<TipoEscudo>>;
  nomeTime: string;
}) {
  const mudarEscudo = (m: Partial<TipoEscudo>) => setEscudo((e) => ({ ...e, ...m }));

  return (
    <>
        <div className="cartao space-y-3">
          <p className="text-sm font-semibold">Camisa</p>
          <input type="hidden" name="modelo" value={camisa.modelo} />
          <div className="grid grid-cols-5 gap-2">
            {MODELOS_CAMISA.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCamisa((c) => ({ ...c, modelo: m.id }))}
                className={`flex flex-col items-center rounded-xl border p-1 text-[10px] ${
                  camisa.modelo === m.id ? "border-destaque" : "border-borda"
                }`}
              >
                <Camisa camisa={{ ...camisa, modelo: m.id }} tamanho={44} />
                {m.nome}
              </button>
            ))}
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm">
              Cor principal
              <input
                type="color"
                name="cor1"
                value={camisa.cor1}
                onChange={(e) => setCamisa((c) => ({ ...c, cor1: e.target.value }))}
                className="h-10 w-12 rounded"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Detalhe
              <input
                type="color"
                name="cor2"
                value={camisa.cor2}
                onChange={(e) => setCamisa((c) => ({ ...c, cor2: e.target.value }))}
                className="h-10 w-12 rounded"
              />
            </label>
          </div>
        </div>

        <div className="cartao space-y-3">
          <p className="text-sm font-semibold">Escudo</p>
          <input type="hidden" name="escudo_formato" value={escudo.formato} />
          <input type="hidden" name="escudo_padrao" value={escudo.padrao} />
          <input type="hidden" name="escudo_simbolo" value={escudo.simbolo} />
          <div className="grid grid-cols-4 gap-2">
            {FORMATOS_ESCUDO.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => mudarEscudo({ formato: f.id })}
                className={`flex flex-col items-center rounded-xl border p-1 text-[10px] ${
                  escudo.formato === f.id ? "border-destaque" : "border-borda"
                }`}
              >
                <Escudo escudo={{ ...escudo, formato: f.id }} tamanho={44} />
                {f.nome}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-2">
            {PADROES_ESCUDO.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => mudarEscudo({ padrao: p.id })}
                className={`flex flex-col items-center rounded-xl border p-1 text-[10px] ${
                  escudo.padrao === p.id ? "border-destaque" : "border-borda"
                }`}
              >
                <Escudo escudo={{ ...escudo, padrao: p.id }} tamanho={40} />
                {p.nome}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-2">
            {SIMBOLOS_ESCUDO.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() =>
                  mudarEscudo({ simbolo: s.id, sigla: escudo.sigla || siglaDoTime(nomeTime) })
                }
                className={`flex flex-col items-center rounded-xl border p-1 text-[10px] ${
                  escudo.simbolo === s.id ? "border-destaque" : "border-borda"
                }`}
              >
                <Escudo escudo={{ ...escudo, simbolo: s.id }} tamanho={36} />
                {s.nome}
              </button>
            ))}
          </div>
          {escudo.simbolo === "sigla" && (
            <label className="block text-sm">
              Sigla (até 3 letras)
              <input
                name="escudo_sigla"
                value={escudo.sigla ?? ""}
                onChange={(e) => mudarEscudo({ sigla: e.target.value.replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase() })}
                className="campo mt-1 uppercase"
                maxLength={3}
              />
            </label>
          )}
          {escudo.simbolo !== "sigla" && <input type="hidden" name="escudo_sigla" value={escudo.sigla ?? ""} />}
          <div className="flex flex-wrap gap-4">
            {(
              [
                ["cor1", "Fundo"],
                ["cor2", "Detalhe"],
                ["cor3", "Símbolo"],
              ] as const
            ).map(([campo, rotulo]) => (
              <label key={campo} className="flex items-center gap-2 text-sm">
                {rotulo}
                <input
                  type="color"
                  name={`escudo_${campo}`}
                  value={escudo[campo]}
                  onChange={(e) => mudarEscudo({ [campo]: e.target.value })}
                  className="h-10 w-12 rounded"
                />
              </label>
            ))}
          </div>
        </div>
    </>
  );
}
