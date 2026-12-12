"use client";

import { useEffect, useState } from "react";

export function LinkConvite({
  caminho,
  liga,
  campeonato,
  compacto = false,
}: {
  caminho: string;
  liga?: string;
  campeonato?: string | null;
  /** só os botões, sem o link escrito (lista de ligas) */
  compacto?: boolean;
}) {
  const [copiado, setCopiado] = useState(false);
  const [origem, setOrigem] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- origem só existe no navegador
  useEffect(() => setOrigem(window.location.origin), []);
  const url = `${origem}${caminho}`;
  const nomeLiga = liga ? ` "${liga}"${campeonato ? ` (${campeonato})` : ""}` : "";
  const texto =
    `Bora jogar o Craque da Rodada! Entre na liga${nomeLiga} por este link: ${url}\n\n` +
    "Já joga em outra liga do app? Abra o link e entre com a mesma conta.";

  return (
    <div className="space-y-2">
      {!compacto && <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono text-sm">{url}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className={compacto ? "botao-sec flex-1 px-3 py-1.5 text-sm" : "botao-sec flex-1"}
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopiado(true);
          }}
        >
          {copiado ? "Copiado!" : "Copiar convite"}
        </button>
        <a
          className={compacto ? "botao flex-1 px-3 py-1.5 text-sm" : "botao flex-1"}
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
