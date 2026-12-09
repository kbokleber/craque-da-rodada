import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { salvarConfiguracao, salvarRegras, salvarRegrasTexto } from "./actions";
import { usoHoje } from "@/lib/apiFootball";

export default function AdminLiga() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, config } = await exigirAdmin();
  const usadas = await usoHoje(supabase);
  const { data: regras } = await supabase.from("regras_pontuacao").select("sigla, descricao, pontos").order("pontos", { ascending: false });

  return (
    <div className="space-y-6">
      <section className="cartao">
        <h2 className="mb-3 font-bold">Liga e inscrição</h2>
        <FormAcao acao={salvarConfiguracao} botao="Salvar configuração">
          <label className="block text-sm">
            Nome da liga
            <input name="nome_liga" defaultValue={config?.nome_liga} className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Taxa de inscrição (R$). Use 0 para liga gratuita.
            <input
              name="taxa_inscricao"
              inputMode="decimal"
              defaultValue={String(config?.taxa_inscricao ?? 0)}
              className="campo mt-1"
            />
          </label>
          <label className="block text-sm">
            Chave Pix para pagamento
            <input name="chave_pix" defaultValue={config?.chave_pix} className="campo mt-1" />
          </label>
          <label className="block text-sm">
            Instruções (aparece para quem ainda não pagou)
            <textarea
              name="instrucoes_pagamento"
              defaultValue={config?.instrucoes_pagamento}
              rows={3}
              className="campo mt-1"
              placeholder="Ex.: mande o comprovante no grupo do WhatsApp"
            />
          </label>
          <label className="block text-sm">
            Patrimônio inicial de cada time (F$)
            <input
              name="patrimonio_inicial"
              inputMode="decimal"
              defaultValue={String(config?.patrimonio_inicial ?? 100)}
              className="campo mt-1"
            />
          </label>
          <label className="block text-sm">
            Preço inicial de jogador novo (F$)
            <input
              name="preco_inicial"
              inputMode="decimal"
              defaultValue={String(config?.preco_inicial ?? 5)}
              className="campo mt-1"
            />
          </label>
          <label className="block text-sm">
            Limite de consultas por dia à API-Football (plano grátis: 100). Usadas hoje: {usadas}
            <input
              name="af_limite_diario"
              type="number"
              min={0}
              max={100}
              defaultValue={config?.af_limite_diario ?? 90}
              className="campo mt-1"
            />
          </label>
        </FormAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Regras do jogo</h2>
        <p className="mb-3 text-xs opacity-70">Aparece para todos na tela de Regras, junto com a tabela de pontuação.</p>
        <FormAcao acao={salvarRegrasTexto} botao="Salvar regras">
          <textarea name="regras_texto" defaultValue={config?.regras_texto} rows={10} className="campo" />
        </FormAcao>
      </section>

      <section className="cartao">
        <h2 className="mb-1 font-bold">Pontuação dos scouts</h2>
        <p className="mb-3 text-xs opacity-70">Quanto vale cada ação. O capitão pontua em dobro.</p>
        <FormAcao acao={salvarRegras} botao="Salvar pontuação" className="space-y-2">
          {(regras ?? []).map((r) => (
            <label key={r.sigla} className="flex items-center gap-3 text-sm">
              <span className="w-10 font-mono font-bold">{r.sigla}</span>
              <span className="flex-1">{r.descricao}</span>
              <input
                name={`regra_${r.sigla}`}
                defaultValue={String(r.pontos)}
                inputMode="decimal"
                className="campo w-20 py-2 text-right"
              />
            </label>
          ))}
        </FormAcao>
      </section>
    </div>
  );
}
