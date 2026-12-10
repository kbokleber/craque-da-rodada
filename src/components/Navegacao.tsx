import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export async function Navegacao() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: perfil }, { data: liberado }] = await Promise.all([
    supabase.from("perfis").select("is_admin").eq("id", user.id).maybeSingle(),
    supabase.rpc("eh_membro"),
  ]);
  if (!perfil || !liberado) return null;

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
