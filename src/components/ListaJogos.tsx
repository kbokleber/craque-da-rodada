/* eslint-disable @next/next/no-img-element */
import type { Partida } from "@/lib/dados";

const AO_VIVO = ["IN_PLAY", "PAUSED", "LIVE"];

export function ListaJogos({ partidas }: { partidas: Partida[] }) {
  if (partidas.length === 0) return <p className="text-sm opacity-70">Jogos ainda não cadastrados.</p>;
  return (
    <ul className="divide-y divide-borda">
      {partidas.map((p) => {
        const placar = p.gols_mandante !== null && p.gols_visitante !== null;
        return (
          <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
            <Time t={p.mandante} />
            <div className="w-16 shrink-0 text-center sm:w-20">
              {placar ? (
                <span className="font-bold">
                  {p.gols_mandante} × {p.gols_visitante}
                </span>
              ) : (
                <span className="text-xs opacity-70">{quando(p.data_hora)}</span>
              )}
              {AO_VIVO.includes(p.status) && <div className="text-[10px] font-bold text-red-400">AO VIVO</div>}
              {p.status === "POSTPONED" && <div className="text-[10px] opacity-70">adiado</div>}
            </div>
            <Time t={p.visitante} direita />
          </li>
        );
      })}
    </ul>
  );
}

function Time({ t, direita }: { t: Partida["mandante"]; direita?: boolean }) {
  return (
    <div className={`min-w-0 flex-1 ${direita ? "text-right" : ""}`}>
      <div className={`flex items-center gap-2 ${direita ? "flex-row-reverse" : ""}`}>
        {t?.escudo_url ? (
          <img src={t.escudo_url} alt="" className="h-6 w-6 shrink-0 object-contain" loading="lazy" />
        ) : (
          <span className="h-6 w-6 shrink-0" />
        )}
        <span className="font-medium">{t?.sigla ?? "?"}</span>
      </div>
      {/* nome completo embaixo da sigla: ajuda a reconhecer times de fora (ex.: Premier League) */}
      {t?.nome && <div className="mt-0.5 break-words text-[11px] leading-tight opacity-70 sm:text-xs">{t.nome}</div>}
    </div>
  );
}

function quando(iso: string | null) {
  if (!iso) return "a definir";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
