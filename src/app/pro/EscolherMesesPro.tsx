"use client";

import { useState, useTransition } from "react";
import { MESES_PRO, reais, textoMeses, totalPro, totalProCampeonato } from "@/lib/pagamentosUtil";
import { gerarPixPro } from "./actions";

/** Escolhe por quantos meses quer o PRO e gera um PIX só com o total. */
type Campeonato = { nome: string; meses: number; desconto: number };

export function EscolherMesesPro({ precoMes, campeonato }: { precoMes: number; campeonato: Campeonato | null }) {
  const [plano, setPlano] = useState<number | "campeonato">(1);
  const totalCampeonato = campeonato ? totalProCampeonato(precoMes, campeonato.meses, campeonato.desconto) : 0;
  const total = plano === "campeonato" ? totalCampeonato : totalPro(precoMes, plano);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  return (
    <div className="cartao space-y-3 text-sm">
      <p>
        O PRO custa <strong>{reais(precoMes)}</strong> por mês. Escolha por quanto tempo e pague tudo num PIX só: ele é
        liberado na hora.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {MESES_PRO.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setPlano(m)}
            className={`rounded-xl border p-3 text-left ${plano === m ? "border-destaque bg-white/10" : "border-borda"}`}
          >
            <div className="font-semibold">{textoMeses(m)}</div>
            <div className="text-xs opacity-70">{reais(totalPro(precoMes, m))}</div>
          </button>
        ))}
        {campeonato && (
          <button
            type="button"
            onClick={() => setPlano("campeonato")}
            className={`col-span-2 rounded-xl border p-3 text-left ${
              plano === "campeonato" ? "border-destaque bg-white/10" : "border-borda"
            }`}
          >
            <div className="font-semibold">
              {campeonato.nome} inteiro{campeonato.desconto > 0 ? ` · ${campeonato.desconto}% de desconto` : ""}
            </div>
            <div className="text-xs opacity-70">
              {textoMeses(campeonato.meses)}, até a última rodada · {reais(totalCampeonato)}
              {campeonato.desconto > 0 && (
                <span className="ml-1 line-through opacity-60">{reais(totalPro(precoMes, campeonato.meses))}</span>
              )}
            </div>
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={pendente}
        className="botao w-full"
        onClick={() =>
          iniciar(async () => {
            const r = await gerarPixPro(plano);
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
