import { carregarSessao } from "@/lib/sessao";
import { LinksCampeonato } from "@/components/LinksCampeonato";

/** Topo de todas as telas: em qual campeonato a pessoa está. Só aparece para quem joga mais de um. */
export async function BarraCampeonato() {
  // mesma sessão já carregada pela página: nenhuma chamada a mais ao banco
  const { dados } = await carregarSessao();
  const perfil = dados?.perfil;
  if (!perfil || !(perfil.is_admin || dados.membro)) return null;
  const campeonatos = dados.campeonatos ?? [];
  if (campeonatos.length < 2) return null;
  return <LinksCampeonato campeonatos={campeonatos} atual={dados.campeonato?.id ?? campeonatos[0].id} />;
}
