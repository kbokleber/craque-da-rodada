"use client";

import { useState, useTransition } from "react";
import { excluirLiga } from "@/app/ligas/[id]/actions";

type Props = {
  ligaId: number;
  nome: string;
  participantes?: number;
  /** para onde ir depois de excluir; sem isso fica na página (a lista se atualiza) */
  voltarPara?: string;
  className?: string;
  children?: React.ReactNode;
};

/** Exclusão de liga com confirmação forte: explica o que se perde e pede para digitar o nome da liga. */
export function BotaoExcluirLiga({ ligaId, nome, participantes, voltarPara, className, children }: Props) {
  const [aberto, setAberto] = useState(false);
  const [digitado, setDigitado] = useState("");
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const confere = digitado.trim().toLowerCase() === nome.trim().toLowerCase();

  function fechar() {
    setAberto(false);
    setDigitado("");
    setErro("");
  }

  return (
    <>
      <button
        type="button"
        className={className ?? "botao-sec px-3 py-1.5 text-sm text-red-400"}
        onClick={() => setAberto(true)}
      >
        {children ?? "🗑️ Excluir"}
      </button>

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && !pendente && fechar()}
        >
          <div className="cartao w-full max-w-md space-y-3 text-left">
            <h2 className="text-lg font-bold text-red-400">Excluir a liga &quot;{nome}&quot;?</h2>
            <p className="text-sm">Isso não tem volta. Serão apagados de vez:</p>
            <ul className="list-disc space-y-1 pl-5 text-sm opacity-90">
              <li>a liga e o ranking dela{participantes != null ? ` (${participantes} participante(s) saem)` : ""};</li>
              <li>os pagamentos de inscrição marcados nesta liga;</li>
              <li>os convites pendentes (link e e-mail);</li>
              <li>os patrocínios cadastrados só para esta liga.</li>
            </ul>
            <p className="text-xs opacity-70">
              Os times das pessoas continuam existindo e seguem valendo nas outras ligas do mesmo campeonato.
            </p>
            <label className="block space-y-1 text-sm">
              <span>
                Para confirmar, digite o nome da liga: <strong>{nome}</strong>
              </span>
              <input
                className="campo w-full"
                value={digitado}
                onChange={(e) => setDigitado(e.target.value)}
                autoFocus
                autoComplete="off"
                disabled={pendente}
              />
            </label>
            {erro && <p className="text-sm text-red-400">{erro}</p>}
            <div className="flex gap-2">
              <button type="button" className="botao-sec flex-1" onClick={fechar} disabled={pendente}>
                Cancelar
              </button>
              <button
                type="button"
                className="flex-1 rounded-xl bg-red-600 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!confere || pendente}
                onClick={() =>
                  iniciar(async () => {
                    const r = await excluirLiga(ligaId, digitado, voltarPara);
                    if (r && !r.ok) setErro(r.mensagem);
                    else fechar();
                  })
                }
              >
                {pendente ? "Excluindo..." : "Excluir para sempre"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
