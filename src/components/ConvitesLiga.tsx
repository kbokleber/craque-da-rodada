import type { SupabaseClient } from "@supabase/supabase-js";
import { BotaoAcao } from "@/components/BotaoAcao";
import { responderConviteLiga } from "@/app/convite/actions";

type Convite = { liga_id: number; liga: string; campeonato: string | null; taxa_inscricao: number | string };

/** Convites para outras ligas que o admin mandou pelo app: aceitar ou recusar. */
export async function ConvitesLiga({ supabase }: { supabase: SupabaseClient }) {
  const { data } = await supabase.rpc("meus_convites_liga");
  const convites = (data ?? []) as Convite[];
  if (!convites.length) return null;

  return (
    <>
      {convites.map((c) => {
        const taxa = Number(c.taxa_inscricao);
        return (
          <section key={c.liga_id} className="cartao space-y-3 border-destaque">
            <div>
              <p className="text-sm opacity-80">📩 Você foi convidado para a liga</p>
              <p className="text-lg font-bold">{c.liga}</p>
              <p className="text-xs opacity-70">
                {c.campeonato ? `${c.campeonato} · ` : ""}
                {taxa > 0
                  ? `inscrição de ${taxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
                  : "inscrição grátis"}
              </p>
            </div>
            <div className="flex gap-2">
              <BotaoAcao acao={responderConviteLiga.bind(null, c.liga_id, true)} className="botao flex-1">
                Aceitar
              </BotaoAcao>
              <BotaoAcao
                acao={responderConviteLiga.bind(null, c.liga_id, false)}
                className="botao-sec flex-1"
                confirmar={`Recusar o convite para a liga "${c.liga}"?`}
              >
                Recusar
              </BotaoAcao>
            </div>
          </section>
        );
      })}
    </>
  );
}
