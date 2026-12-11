import Link from "next/link";
import { carregarSessao } from "@/lib/sessao";

export async function Navegacao() {
  // mesma sessão já carregada pela página: nenhuma chamada a mais ao banco
  const { dados } = await carregarSessao();
  const perfil = dados?.perfil;
  if (!perfil || !(perfil.is_admin || dados.membro)) return null;

  const itens = [
    { href: "/", rotulo: "Início", icone: "🏠" },
    { href: "/escalar", rotulo: "Escalar", icone: "📋" },
    { href: "/pontuacao", rotulo: "Pontos", icone: "📊" },
    { href: "/ranking", rotulo: "Ranking", icone: "🏆" },
    { href: "/perfil", rotulo: "Meu time", icone: "👤" },
    ...(perfil.is_admin ? [{ href: "/admin/ligas", rotulo: "Admin", icone: "⚙️" }] : []),
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-borda bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-xl justify-around">
        {itens.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="flex flex-col items-center px-2 py-2 text-xs">
              <span className="text-xl leading-none">{i.icone}</span>
              {i.rotulo}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
