"use client";

import { useState } from "react";
import { Camisa } from "@/components/Camisa";
import type { Camisa as TipoCamisa } from "@/lib/futebol";

/** Foto da ESPN, reserva de quem ainda não tem foto_url gravada (nem todo atleta tem; quando falta, a imagem não carrega). */
export const fotoEspn = (espnId?: number | null) =>
  espnId ? `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png` : null;

/** Silhueta cinza de uma pessoa, usada quando o atleta não tem foto (ou a foto não carrega). */
function Silhueta() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full rounded-full" aria-hidden="true">
      <rect width="64" height="64" fill="#d4d7dc" />
      <circle cx="32" cy="25" r="11.5" fill="#9aa0a8" />
      <path d="M10 64c0-13.5 9.8-23 22-23s22 9.5 22 23z" fill="#9aa0a8" />
    </svg>
  );
}

/**
 * Círculo do atleta: tenta a foto; sem foto (ou se ela não carregar), mostra a silhueta cinza de uma pessoa.
 * O escudo do clube aparece pequeno no canto; sem escudo, a camisa na cor do clube.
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
  const selo = tamanho * 0.42;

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
      ) : (
        <Silhueta />
      )}
      <span
        className="absolute -bottom-0.5 -left-1 flex items-center justify-center rounded-full bg-[#10261b] overflow-hidden ring-1 ring-white/30"
        style={{ width: selo, height: selo }}
      >
        {escudo && !semEscudo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={escudo} alt="" className="h-full w-full object-contain" onError={() => setSemEscudo(true)} />
        ) : (
          <Camisa camisa={camisa} tamanho={Math.round(selo * 0.8)} />
        )}
      </span>
    </span>
  );
}

/**
 * Avatar de um atleta numa lista (pontuação, atletas da rodada...): foto gravada, senão a da ESPN, senão a silhueta
 * cinza; o escudo do clube (ou a camisa na cor do clube) fica no selo do canto.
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
  // técnico só tem a foto gravada (Fantasy Premier League ou API-Football); sem ela, fica com a silhueta
  const foto = atleta.foto_url ?? (atleta.posicao === "TEC" ? null : fotoEspn(atleta.espn_id));
  return (
    <Avatar
      foto={foto}
      escudo={clube?.escudo_url}
      camisa={{ modelo: "lisa", cor1: clube?.cor ?? "#6b7280", cor2: "#ffffff" }}
      tamanho={tamanho}
    />
  );
}
