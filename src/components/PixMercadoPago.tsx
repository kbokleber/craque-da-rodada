"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  valor: string;
  /** null enquanto o Mercado Pago ainda gera o PIX (a página relê sozinha). */
  copiaCola: string | null;
  qr: string | null;
  expira: string;
};

/** PIX gerado no Mercado Pago: QR code, copia e cola, e a página se atualiza sozinha quando o pagamento cai. */
export function PixMercadoPago({ valor, copiaCola, qr, expira }: Props) {
  const router = useRouter();
  const [copiado, setCopiado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // o Mercado Pago avisa o site quando o PIX cai, e cada releitura também confere o pedido: não precisa clicar em nada
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 6000);
    return () => clearInterval(t);
  }, [router]);

  const hora = new Date(expira).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });

  if (!copiaCola) {
    return <p className="cartao text-sm">Gerando o PIX de {valor}... só um instante.</p>;
  }

  return (
    <div className="cartao space-y-3 text-sm">
      <p>
        Pague <strong>{valor}</strong> pelo PIX abaixo. Assim que o pagamento cair, esta página confirma sozinha, sem precisar clicar em nada.
      </p>
      {qr && (
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${qr}`} alt="QR code do PIX" className="h-52 w-52 rounded-xl bg-white p-2" />
        </div>
      )}
      <p className="text-xs opacity-70">PIX copia e cola:</p>
      <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono text-xs">{copiaCola}</p>
      <button
        type="button"
        className="botao w-full"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(copiaCola);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
          } catch {
            setMsg("Não deu para copiar. Selecione o código acima e copie.");
          }
        }}
      >
        {copiado ? "Copiado ✓" : "Copiar código PIX"}
      </button>
      {msg && <p className="text-xs text-amber-300">{msg}</p>}
      <p className="text-xs opacity-60">Este PIX vale até {hora}. Depois disso, é só voltar aqui que geramos outro.</p>
    </div>
  );
}
