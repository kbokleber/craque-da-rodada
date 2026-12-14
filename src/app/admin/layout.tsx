import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import { AvisoPagamentos } from "@/components/AvisoPagamentos";

const ABAS = [
  { href: "/admin/ligas", rotulo: "Ligas" },
  { href: "/admin/membros", rotulo: "Pessoas" },
  { href: "/admin", rotulo: "Jogo" },
  { href: "/admin/rodadas", rotulo: "Rodadas" },
  { href: "/admin/jogadores", rotulo: "Jogadores" },
  { href: "/admin/scouts", rotulo: "Scouts" },
  { href: "/admin/testes", rotulo: "Testes" },
  { href: "/admin/pagamentos", rotulo: "Pagamentos" },
  { href: "/admin/patrocinadores", rotulo: "Patrocinadores" },
  { href: "/admin/camisas", rotulo: "Camisas" },
  { href: "/admin/logs", rotulo: "Logs" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div>
      <h1 className="titulo mb-3">Administração</h1>
      <nav className="mb-4 flex flex-wrap gap-2">
        {ABAS.map((a) => (
          <Link key={a.href} href={a.href} className="rounded-full border border-borda px-4 py-1.5 text-sm">
            {a.rotulo}
          </Link>
        ))}
      </nav>
      <Suspense fallback={null}>
        <Aviso />
      </Suspense>
      {children}
    </div>
  );
}

async function Aviso() {
  const { supabase } = await exigirAdmin();
  return (
    <div className="mb-4">
      <AvisoPagamentos supabase={supabase} />
    </div>
  );
}
