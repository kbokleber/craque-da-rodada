import Link from "next/link";
import { patrocinadoresEmVigor } from "@/lib/vitrine";

/** Faixa compacta com as logos dos patrocinadores do campeonato (tela de escalação, em todas as rodadas). */
export async function FaixaPatrocinadores({ campeonatoId }: { campeonatoId: number }) {
  const patrocinadores = await patrocinadoresEmVigor(campeonatoId);
  if (!patrocinadores.length) return null;
  return (
    <div className="cartao px-3 py-2">
      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <span className="font-semibold opacity-80">Patrocinadores</span>
        <Link href="/patrocinar" className="underline opacity-70">
          Seja patrocinador
        </Link>
      </div>
      <ul className="flex gap-2 overflow-x-auto">
        {patrocinadores.map((p) => {
          const logo = (
            <span className="flex h-9 w-20 items-center justify-center rounded-md bg-white p-1" title={p.nome}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.logo_url} alt={p.nome} className="max-h-full max-w-full object-contain" />
            </span>
          );
          return (
            <li key={p.id} className="shrink-0">
              {p.link ? (
                <a href={p.link} target="_blank" rel="noopener noreferrer sponsored">
                  {logo}
                </a>
              ) : (
                logo
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
