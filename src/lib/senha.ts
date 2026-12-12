/** Marca nos dados do usuário (user_metadata) que ele já criou uma senha. */
export const MARCA_SENHA = "tem_senha";

export const SENHA_MINIMA = 8;

/** A pessoa já criou senha? Lê do user_metadata (do usuário ou das claims do token). */
export function temSenha(metadata: unknown): boolean {
  return !!metadata && typeof metadata === "object" && (metadata as Record<string, unknown>)[MARCA_SENHA] === true;
}
