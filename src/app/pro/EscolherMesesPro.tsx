"use client";

import { useState, useTransition } from "react";
import { MESES_COM_DESCONTO, MESES_PRO, precoPlano, reais, textoMeses, totalPro } from "@/lib/pagamentosUtil";
import { gerarPixPro } from "./actions";

/** Escolhe por quantos meses quer o PRO (12 com desconto) e gera um PIX só com o total. */
export function EscolherMesesPro({ precoMes, desconto12 }: { precoMes: number; desconto12: number }) {
  const [meses, setMeses] = useState<number>(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const total = precoPlano(precoMes, meses, desconto12);

  return (
    <div className="cartao space-y-3 text-sm">
      <p>
        O PRO custa <strong>{reais(precoMes)}</strong> por mês. Escolha por quanto tempo e pague tudo num PIX só: ele é
        liberado na hora e vale em todos os campeonatos.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {MESES_PRO.map((m) => {
          const comDesconto = m === MESES_COM_DESCONTO && desconto12 > 0;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMeses(m)}
              className={`rounded-xl border p-3 text-left ${meses === m ? "border-destaque bg-white/10" : "border-borda"}`}
            >
              <div className="font-semibold">
                {textoMeses(m)}
                {comDesconto && <span className="ml-1 text-xs text-verde">{desconto12}% off</span>}
              </div>
              <div className="text-xs opacity-70">
                {reais(precoPlano(precoMes, m, desconto12))}
                {comDesconto && <span className="ml-1 line-through opacity-60">{reais(totalPro(precoMes, m))}</span>}
              </div>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={pendente}
        className="botao w-full"
        onClick={() =>
          iniciar(async () => {
            const r = await gerarPixPro(meses);
            setMsg(r?.mensagem ?? null);
          })
        }
      >
        {pendente ? "Gerando o PIX..." : `Pagar ${reais(total)} com PIX`}
      </button>
      {msg && <p className="text-xs text-red-400">{msg}</p>}
    </div>
  );
}
