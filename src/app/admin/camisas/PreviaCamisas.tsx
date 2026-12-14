"use client";

import { useState } from "react";
import { FORMATOS_ESCUDO, MODELOS_CAMISA, SIMBOLOS_ESCUDO, escudoPadrao, type Camisa as TipoCamisa } from "@/lib/futebol";
import { Camisa, type Patrocinio } from "@/components/Camisa";
import { Escudo } from "@/components/Escudo";

/** Logos de exemplo (empresas fictícias) só para testar o visual dos patrocínios. */
const EXEMPLOS: Patrocinio[] = [
  { nome: "KBO Soluções", logo: "/patrocinios-exemplo/kbo-solucoes.svg" },
  { nome: "Padaria Pão Quente", logo: "/patrocinios-exemplo/padaria-pao-quente.svg" },
  { nome: "Auto Peças Silva", logo: "/patrocinios-exemplo/auto-pecas-silva.svg" },
  { nome: "Academia Força Total", logo: "/patrocinios-exemplo/academia-forca-total.svg" },
];

const CORES: [string, string][] = [
  ["#16a34a", "#ffffff"],
  ["#111827", "#ffffff"],
  ["#dc2626", "#111827"],
  ["#1d4ed8", "#facc15"],
  ["#ffffff", "#16a34a"],
];

export function PreviaCamisas() {
  const [camisa, setCamisa] = useState<TipoCamisa>({ modelo: "lisa", cor1: "#16a34a", cor2: "#ffffff" });
  const [logo, setLogo] = useState<Patrocinio | null>(EXEMPLOS[0]);
  const [url, setUrl] = useState("");

  const [comEscudo, setComEscudo] = useState(true);
  const escudo = comEscudo ? { ...escudoPadrao(camisa, "Pelada FC"), cor3: "#facc15" } : null;
  const patrocinio = url.trim() ? { nome: "Logo de teste", logo: url.trim() } : logo;

  return (
    <div className="space-y-4">
      <div className="cartao text-sm">
        Prévia das camisas com a logo do patrocínio no peito. As logos são de empresas fictícias, só para testar o
        visual. Nada aqui é salvo. Cada pessoa monta o próprio escudo em Meu time.
      </div>

      <div className="cartao flex flex-wrap items-end justify-center gap-6">
        {[120, 88, 64, 40].map((t) => (
          <div key={t} className="text-center">
            <Camisa camisa={camisa} tamanho={t} patrocinio={patrocinio} escudo={escudo} />
            <div className="text-xs opacity-60">{t}px</div>
          </div>
        ))}
      </div>

      <div className="cartao space-y-3 text-sm">
        <div>
          <div className="mb-1 font-semibold">Patrocínio</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setLogo(null); setUrl(""); }}
              className={`rounded-lg border px-3 py-2 ${!patrocinio ? "border-white" : "border-borda"}`}
            >
              Sem logo
            </button>
            {EXEMPLOS.map((p) => (
              <button
                key={p.logo}
                type="button"
                title={p.nome}
                onClick={() => { setLogo(p); setUrl(""); }}
                className={`rounded-lg border bg-white p-1 ${patrocinio?.logo === p.logo ? "ring-2 ring-white" : "border-borda"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.logo} alt={p.nome} className="h-10 w-16 object-contain" />
              </button>
            ))}
          </div>
          <label className="mt-2 block">
            Ou cole o endereço de uma logo (PNG, SVG ou JPG)
            <input value={url} onChange={(e) => setUrl(e.target.value)} className="campo mt-1" placeholder="https://..." />
          </label>
        </div>

        <label className="flex items-center gap-2">
          <input type="checkbox" checked={comEscudo} onChange={(e) => setComEscudo(e.target.checked)} />
          Mostrar o escudo do time no peito
        </label>

        <div>
          <div className="mb-1 font-semibold">Modelo</div>
          <div className="flex flex-wrap gap-2">
            {MODELOS_CAMISA.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCamisa({ ...camisa, modelo: m.id })}
                className={`rounded-lg border p-1 text-xs ${camisa.modelo === m.id ? "border-white" : "border-borda"}`}
              >
                <Camisa camisa={{ ...camisa, modelo: m.id }} tamanho={48} />
                {m.nome}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 font-semibold">Cores</div>
          <div className="flex flex-wrap items-center gap-2">
            {CORES.map(([c1, c2]) => (
              <button
                key={c1 + c2}
                type="button"
                onClick={() => setCamisa({ ...camisa, cor1: c1, cor2: c2 })}
                className="h-8 w-8 rounded-full border border-borda"
                style={{ background: `linear-gradient(135deg, ${c1} 50%, ${c2} 50%)` }}
                aria-label={`Cores ${c1} e ${c2}`}
              />
            ))}
            <input type="color" value={camisa.cor1} onChange={(e) => setCamisa({ ...camisa, cor1: e.target.value })} />
            <input type="color" value={camisa.cor2} onChange={(e) => setCamisa({ ...camisa, cor2: e.target.value })} />
          </div>
        </div>
      </div>

      <div className="cartao">
        <div className="mb-2 text-sm font-semibold">Todos os modelos com todas as logos</div>
        <div className="grid grid-cols-5 gap-2">
          {EXEMPLOS.flatMap((p) =>
            MODELOS_CAMISA.map((m) => (
              <Camisa key={p.logo + m.id} camisa={{ ...camisa, modelo: m.id }} tamanho={72} patrocinio={p} escudo={escudo} />
            )),
          )}
        </div>
      </div>
      <div className="cartao">
        <div className="mb-2 text-sm font-semibold">Escudos com as mesmas cores</div>
        <div className="grid grid-cols-6 gap-2">
          {FORMATOS_ESCUDO.flatMap((f) =>
            SIMBOLOS_ESCUDO.map((s) => (
              <Escudo
                key={f.id + s.id}
                escudo={{ ...escudoPadrao(camisa, "Pelada FC"), formato: f.id, simbolo: s.id, cor3: "#facc15" }}
                tamanho={56}
              />
            )),
          )}
        </div>
      </div>
    </div>
  );
}
