"use client";

import { usePathname } from "next/navigation";

/** Abas dos campeonatos; ao trocar, volta para a mesma tela já no outro campeonato. */
export function LinksCampeonato({ campeonatos, atual }: { campeonatos: { id: number; nome: string }[]; atual: number }) {
  const caminho = usePathname() || "/";
  // tela de um item específico (ex.: liga 3) não existe no outro campeonato: volta para a lista
  const volta = caminho.replace(/\/\d+$/, "");
  return (
    <nav className="mx-auto mb-4 flex w-full max-w-xl gap-2 overflow-x-auto px-4 pt-4" aria-label="Campeonato">
      {campeonatos.map((c) => (
        // link comum (não o <Link> do Next): a troca grava um cookie e a página inteira precisa recarregar
        <a
          key={c.id}
          href={`/campeonato/${c.id}?volta=${encodeURIComponent(volta || "/")}`}
          className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${
            c.id === atual ? "border-destaque bg-destaque font-semibold text-black" : "border-borda"
          }`}
        >
          ⚽ {c.nome}
        </a>
      ))}
    </nav>
  );
}
