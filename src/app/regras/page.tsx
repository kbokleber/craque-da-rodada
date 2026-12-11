import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { pontos } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";

export default function RegrasPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, config } = await exigirMembro();
  const { data: regras } = await supabase
    .from("regras_pontuacao")
    .select("sigla, descricao, pontos")
    .order("pontos", { ascending: false });

  return (
    <div className="space-y-4">
      <h1 className="titulo">Regras do jogo</h1>
      {config?.regras_texto && <div className="cartao whitespace-pre-line text-sm leading-relaxed">{config.regras_texto}</div>}
      <section className="cartao">
        <h2 className="mb-2 font-bold">Pontuação</h2>
        <ul className="divide-y divide-borda text-sm">
          {(regras ?? []).map((r) => (
            <li key={r.sigla} className="flex items-center gap-3 py-2">
              <span className="w-10 font-mono font-bold">{r.sigla}</span>
              <span className="flex-1">{r.descricao}</span>
              <span className={Number(r.pontos) >= 0 ? "text-verde" : "text-red-400"}>
                {Number(r.pontos) > 0 ? "+" : ""}
                {pontos(r.pontos)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs opacity-70">O capitão vale 1,5 vez a pontuação.</p>
      </section>
    </div>
  );
}
