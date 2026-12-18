"use client";

import { useActionState, useState } from "react";
import { escudoPadrao, type Camisa as TipoCamisa, type Escudo as TipoEscudo } from "@/lib/futebol";
import { Camisa, type Patrocinio } from "@/components/Camisa";
import { Escudo } from "@/components/Escudo";
import { EditorUniforme } from "@/components/EditorUniforme";
import { salvarPerfil } from "./actions";

type Props = {
  nome: string;
  nomeTime: string;
  clubeCoracao: string;
  camisa: TipoCamisa;
  escudo?: TipoEscudo | null;
  /** patrocínio da liga atual, só para a prévia da camisa */
  patrocinio?: Patrocinio | null;
  clubes: string[];
  primeiroAcesso?: boolean;
};

export function FormPerfil({ nome, nomeTime, clubeCoracao, camisa: inicial, escudo: escudoInicial, patrocinio, clubes, primeiroAcesso }: Props) {
  const [msg, acao, salvando] = useActionState(salvarPerfil, null);
  const [camisa, setCamisa] = useState(inicial);
  const [nomeDoTime, setNomeDoTime] = useState(nomeTime);
  const [escudo, setEscudo] = useState<TipoEscudo>(escudoInicial ?? escudoPadrao(inicial, nomeTime));

  return (
    <form action={acao} className="space-y-4">
      {primeiroAcesso && <input type="hidden" name="primeiro_acesso" value="1" />}

      <div className="cartao flex items-center gap-4">
        <Escudo escudo={escudo} tamanho={72} />
        <Camisa camisa={camisa} escudo={escudo} patrocinio={patrocinio} tamanho={88} />
        <div className="min-w-0">
          <div className="text-lg font-bold">{nomeDoTime || "Seu time"}</div>
          <div className="text-xs opacity-70">
            {primeiroAcesso ? "É assim que os outros vão ver você" : "Uniforme padrão, usado nas ligas novas"}
          </div>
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

      {!primeiroAcesso && (
        <p className="text-xs opacity-70">
          Esta é a camisa e o escudo padrão, usados quando você entrar numa liga nova. Cada liga tem o seu uniforme: para
          mudar numa liga, use <strong>Trocar</strong> em &quot;Seu uniforme&quot;, logo acima.
        </p>
      )}
      <EditorUniforme camisa={camisa} setCamisa={setCamisa} escudo={escudo} setEscudo={setEscudo} nomeTime={nomeDoTime} />

      <button className="botao w-full" disabled={salvando}>
        {salvando ? "Salvando..." : primeiroAcesso ? "Criar meu time" : "Salvar"}
      </button>
      {msg && <p className={`text-sm ${msg === "Salvo!" ? "text-verde" : "text-red-400"}`}>{msg}</p>}
    </form>
  );
}
