/**
 * Nome do time seguido do nome do dono ("AlfaiaFC · Kleber"), para todo mundo saber de quem é o time.
 * Sem nome de time, mostra só o nome da pessoa.
 */
export function NomeTime({ time, dono }: { time?: string | null; dono?: string | null }) {
  const t = time?.trim();
  const d = dono?.trim();
  if (!t) return <>{d || "—"}</>;
  return (
    <>
      {t}
      {d && <span className="font-normal opacity-60"> · {d}</span>}
    </>
  );
}

/** O nome atual é só o começo do e-mail (o padrão de quando a conta foi criada)? */
export function nomeEhDoEmail(nome: string, email: string) {
  return !nome.trim() || nome.trim().toLowerCase() === email.split("@")[0].toLowerCase();
}
