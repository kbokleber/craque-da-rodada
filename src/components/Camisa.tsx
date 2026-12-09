import type { Camisa as TipoCamisa } from "@/lib/futebol";

/** Desenho simples de camisa com o modelo e as cores escolhidas. */
export function Camisa({ camisa, tamanho = 64 }: { camisa: TipoCamisa; tamanho?: number }) {
  const { modelo, cor1, cor2 } = camisa;
  const id = `c${modelo}${cor1}${cor2}`.replace(/[^a-z0-9]/gi, "");
  const contorno =
    "M30 8 L44 4 Q50 12 56 4 L70 8 L92 22 L82 40 L72 34 L72 94 L28 94 L28 34 L18 40 L8 22 Z";

  return (
    <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} aria-hidden>
      <defs>
        <clipPath id={id}>
          <path d={contorno} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={cor1} />
        {modelo === "listrada" &&
          [20, 36, 52, 68, 84].map((x) => <rect key={x} x={x} y="0" width="8" height="100" fill={cor2} />)}
        {modelo === "faixa" && <rect x="0" y="42" width="100" height="16" fill={cor2} />}
        {modelo === "diagonal" && <polygon points="0,30 20,30 100,100 80,100" fill={cor2} transform="translate(-6,-14) scale(1.1)" />}
        {modelo === "metade" && <rect x="50" y="0" width="50" height="100" fill={cor2} />}
      </g>
      <path d={contorno} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth="2" />
      <path d="M44 4 Q50 12 56 4" fill="none" stroke={cor2} strokeWidth="3" />
    </svg>
  );
}
