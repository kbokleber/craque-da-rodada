"use client";

import { useEffect, useRef } from "react";
import { confirmarLink } from "./actions";

/** O link do e-mail chega aqui com a sessão depois do "#": lê no navegador e entra. */
export default function ConfirmarPage() {
  const feito = useRef(false);

  useEffect(() => {
    if (feito.current) return;
    feito.current = true;

    const hash = new URLSearchParams(window.location.hash.slice(1));
    const busca = new URLSearchParams(window.location.search);
    // tira os tokens da barra de endereço
    window.history.replaceState(null, "", window.location.pathname);

    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const convite = busca.get("convite");
    const redefinir = busca.get("redefinir") === "1" || hash.get("type") === "recovery";

    if (!accessToken || !refreshToken) {
      if (hash.get("error")) console.warn("[login] link do e-mail:", hash.get("error_code"), hash.get("error_description"));
      const erro = new URL("/login", window.location.origin);
      erro.searchParams.set("erro", "1");
      if (convite) erro.searchParams.set("convite", convite);
      window.location.replace(erro);
      return;
    }

    confirmarLink({ accessToken, refreshToken, convite, redefinir })
      .then((destino) => window.location.replace(destino))
      .catch(() => window.location.replace("/login?erro=1"));
  }, []);

  return (
    <div className="mt-20 text-center">
      <div className="text-4xl">⚽</div>
      <p className="mt-3 text-sm opacity-80">Entrando...</p>
    </div>
  );
}
