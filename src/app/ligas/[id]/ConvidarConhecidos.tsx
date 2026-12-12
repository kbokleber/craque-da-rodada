"use client";

import { BotaoAcao } from "@/components/BotaoAcao";
import { FormAcao } from "@/components/FormAcao";
import { NomeTime } from "@/components/NomeTime";
import { cancelarConvite, convidarConhecido, convidarPorEmail } from "./actions";

export type Conhecido = { id: string; nome: string; nome_time: string | null; convidado: boolean };

/**
 * Convite direto sem expor desconhecidos: a lista só tem quem já divide outra liga com você.
 * Qualquer outra pessoa é convidada pelo e-mail exato.
 */
export function ConvidarConhecidos({ ligaId, conhecidos }: { ligaId: number; conhecidos: Conhecido[] }) {
  return (
    <div className="space-y-4">
      {conhecidos.length > 0 && (
        <ul className="divide-y divide-borda">
          {conhecidos.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  <NomeTime time={p.nome_time} dono={p.nome} />
                </div>
                {p.convidado && <div className="text-xs opacity-70">Convite enviado, aguardando aceitar</div>}
              </div>
              {p.convidado ? (
                <BotaoAcao acao={cancelarConvite.bind(null, ligaId, p.id)}>Cancelar</BotaoAcao>
              ) : (
                <BotaoAcao acao={convidarConhecido.bind(null, ligaId, p.id)} className="botao px-3 py-1.5 text-sm">
                  Convidar
                </BotaoAcao>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormAcao acao={convidarPorEmail} botao="Convidar por e-mail">
        <input type="hidden" name="liga_id" value={ligaId} />
        <label className="block text-sm">
          E-mail de quem já tem conta no app
          <input
            name="email"
            type="email"
            inputMode="email"
            required
            placeholder="amigo@email.com"
            className="campo mt-1"
            autoComplete="off"
          />
        </label>
      </FormAcao>
    </div>
  );
}
