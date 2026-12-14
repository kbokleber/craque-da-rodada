import type { Escudo as TipoEscudo, FormatoEscudo, SimboloEscudo } from "@/lib/futebol";

// viewBox 100x100
const FORMAS: Record<FormatoEscudo, string> = {
  classico: "M14 10 H86 V46 Q86 76 50 94 Q14 76 14 46 Z",
  moderno: "M50 5 Q68 14 87 14 V48 Q87 77 50 95 Q13 77 13 48 V14 Q32 14 50 5 Z",
  europeu: "M20 7 H80 Q88 7 88 15 V60 Q88 72 76 78 L50 94 L24 78 Q12 72 12 60 V15 Q12 7 20 7 Z",
  redondo: "M50 6 A44 44 0 1 1 49.99 6 Z",
};

function estrela(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const raio = i % 2 === 0 ? r : r * 0.42;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + raio * Math.cos(a)).toFixed(2)},${(cy + raio * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

function Simbolo({ simbolo, cor, contorno, sigla }: { simbolo: SimboloEscudo; cor: string; contorno: string; sigla?: string }) {
  const traco = { stroke: contorno, strokeWidth: 2.2, strokeLinejoin: "round" as const };
  switch (simbolo) {
    case "estrela":
      return <polygon points={estrela(50, 47, 20)} fill={cor} {...traco} />;
    case "bola":
      return (
        <g {...traco}>
          <circle cx="50" cy="47" r="18" fill="#fff" />
          <polygon points="50,39 57.6,44.5 54.7,53.5 45.3,53.5 42.4,44.5" fill="#111" stroke="none" />
          <path
            d="M50 39 V29.5 M57.6 44.5 L66.5 41 M54.7 53.5 L60 61.5 M45.3 53.5 L40 61.5 M42.4 44.5 L33.5 41"
            fill="none"
            strokeWidth="1.6"
            stroke="#111"
          />
        </g>
      );
    case "coroa":
      return (
        <g fill={cor} {...traco}>
          <path d="M30 58 L27 33 L39 44 L50 28 L61 44 L73 33 L70 58 Z" />
          <rect x="30" y="58" width="40" height="7" rx="1.5" />
        </g>
      );
    case "raio":
      return <path d="M56 24 L34 51 H48 L42 72 L67 43 H53 L60 24 Z" fill={cor} {...traco} />;
    case "trofeu":
      return (
        <g fill={cor} {...traco}>
          <path d="M33 31 H27 Q27 44 38 46 M67 31 H73 Q73 44 62 46" fill="none" strokeWidth="3.5" stroke={cor} />
          <path d="M36 27 H64 V38 Q64 54 50 56 Q36 54 36 38 Z" />
          <path d="M46 56 H54 V63 H61 V69 H39 V63 H46 Z" />
        </g>
      );
    case "sigla": {
      const texto = (sigla || "FC").slice(0, 3).toUpperCase();
      return (
        <text
          x="50"
          y="49"
          textAnchor="middle"
          dominantBaseline="middle"
          fontFamily="Arial Black, Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize={texto.length > 2 ? 22 : 28}
          fill={cor}
          stroke={contorno}
          strokeWidth="1.4"
          paintOrder="stroke"
        >
          {texto}
        </text>
      );
    }
  }
}

/** Escudo do time montado pelo usuário: formato, padrão, cores e símbolo. */
export function Escudo({ escudo, tamanho = 64 }: { escudo: TipoEscudo; tamanho?: number }) {
  const { formato, padrao, simbolo, cor1, cor2, cor3, sigla } = escudo;
  const forma = FORMAS[formato] ?? FORMAS.classico;
  const id = `e${formato}${padrao}${cor1}${cor2}`.replace(/[^a-z0-9]/gi, "");

  return (
    <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} aria-hidden>
      <defs>
        <clipPath id={`${id}-corte`}>
          <path d={forma} />
        </clipPath>
        <linearGradient id={`${id}-brilho`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".22" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}-corte)`}>
        <rect width="100" height="100" fill={cor1} />
        {padrao === "listras" &&
          [22, 42, 62, 82].map((x) => <rect key={x} x={x - 5} y="0" width="10" height="100" fill={cor2} />)}
        {padrao === "faixa" && <rect x="0" y="70" width="100" height="12" fill={cor2} />}
        {padrao === "diagonal" && <polygon points="0,18 18,0 100,82 82,100" fill={cor2} />}
        {padrao === "metade" && <rect x="50" y="0" width="50" height="100" fill={cor2} />}
        <rect width="100" height="100" fill={`url(#${id}-brilho)`} />
      </g>
      {/* borda dupla: filete na cor 2 e contorno escuro */}
      <path d={forma} fill="none" stroke={cor2} strokeWidth="9" clipPath={`url(#${id}-corte)`} />
      <path d={forma} fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="1" transform="translate(50 50) scale(.86) translate(-50 -50)" />
      <path d={forma} fill="none" stroke="rgba(0,0,0,.6)" strokeWidth="2" strokeLinejoin="round" />
      <Simbolo simbolo={simbolo} cor={cor3} contorno="rgba(0,0,0,.55)" sigla={sigla} />
    </svg>
  );
}
