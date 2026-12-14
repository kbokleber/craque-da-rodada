"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { escudoPadrao, type Camisa as TipoCamisa, type Escudo as TipoEscudo, type Patrocinador } from "@/lib/futebol";
import { Camisa } from "@/components/Camisa";
import { Escudo } from "@/components/Escudo";
import { EditorUniforme } from "@/components/EditorUniforme";
import { salvarUniforme } from "./actions";

export function FormUniforme({
  ligaId,
  nomeTime,
  camisa: camisaInicial,
  escudo: escudoInicial,
  patrocinadores,
}: {
  ligaId: number;
  nomeTime: string;
  camisa: TipoCamisa;
  escudo: TipoEscudo | null;
  patrocinadores: Patrocinador[];
}) {
  const [msg, acao, salvando] = useActionState(salvarUniforme, null);
  const [camisa, setCamisa] = useState(camisaInicial);
  const [escudo, setEscudo] = useState<TipoEscudo>(escudoInicial ?? escudoPadrao(camisaInicial, nomeTime));
  // o padrão (KBO) já vem marcado
  const [escolhido, setEscolhido] = useState<number | null>(
    patrocinadores.find((p) => p.padrao)?.id ?? patrocinadores[0]?.id ?? null,
  );
  const patrocinador = patrocinadores.find((p) => p.id === escolhido) ?? null;

  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="liga" value={ligaId} />
      <input type="hidden" name="patrocinador" value={escolhido ?? ""} />

      <div className="cartao flex items-center justify-center gap-4">
        <Escudo escudo={escudo} tamanho={72} />
        <Camisa
          camisa={camisa}
          escudo={escudo}
          patrocinio={patrocinador ? { nome: patrocinador.nome, logo: patrocinador.logo_url } : null}
          tamanho={128}
        />
      </div>

      <div className="cartao space-y-3">
        <div>
          <p className="text-sm font-semibold">Patrocínio da camisa</p>
          <p className="text-xs opacity-70">Empresas da região que apoiam o jogo. A escolha vale para esta liga.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {patrocinadores.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setEscolhido(p.id)}
              aria-pressed={escolhido === p.id}
              className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs ${
                escolhido === p.id ? "border-destaque ring-2 ring-destaque" : "border-borda"
              }`}
            >
              <span className="flex h-14 w-full items-center justify-center rounded-lg bg-white p-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.logo_url} alt="" className="max-h-full max-w-full object-contain" />
              </span>
              <span className="truncate">{p.nome}</span>
            </button>
          ))}
        </div>
        <Link href="/patrocinar" className="block text-xs underline opacity-80">
          Tem uma empresa na região? Coloque a sua logo aqui
        </Link>
        {patrocinador?.link && (
          <a href={patrocinador.link} target="_blank" rel="noopener noreferrer" className="block text-xs underline opacity-80">
            Conhecer {patrocinador.nome}
          </a>
        )}
      </div>

      <EditorUniforme camisa={camisa} setCamisa={setCamisa} escudo={escudo} setEscudo={setEscudo} nomeTime={nomeTime} />

      <button className="botao w-full" disabled={salvando || !escolhido}>
        {salvando ? "Salvando..." : "Confirmar e entrar na liga"}
      </button>
      {msg && <p className="text-sm text-red-400">{msg}</p>}
    </form>
  );
}
