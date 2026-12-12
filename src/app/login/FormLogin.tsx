"use client";

import { useActionState, useState } from "react";
import { enviarLink, entrarComSenha, esqueciSenha, type EstadoLogin } from "./actions";

type Modo = "escolher" | "senha" | "link" | "esqueci";

export function FormLogin({ convite }: { convite?: string | null }) {
  // quem chega pelo convite escolhe: já tem conta (entra com senha) ou é a primeira vez (link no e-mail)
  const [modo, setModo] = useState<Modo>(convite ? "escolher" : "senha");
  const [email, setEmail] = useState("");

  if (modo === "escolher") {
    return (
      <div className="space-y-3">
        <button type="button" className="botao w-full" onClick={() => setModo("senha")}>
          Já tenho conta no Craque da Rodada
        </button>
        <button type="button" className="botao-sec w-full" onClick={() => setModo("link")}>
          É minha primeira vez
        </button>
        <p className="text-center text-xs opacity-70">
          Já joga em outra liga do app? Entre com seu e-mail e senha e você entra nesta liga na hora.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {modo === "senha" && <FormSenha convite={convite} email={email} setEmail={setEmail} />}
      {modo === "link" && <FormLink convite={convite} email={email} setEmail={setEmail} />}
      {modo === "esqueci" && <FormEsqueci convite={convite} email={email} setEmail={setEmail} />}

      <div className="space-y-1 border-t border-borda pt-3 text-center text-sm">
        {modo !== "senha" && (
          <button type="button" className="underline opacity-80" onClick={() => setModo("senha")}>
            Já tenho senha: entrar com e-mail e senha
          </button>
        )}
        {modo === "senha" && (
          <>
            <button type="button" className="block w-full underline opacity-80" onClick={() => setModo("esqueci")}>
              Esqueci minha senha
            </button>
            <button type="button" className="block w-full underline opacity-80" onClick={() => setModo("link")}>
              Primeiro acesso? Receber link por e-mail
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type PropsCampo = { email: string; setEmail: (v: string) => void };

function CampoEmail({ email, setEmail }: PropsCampo) {
  return (
    <>
      <label className="block text-sm" htmlFor="email">
        Seu e-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        placeholder="voce@email.com"
        className="campo"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </>
  );
}

function Mensagem({ estado }: { estado: EstadoLogin }) {
  if (!estado) return null;
  return (
    <p className={estado.ok ? "text-verde" : "text-red-400"} role="status">
      {estado.mensagem}
    </p>
  );
}

function FormSenha({ convite, ...campo }: PropsCampo & { convite?: string | null }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(entrarComSenha, null);
  return (
    <form action={acao} className="space-y-3">
      {convite && <input type="hidden" name="convite" value={convite} />}
      <CampoEmail {...campo} />
      <label className="block text-sm" htmlFor="senha">
        Sua senha
      </label>
      <input id="senha" name="senha" type="password" autoComplete="current-password" required className="campo" />
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Entrando..." : "Entrar"}
      </button>
      <Mensagem estado={estado} />
    </form>
  );
}

function FormLink({ convite, ...campo }: PropsCampo & { convite?: string | null }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(enviarLink, null);
  return (
    <form action={acao} className="space-y-3">
      {convite && <input type="hidden" name="convite" value={convite} />}
      <p className="text-xs opacity-70">
        No primeiro acesso você entra pelo link que chega no e-mail e já cria sua senha. Depois é só entrar com e-mail e
        senha.
      </p>
      <CampoEmail {...campo} />
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Enviando..." : "Receber link de acesso"}
      </button>
      <Mensagem estado={estado} />
      {estado?.ok && (
        <p className="text-xs opacity-70">
          Se o link abrir em outro navegador e pedir o login de novo, é só pedir outro link por lá.
        </p>
      )}
    </form>
  );
}

function FormEsqueci({ convite, ...campo }: PropsCampo & { convite?: string | null }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(esqueciSenha, null);
  return (
    <form action={acao} className="space-y-3">
      {convite && <input type="hidden" name="convite" value={convite} />}
      <p className="text-xs opacity-70">Mandamos um link no seu e-mail para você criar uma senha nova.</p>
      <CampoEmail {...campo} />
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Enviando..." : "Receber link para nova senha"}
      </button>
      <Mensagem estado={estado} />
    </form>
  );
}
