import Link from "next/link";
import { campeonatoParaPatrocinar, patrocinadoresEmVigor } from "@/lib/vitrine";

/** Logos dos patrocinadores em vigor e a chamada "Seja patrocinador" (início e login). */
export async function VitrinePatrocinadores({ campeonatoId, nomeCampeonato }: { campeonatoId?: number; nomeCampeonato?: string }) {
  const [patrocinadores, oferta] = await Promise.all([
    patrocinadoresEmVigor(campeonatoId),
    campeonatoParaPatrocinar(campeonatoId),
  ]);

  return (
    <section className="space-y-3">
      {patrocinadores.length > 0 && (
        <div className="cartao">
          <h2 className="mb-2 text-sm font-bold">
            Patrocinadores{nomeCampeonato ? ` · ${nomeCampeonato}` : ""}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {patrocinadores.map((p) => {
              const logo = (
                <span className="flex h-12 w-24 items-center justify-center rounded-lg bg-white p-1.5" title={p.nome}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.logo_url} alt={p.nome} className="max-h-full max-w-full object-contain" />
                </span>
              );
              return (
                <li key={p.id}>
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
      )}

      <Link href="/patrocinar" className="cartao block border-destaque">
        <p className="font-bold">📣 Seja patrocinador</p>
        <p className="mt-1 text-sm opacity-80">
          Coloque a marca da sua empresa no peito da camisa dos times{oferta ? ` do ${oferta}` : ""}. Ela aparece no jogo
          em todas as rodadas da temporada, para todo mundo das ligas desse campeonato. O patrocínio vale uma temporada.
        </p>
        <span className="botao mt-3 w-full">Quero patrocinar</span>
      </Link>
    </section>
  );
}
