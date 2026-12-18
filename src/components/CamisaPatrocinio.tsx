"use client";

import { useEffect, useState } from "react";
import { Camisa } from "@/components/Camisa";

// camisa branca e lisa: a logo da empresa aparece sem disputar com as cores do time
const BRANCA = { modelo: "lisa", cor1: "#ffffff", cor2: "#1f2937" } as const;

/** Prévia da logo do patrocinador numa camisa branca, com botão para ampliar em tela cheia. */
export function CamisaPatrocinio({ nome, logo, tamanho = 180 }: { nome: string; logo: string | null; tamanho?: number }) {
  const [ampliada, setAmpliada] = useState(false);
  useEffect(() => {
    if (!ampliada) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && setAmpliada(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [ampliada]);
  const patrocinio = logo ? { nome, logo } : null;

  return (
    <>
      <button
        type="button"
        onClick={() => logo && setAmpliada(true)}
        className="group flex flex-col items-center gap-1"
        disabled={!logo}
        aria-label="Ampliar a camisa"
      >
        <Camisa camisa={BRANCA} patrocinio={patrocinio} tamanho={tamanho} />
        {logo && <span className="text-xs underline opacity-80 group-hover:opacity-100">🔍 Ampliar</span>}
      </button>

      {ampliada && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Camisa com a logo ${nome}`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/85 p-4"
          onClick={() => setAmpliada(false)}
        >
          <Camisa camisa={BRANCA} patrocinio={patrocinio} tamanho={Math.min(520, typeof window === "undefined" ? 520 : window.innerWidth - 32)} />
          <button type="button" className="botao-sec px-4 py-2 text-sm" onClick={() => setAmpliada(false)}>
            Fechar
          </button>
        </div>
      )}
    </>
  );
}
