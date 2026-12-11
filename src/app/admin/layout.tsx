import Link from "next/link";

const ABAS = [
  { href: "/admin/ligas", rotulo: "Ligas" },
  { href: "/admin/membros", rotulo: "Pessoas" },
  { href: "/admin", rotulo: "Jogo" },
  { href: "/admin/rodadas", rotulo: "Rodadas" },
  { href: "/admin/jogadores", rotulo: "Jogadores" },
  { href: "/admin/scouts", rotulo: "Scouts" },
  { href: "/admin/testes", rotulo: "Testes" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div>
      <h1 className="titulo mb-3">Administração</h1>
      <nav className="mb-4 sem-barra flex gap-2 overflow-x-auto pb-1">
        {ABAS.map((a) => (
          <Link key={a.href} href={a.href} className="shrink-0 rounded-full border border-borda px-4 py-1.5 text-sm">
            {a.rotulo}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
