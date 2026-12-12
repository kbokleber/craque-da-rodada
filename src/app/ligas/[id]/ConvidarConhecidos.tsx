"use client";

import { BotaoAcao } from "@/components/BotaoAcao";
import { FormAcao } from "@/components/FormAcao";
import { NomeTime } from "@/components/NomeTime";
import { cancelarConvite, cancelarConviteEmail, convidarConhecido, convidarPorEmail } from "./actions";

export type Conhecido = { id: string; nome: string; nome_time: string | null; convidado: boolean };

/**
 * Convite direto sem expor desconhecidos: a lista só tem quem já divide outra liga com você.
 * Qualquer outra pessoa é convidada pelo e-mail exato.
 */
export function ConvidarConhecidos({
  ligaId,
  conhecidos,
  emails,
}: {
  ligaId: number;
  conhecidos: Conhecido[];
  /** convites por e-mail ainda não aceitos (só o e-mail digitado: não revela se a conta existe) */
  emails: string[];
}) {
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
      {emails.length > 0 && (
        <ul className="divide-y divide-borda">
          {emails.map((e) => (
            <li key={e} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm">✉️ {e}</div>
                <div className="text-xs opacity-70">Convite por e-mail, aguardando</div>
              </div>
              <BotaoAcao acao={cancelarConviteEmail.bind(null, ligaId, e)}>Cancelar</BotaoAcao>
            </li>
          ))}
        </ul>
      )}
      <FormAcao acao={convidarPorEmail} botao="Convidar por e-mail">
        <input type="hidden" name="liga_id" value={ligaId} />
        <label className="block text-sm">
          Convidar pelo e-mail da pessoa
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
