/** Nome do cookie que guarda o código do convite até a pessoa confirmar o e-mail. */
export const COOKIE_CONVITE = "convite";

export const OPCOES_COOKIE_CONVITE = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: true,
  maxAge: 60 * 60 * 24 * 7,
  path: "/",
};

/** Códigos de convite são base64 url-safe; qualquer outra coisa é descartada. */
export function limparCodigo(codigo: unknown): string | null {
  if (typeof codigo !== "string") return null;
  const c = codigo.trim();
  return /^[A-Za-z0-9_-]{4,64}$/.test(c) ? c : null;
}
