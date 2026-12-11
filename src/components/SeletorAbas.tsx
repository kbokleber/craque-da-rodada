import Link from "next/link";

/** `curto` é o nome na grade (ex.: R12); `rotulo` aparece no topo (ex.: Rodada 12). */
type Item = { href: string; rotulo: string; curto?: string; ativo: boolean };

/**
 * Seletor para listas longas (ex.: rodadas): setas para a anterior/próxima e,
 * ao tocar no nome, todas as opções em grade, sem rolagem lateral.
 * `itens` vai do mais antigo para o mais novo ou vice-versa; as setas seguem a ordem da lista.
 */
export function SeletorAbas({ itens, titulo }: { itens: Item[]; titulo: string }) {
  const i = Math.max(
    0,
    itens.findIndex((x) => x.ativo),
  );
  const atual = itens[i];
  const anterior = itens[i - 1];
  const proximo = itens[i + 1];
  if (!atual) return null;

  const seta = (item: Item | undefined, simbolo: string, rotulo: string) =>
    item ? (
      <Link
        href={item.href}
        aria-label={`${rotulo}: ${item.rotulo}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-borda text-lg"
      >
        {simbolo}
      </Link>
    ) : (
      <span className="h-10 w-10 shrink-0" />
    );

  return (
    <details className="group rounded-2xl border border-borda bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-1.5 [&::-webkit-details-marker]:hidden">
        {seta(anterior, "‹", "Anterior")}
        <span className="flex-1 text-center">
          <span className="block text-[10px] uppercase tracking-wide opacity-60">{titulo}</span>
          <span className="font-bold">
            {atual.rotulo} <span className="text-xs opacity-60 transition group-open:rotate-180">▾</span>
          </span>
        </span>
        {seta(proximo, "›", "Próxima")}
      </summary>
      <div className="flex flex-wrap justify-center gap-1.5 border-t border-borda p-3">
        {itens.map((x) => (
          <Link
            key={x.href}
            href={x.href}
            className={`min-w-12 rounded-full border px-3 py-1 text-center text-sm ${
              x.ativo ? "border-destaque bg-destaque text-black" : "border-borda"
            }`}
          >
            {x.curto ?? x.rotulo}
          </Link>
        ))}
      </div>
    </details>
  );
}
