import type { Liga } from "@/lib/dados";

/** Campos do formulário de liga (criar e editar). */
export function CamposLiga({ liga, campeonatos }: { liga?: Liga; campeonatos?: { id: number; nome: string }[] }) {
  return (
    <>
      {campeonatos && (
        <label className="block text-sm">
          Campeonato
          <select name="campeonato_id" required defaultValue={campeonatos[0]?.id} className="campo mt-1">
            {campeonatos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs opacity-70">
            Não dá para trocar depois: a liga pontua as rodadas desse campeonato.
          </span>
        </label>
      )}
      <label className="block text-sm">
        Nome da liga
        <input name="nome" defaultValue={liga?.nome} required className="campo mt-1" placeholder="Ex.: Liga da Firma" />
      </label>
      <label className="block text-sm">
        Taxa de inscrição (R$). Use 0 para liga grátis.
        <input name="taxa_inscricao" inputMode="decimal" defaultValue={String(liga?.taxa_inscricao ?? 0)} className="campo mt-1" />
      </label>
      <label className="block text-sm">
        Sua chave Pix (para receber a inscrição)
        <input
          name="chave_pix"
          defaultValue={liga?.chave_pix}
          className="campo mt-1"
          placeholder="CPF, celular, e-mail ou chave aleatória"
        />
        <span className="mt-1 block text-xs opacity-70">
          O app monta o QR code com o valor da inscrição. O dinheiro cai direto na sua conta e você dá baixa em
          Pagamentos da liga.
        </span>
      </label>
      <label className="block text-sm">
        Instruções para quem ainda não pagou
        <textarea
          name="instrucoes_pagamento"
          defaultValue={liga?.instrucoes_pagamento}
          rows={2}
          className="campo mt-1"
          placeholder="Ex.: mande o comprovante no grupo"
        />
      </label>
    </>
  );
}
