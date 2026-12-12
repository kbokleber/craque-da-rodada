"use client";

import { useActionState, useState } from "react";
import { MODELOS_CAMISA, type Camisa as TipoCamisa } from "@/lib/futebol";
import { Camisa } from "@/components/Camisa";
import { salvarPerfil } from "./actions";

type Props = {
  nome: string;
  nomeTime: string;
  clubeCoracao: string;
  camisa: TipoCamisa;
  clubes: string[];
  primeiroAcesso?: boolean;
};

export function FormPerfil({ nome, nomeTime, clubeCoracao, camisa: inicial, clubes, primeiroAcesso }: Props) {
  const [msg, acao, salvando] = useActionState(salvarPerfil, null);
  const [camisa, setCamisa] = useState(inicial);
  const [nomeDoTime, setNomeDoTime] = useState(nomeTime);

  return (
    <form action={acao} className="space-y-4">
      {primeiroAcesso && <input type="hidden" name="primeiro_acesso" value="1" />}

      <div className="cartao flex items-center gap-4">
        <Camisa camisa={camisa} tamanho={88} />
        <div>
          <div className="text-lg font-bold">{nomeDoTime || "Seu time"}</div>
          <div className="text-xs opacity-70">É assim que os outros vão ver você</div>
        </div>
      </div>

      <div className="cartao space-y-3">
        <label className="block text-sm">
          Seu nome
          <input name="nome" defaultValue={nome} className="campo mt-1" maxLength={40} required placeholder="Como seus amigos te conhecem" />
          <span className="mt-1 block text-xs opacity-60">Aparece ao lado do nome do time no ranking.</span>
        </label>
        <label className="block text-sm">
          Nome do time
          <input
            name="nome_time"
            value={nomeDoTime}
            onChange={(e) => setNomeDoTime(e.target.value)}
            className="campo mt-1"
            maxLength={40}
            required
            placeholder="Ex.: Pelada FC"
          />
        </label>
        <label className="block text-sm">
          Time do coração
          <input
            name="clube_coracao"
            defaultValue={clubeCoracao}
            list="lista-clubes"
            className="campo mt-1"
            maxLength={40}
            placeholder="Para quem você torce?"
          />
          <datalist id="lista-clubes">
            {clubes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
      </div>

      <div className="cartao space-y-3">
        <p className="text-sm font-semibold">Camisa</p>
        <input type="hidden" name="modelo" value={camisa.modelo} />
        <div className="grid grid-cols-5 gap-2">
          {MODELOS_CAMISA.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setCamisa((c) => ({ ...c, modelo: m.id }))}
              className={`flex flex-col items-center rounded-xl border p-1 text-[10px] ${
                camisa.modelo === m.id ? "border-destaque" : "border-borda"
              }`}
            >
              <Camisa camisa={{ ...camisa, modelo: m.id }} tamanho={44} />
              {m.nome}
            </button>
          ))}
        </div>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 text-sm">
            Cor principal
            <input
              type="color"
              name="cor1"
              value={camisa.cor1}
              onChange={(e) => setCamisa((c) => ({ ...c, cor1: e.target.value }))}
              className="h-10 w-12 rounded"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            Detalhe
            <input
              type="color"
              name="cor2"
              value={camisa.cor2}
              onChange={(e) => setCamisa((c) => ({ ...c, cor2: e.target.value }))}
              className="h-10 w-12 rounded"
            />
          </label>
        </div>
      </div>

      <button className="botao w-full" disabled={salvando}>
        {salvando ? "Salvando..." : primeiroAcesso ? "Criar meu time" : "Salvar"}
      </button>
      {msg && <p className={`text-sm ${msg === "Salvo!" ? "text-verde" : "text-red-400"}`}>{msg}</p>}
    </form>
  );
}
