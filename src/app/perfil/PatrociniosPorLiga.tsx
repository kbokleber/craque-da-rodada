import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

type Linha = {
  liga_id: number;
  ligas: { nome: string } | null;
  patrocinadores: { nome: string; logo_url: string } | null;
};

/** Patrocínio da camisa em cada liga da pessoa, com o botão para trocar. */
export async function PatrociniosPorLiga({ supabase, usuarioId }: { supabase: SupabaseClient; usuarioId: string }) {
  const { data, error } = await supabase
    .from("liga_membros")
    .select("liga_id, ligas(nome), patrocinadores(nome, logo_url)")
    .eq("usuario_id", usuarioId)
    .order("entrou_em")
    .returns<Linha[]>();
  if (error || !data?.length) return null;

  return (
    <div className="cartao space-y-2">
      <p className="text-sm font-semibold">Patrocínio da camisa em cada liga</p>
      <ul className="divide-y divide-borda">
        {data.map((l) => (
          <li key={l.liga_id} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-white p-1">
              {l.patrocinadores && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.patrocinadores.logo_url} alt="" className="max-h-full max-w-full object-contain" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{l.ligas?.nome ?? "Liga"}</div>
              <div className="truncate text-xs opacity-70">{l.patrocinadores?.nome ?? "Sem patrocínio"}</div>
            </div>
            <Link href={`/ligas/${l.liga_id}/uniforme`} className="botao-sec shrink-0 px-3 py-1.5 text-sm">
              Trocar
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
