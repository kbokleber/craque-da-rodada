"use client";

import { useEffect, useState } from "react";

export function LinkConvite({ caminho }: { caminho: string }) {
  const [copiado, setCopiado] = useState(false);
  const [origem, setOrigem] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- origem só existe no navegador
  useEffect(() => setOrigem(window.location.origin), []);
  const url = `${origem}${caminho}`;
  const texto = `Bora jogar o Craque da Rodada! Entre na liga por este link: ${url}`;

  return (
    <div className="space-y-2">
      <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono text-sm">{url}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="botao-sec flex-1"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopiado(true);
          }}
        >
          {copiado ? "Copiado!" : "Copiar link"}
        </button>
        <a
          className="botao flex-1"
          href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
          target="_blank"
          rel="noreferrer"
        >
          Mandar no WhatsApp
        </a>
      </div>
    </div>
  );
}
