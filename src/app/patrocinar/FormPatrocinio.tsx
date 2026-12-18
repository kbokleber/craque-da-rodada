"use client";

import { useActionState, useEffect, useState } from "react";
import { validarTamanhoLogo } from "@/components/CampoLogo";
import { Camisa } from "@/components/Camisa";
import { nomeTemporada, type CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";
import { pedirPatrocinio } from "./actions";

export function FormPatrocinio({ campeonatos }: { campeonatos: CampeonatoPatrocinavel[] }) {
  const [msg, acao, enviando] = useActionState(pedirPatrocinio, null);
  const [logo, setLogo] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState("");
  useEffect(() => () => {
    if (logo) URL.revokeObjectURL(logo);
  }, [logo]);

  return (
    <form action={acao} className="space-y-4">
      <div className="cartao flex flex-wrap items-end justify-center gap-4">
        <Camisa
          camisa={{ modelo: "listrada", cor1: "#111827", cor2: "#ffffff" }}
          patrocinio={logo ? { nome: empresa, logo } : null}
          tamanho={120}
        />
        <Camisa
          camisa={{ modelo: "lisa", cor1: "#16a34a", cor2: "#ffffff" }}
          patrocinio={logo ? { nome: empresa, logo } : null}
          tamanho={120}
        />
        <p className="w-full text-center text-xs opacity-60">
          {logo ? "Assim a sua logo fica na camisa" : "Envie a logo para ver como fica na camisa"}
        </p>
      </div>

      <div className="cartao space-y-3">
        <label className="block text-sm">
          Nome da empresa
          <input
            name="empresa"
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
            className="campo mt-1"
            maxLength={60}
            required
          />
        </label>
        <label className="block text-sm">
          Logo (PNG, JPG ou WEBP, até 5 MB). Fundo branco ou de uma cor só é removido automaticamente; foto de fundo não.
          <input
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="campo mt-1"
            required
            onChange={(e) => {
              const arquivo = validarTamanhoLogo(e.currentTarget) ? e.target.files?.[0] : undefined;
              setLogo(arquivo ? URL.createObjectURL(arquivo) : null);
            }}
          />
        </label>
        <label className="block text-sm">
          Campeonato
          <select name="campeonato" className="campo mt-1" required defaultValue={campeonatos[0]?.id}>
            {campeonatos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} {nomeTemporada(c.temporada, c.virada_ano)} (todas as rodadas)
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Site ou Instagram (opcional)
          <input name="link" className="campo mt-1" placeholder="www.empresa.com.br" />
        </label>
        <label className="block text-sm">
          Seu nome
          <input name="nome" className="campo mt-1" maxLength={60} required />
        </label>
        <label className="block text-sm">
          E-mail
          <input name="email" type="email" className="campo mt-1" maxLength={120} required />
        </label>
        <label className="block text-sm">
          WhatsApp
          <input name="telefone" type="tel" className="campo mt-1" maxLength={30} required placeholder="(11) 99999-9999" />
        </label>
        {/* armadilha para robôs */}
        <input name="site_empresa" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      </div>

      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Enviando..." : "Continuar para o pagamento"}
      </button>
      {msg && <p className="text-sm text-red-400">{msg}</p>}
    </form>
  );
}
