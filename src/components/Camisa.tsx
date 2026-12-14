import type { Camisa as TipoCamisa, Escudo as TipoEscudo } from "@/lib/futebol";
import { Escudo } from "@/components/Escudo";

/** Logo do patrocínio no peito da camisa. */
export type Patrocinio = { nome: string; logo: string };

// Camisa com mangas, gola e punhos. viewBox 100x100.
const CONTORNO =
  "M39 6 L50 15 L61 6 Q72 8 80 11 Q92 17 98 32 L85 42 L77 36 Q75 62 77 92 Q50 97 23 92 Q25 62 23 36 L15 42 L2 32 Q8 17 20 11 Q28 8 39 6 Z";
// lado de dentro da gola (aparece pela abertura do V)
const GOLA_DENTRO = "M39 6 L50 15 L61 6 Q50 10 39 6 Z";
// abaixo deste tamanho a logo fica ilegível: mostra só a camisa
const TAMANHO_MIN_LOGO = 44;

/** Desenho da camisa do time com o modelo, as cores escolhidas e (opcional) a logo do patrocínio no peito. */
export function Camisa({
  camisa,
  tamanho = 64,
  patrocinio,
  escudo,
}: {
  camisa: TipoCamisa;
  tamanho?: number;
  patrocinio?: Patrocinio | null;
  /** escudo do time, bordado no lado esquerdo do peito (direita de quem olha, como numa camisa de verdade) */
  escudo?: TipoEscudo | null;
}) {
  const { modelo, cor1, cor2 } = camisa;
  const id = `c${modelo}${cor1}${cor2}`.replace(/[^a-z0-9]/gi, "");
  const comLogo = !!patrocinio?.logo && tamanho >= TAMANHO_MIN_LOGO;
  const comEscudo = !!escudo && tamanho >= TAMANHO_MIN_LOGO;

  return (
    <svg
      viewBox="0 0 100 100"
      width={tamanho}
      height={tamanho}
      role={comLogo ? "img" : undefined}
      aria-label={comLogo ? `Patrocínio: ${patrocinio!.nome}` : undefined}
      aria-hidden={comLogo ? undefined : true}
    >
      <defs>
        <clipPath id={`${id}-corte`}>
          <path d={CONTORNO} />
        </clipPath>
        {/* volume do tecido: laterais mais escuras, brilho no meio */}
        <linearGradient id={`${id}-volume`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".32" />
          <stop offset=".26" stopColor="#000" stopOpacity="0" />
          <stop offset=".46" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset=".76" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".32" />
        </linearGradient>
        <linearGradient id={`${id}-barra`} x1="0" x2="0" y1="0" y2="1">
          <stop offset=".78" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".22" />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${id}-corte)`}>
        <rect width="100" height="100" fill={cor1} />
        {modelo === "listrada" &&
          [27, 39, 51, 63, 75].map((x) => <rect key={x} x={x - 3} y="0" width="6" height="100" fill={cor2} />)}
        {modelo === "faixa" && <rect x="0" y="40" width="100" height="14" fill={cor2} />}
        {modelo === "diagonal" && <polygon points="10,0 30,0 100,80 100,100 90,100" fill={cor2} />}
        {modelo === "metade" && <rect x="50" y="0" width="50" height="100" fill={cor2} />}

        {/* punhos das mangas */}
        <polygon points="98,32 85,42 82.4,38.6 95.4,28.6" fill={cor2} />
        <polygon points="2,32 15,42 17.6,38.6 4.6,28.6" fill={cor2} />

        <rect width="100" height="100" fill={`url(#${id}-volume)`} />
        <rect width="100" height="100" fill={`url(#${id}-barra)`} />
        {/* costuras das mangas */}
        <path d="M23 36 Q23 22 20 11 M77 36 Q77 22 80 11" stroke="#000" strokeOpacity=".22" strokeWidth="1.2" fill="none" />
        {/* dobras do tecido */}
        <path d="M30 60 Q33 72 30 88 M70 58 Q67 70 71 86" stroke="#000" strokeOpacity=".06" strokeWidth="4" fill="none" />
      </g>

      {/* gola em V */}
      <path d={GOLA_DENTRO} fill={cor1} />
      <path d={GOLA_DENTRO} fill="#000" fillOpacity=".45" />
      <path d="M38 6.5 L50 16.5 L62 6.5" fill="none" stroke={cor2} strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round" />
      <path d={CONTORNO} fill="none" stroke="rgba(0,0,0,.5)" strokeWidth="1.6" strokeLinejoin="round" />

      {comEscudo && (
        <g transform="translate(56 19)">
          <Escudo escudo={escudo!} tamanho={15} />
        </g>
      )}

      {/* patrocínio master: centro do peito, abaixo do escudo */}
      {comLogo && (
        <g>
          <rect x="34" y="39" width="32" height="21" rx="2.5" fill="#fff" fillOpacity=".95" />
          <rect x="34" y="39" width="32" height="21" rx="2.5" fill="none" stroke="#000" strokeOpacity=".15" strokeWidth=".8" />
          <image
            href={patrocinio!.logo}
            x="35.5"
            y="40.5"
            width="29"
            height="18"
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}
    </svg>
  );
}
