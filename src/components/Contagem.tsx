"use client";

import { useEffect, useState } from "react";

/** Contagem regressiva até o fechamento do mercado. */
export function Contagem({ ate }: { ate: string }) {
  const [agora, setAgora] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- relógio só existe no navegador
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (agora === null) return null;

  const falta = Math.max(0, new Date(ate).getTime() - agora);
  if (falta === 0) return <span className="font-bold text-red-400">Mercado fechado</span>;
  const d = Math.floor(falta / 86_400_000);
  const h = Math.floor((falta % 86_400_000) / 3_600_000);
  const m = Math.floor((falta % 3_600_000) / 60_000);
  const s = Math.floor((falta % 60_000) / 1000);
  return (
    <span className="font-mono font-bold text-destaque">
      {d > 0 && `${d}d `}
      {String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
    </span>
  );
}
