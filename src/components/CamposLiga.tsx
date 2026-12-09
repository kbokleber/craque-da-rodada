import type { Liga } from "@/lib/dados";

/** Campos do formulário de liga (criar e editar). */
export function CamposLiga({ liga }: { liga?: Liga }) {
  return (
    <>
      <label className="block text-sm">
        Nome da liga
        <input name="nome" defaultValue={liga?.nome} required className="campo mt-1" placeholder="Ex.: Liga da Firma" />
      </label>
      <label className="block text-sm">
        Taxa de inscrição (R$). Use 0 para liga grátis.
        <input name="taxa_inscricao" inputMode="decimal" defaultValue={String(liga?.taxa_inscricao ?? 0)} className="campo mt-1" />
      </label>
      <label className="block text-sm">
        Chave Pix
        <input name="chave_pix" defaultValue={liga?.chave_pix} className="campo mt-1" />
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
