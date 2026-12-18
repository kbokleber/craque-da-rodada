"use client";

import { useState } from "react";

/** Copia um texto (ex.: Pix copia e cola) com um toque. */
export function BotaoCopiar({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  return (
    <>
      <button
        type="button"
        className="botao w-full"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setFalhou(false);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
          } catch {
            setFalhou(true);
          }
        }}
      >
        {copiado ? "Copiado ✓" : rotulo}
      </button>
      {falhou && <p className="text-xs text-amber-300">Não deu para copiar. Selecione o código acima e copie.</p>}
    </>
  );
}
