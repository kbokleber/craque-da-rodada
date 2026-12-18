import QRCode from "qrcode";
import { gerarPixCopiaECola } from "@/lib/pix";
import { BotaoCopiar } from "./BotaoCopiar";

type Props = {
  liga: { id: number; nome: string; taxa_inscricao: number | string; chave_pix: string; instrucoes_pagamento: string };
  /** Quem vai pagar: entra no identificador do Pix, para o dono reconhecer no extrato se o banco mostrar. */
  usuarioId: string;
};

const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Pix da inscrição de uma liga: QR code e copia e cola com a chave do dono e o valor já preenchido.
 * O dinheiro cai direto na conta do dono, que confere o comprovante e dá baixa em "Pagamentos da liga".
 */
export async function PixLiga({ liga, usuarioId }: Props) {
  const valor = Number(liga.taxa_inscricao);
  const copiaCola = liga.chave_pix
    ? gerarPixCopiaECola({
        chave: liga.chave_pix,
        valor,
        nome: liga.nome,
        identificador: `CRAQUE${liga.id}${usuarioId.replace(/-/g, "").slice(0, 8)}`,
      })
    : null;
  const svg = copiaCola ? await QRCode.toString(copiaCola, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null;

  return (
    <div className="space-y-3 text-sm">
      <p>
        Inscrição: <strong className="text-destaque">{real(valor)}</strong>
      </p>
      {copiaCola && svg ? (
        <>
          <p>Abra o app do seu banco e leia o QR code, ou use o Pix copia e cola. O valor já vem preenchido.</p>
          <div
            role="img"
            aria-label="QR code do Pix"
            className="mx-auto h-52 w-52 rounded-xl bg-white p-2"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <p className="text-xs opacity-70">Pix copia e cola:</p>
          <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono text-xs">{copiaCola}</p>
          <BotaoCopiar texto={copiaCola} rotulo="Copiar código Pix" />
        </>
      ) : liga.chave_pix ? (
        <div>
          <p className="opacity-70">Chave Pix</p>
          <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{liga.chave_pix}</p>
        </div>
      ) : (
        <p className="opacity-70">O dono da liga ainda não cadastrou a chave Pix. Fale com ele.</p>
      )}
      {liga.chave_pix && copiaCola && (
        <p className="text-xs opacity-70">
          Chave: <span className="select-all break-all">{liga.chave_pix}</span>
        </p>
      )}
      <p className="rounded-xl bg-black/20 p-3 text-xs">
        Depois de pagar, mande o comprovante para o dono da liga (no grupo, por exemplo). Assim que ele der baixa, você
        entra na liga.
      </p>
      {liga.instrucoes_pagamento && <p className="whitespace-pre-line opacity-80">{liga.instrucoes_pagamento}</p>}
    </div>
  );
}
