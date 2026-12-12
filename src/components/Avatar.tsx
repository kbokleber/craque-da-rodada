"use client";

import { useState } from "react";
import { Camisa } from "@/components/Camisa";
import type { Camisa as TipoCamisa } from "@/lib/futebol";

/** Foto da ESPN, reserva de quem ainda não tem foto_url gravada (nem todo atleta tem; quando falta, a imagem não carrega). */
export const fotoEspn = (espnId?: number | null) =>
  espnId ? `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png` : null;

/**
 * Círculo do atleta: tenta a foto; sem foto, mostra o escudo do clube; sem escudo, a camisa na cor do clube.
 * Com foto, o escudo aparece pequeno no canto.
 */
export function Avatar({
  foto,
  escudo,
  camisa,
  tamanho = 48,
}: {
  foto?: string | null;
  escudo?: string | null;
  camisa: TipoCamisa;
  tamanho?: number;
}) {
  const [semFoto, setSemFoto] = useState(!foto);
  const [semEscudo, setSemEscudo] = useState(!escudo);
  const borda = camisa.cor1;

  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center rounded-full bg-[#10261b] shadow-[0_3px_6px_rgba(0,0,0,.45)]"
      style={{ width: tamanho, height: tamanho, boxShadow: `0 0 0 2px ${borda}, 0 3px 6px rgba(0,0,0,.45)` }}
    >
      {!semFoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={foto!}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-full bg-white/90 object-cover object-top"
          onError={() => setSemFoto(true)}
        />
      ) : !semEscudo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={escudo!}
          alt=""
          loading="lazy"
          className="h-[68%] w-[68%] object-contain"
          onError={() => setSemEscudo(true)}
        />
      ) : (
        <Camisa camisa={camisa} tamanho={Math.round(tamanho * 0.8)} />
      )}
      {!semFoto && escudo && !semEscudo && (
        <span
          className="absolute -bottom-0.5 -left-1 flex items-center justify-center rounded-full bg-[#10261b] p-0.5 ring-1 ring-white/30"
          style={{ width: tamanho * 0.42, height: tamanho * 0.42 }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={escudo} alt="" className="h-full w-full object-contain" onError={() => setSemEscudo(true)} />
        </span>
      )}
    </span>
  );
}

/**
 * Avatar de um atleta numa lista (pontuação, atletas da rodada...): foto gravada, senão a da ESPN, senão o escudo
 * do clube, senão a camisa na cor do clube.
 */
export function AvatarAtleta({
  atleta,
  clube,
  tamanho = 36,
}: {
  atleta: { foto_url?: string | null; espn_id?: number | null; posicao?: string };
  clube?: { cor?: string | null; escudo_url?: string | null } | null;
  tamanho?: number;
}) {
  // técnico não tem foto: fica com o escudo
  const foto = atleta.posicao === "TEC" ? null : (atleta.foto_url ?? fotoEspn(atleta.espn_id));
  return (
    <Avatar
      foto={foto}
      escudo={clube?.escudo_url}
      camisa={{ modelo: "lisa", cor1: clube?.cor ?? "#6b7280", cor2: "#ffffff" }}
      tamanho={tamanho}
    />
  );
}
