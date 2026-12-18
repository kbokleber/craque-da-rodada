import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Camisa } from "@/components/Camisa";
import { escudoPadrao, type Camisa as TipoCamisa, type Escudo as TipoEscudo } from "@/lib/futebol";

type Linha = {
  liga_id: number;
  camisa: TipoCamisa | null;
  escudo: TipoEscudo | null;
  ligas: { nome: string } | null;
  patrocinadores: { nome: string; logo_url: string } | null;
};

/** Uniforme (camisa, escudo e patrocínio) de cada liga da pessoa, com o botão para trocar. */
export async function PatrociniosPorLiga({
  supabase,
  usuarioId,
  camisaPadrao,
  escudoDoPerfil,
  nomeTime,
}: {
  supabase: SupabaseClient;
  usuarioId: string;
  camisaPadrao: TipoCamisa;
  escudoDoPerfil: TipoEscudo | null;
  nomeTime: string;
}) {
  const { data, error } = await supabase
    .from("liga_membros")
    .select("liga_id, camisa, escudo, ligas(nome), patrocinadores(nome, logo_url)")
    .eq("usuario_id", usuarioId)
    .order("entrou_em")
    .returns<Linha[]>();
  if (error || !data?.length) return null;

  return (
    <div className="cartao space-y-2">
      <p className="text-sm font-semibold">Uniforme em cada liga</p>
      <ul className="divide-y divide-borda">
        {data.map((l) => {
          const camisa = l.camisa ?? camisaPadrao;
          const escudo = l.escudo ?? escudoDoPerfil ?? escudoPadrao(camisa, nomeTime);
          return (
            <li key={l.liga_id} className="flex items-center gap-3 py-2 text-sm">
              <Camisa
                camisa={camisa}
                escudo={escudo}
                patrocinio={l.patrocinadores ? { nome: l.patrocinadores.nome, logo: l.patrocinadores.logo_url } : null}
                tamanho={52}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{l.ligas?.nome ?? "Liga"}</div>
                <div className="truncate text-xs opacity-70">
                  Patrocínio: {l.patrocinadores?.nome ?? "nenhum"}
                </div>
              </div>
              <Link href={`/ligas/${l.liga_id}/uniforme`} className="botao-sec shrink-0 px-3 py-1.5 text-sm">
                Trocar
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
