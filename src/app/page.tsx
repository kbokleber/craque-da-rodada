import Link from "next/link";
import { VitrinePatrocinadores } from "@/components/VitrinePatrocinadores";
import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { NOME_STATUS, partidasDaRodada } from "@/lib/dados";
import { ListaJogos } from "@/components/ListaJogos";
import { Contagem } from "@/components/Contagem";
import { dataHora, escudoPadrao, moeda, pontos, type Camisa as TipoCamisa, type Escudo as TipoEscudo } from "@/lib/futebol";
import { BotaoPro } from "@/components/BotaoPro";
import { Carregando } from "@/components/Carregando";
import { Camisa } from "@/components/Camisa";
import { Escudo } from "@/components/Escudo";
import { NomeTime, nomeEhDoEmail } from "@/components/NomeTime";
import { ConvitesLiga } from "@/components/ConvitesLiga";
import { AvisoPagamentos } from "@/components/AvisoPagamentos";

export default function Inicio() {
  return (
    <Suspense fallback={<Carregando />}>
      <Painel />
    </Suspense>
  );
}

async function Painel() {
  const { supabase, perfil, rodada, ligas, camp, campeonato } = await exigirMembro();
  const liga = ligas[0];

  // tudo em paralelo: uma ida ao banco em vez de quatro em fila
  const [{ data: minha }, jogos, { data: ranking }, { data: meuEscudo }, { data: inscricao }, { data: proxima }] = await Promise.all([
    rodada
      ? supabase
          .from("escalacoes")
          .select("pontos, formacao, custo")
          .eq("usuario_id", perfil.id)
          .eq("campeonato_id", camp)
          .eq("rodada", rodada.numero)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    rodada ? partidasDaRodada(supabase, camp, rodada.numero) : Promise.resolve([]),
    liga
      ? supabase
          .from("ranking_liga")
          .select("usuario_id, nome, nome_time, pontos")
          .eq("liga_id", liga.id)
          .order("pontos", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
    supabase.from("perfis").select("escudo").eq("id", perfil.id).maybeSingle<{ escudo: TipoEscudo | null }>(),
    // uniforme e patrocínio da camisa na liga mostrada aqui
    liga
      ? supabase
          .from("liga_membros")
          .select("camisa, escudo, patrocinadores(nome, logo_url, link)")
          .eq("liga_id", liga.id)
          .eq("usuario_id", perfil.id)
          .maybeSingle<{
            camisa: TipoCamisa | null;
            escudo: TipoEscudo | null;
            patrocinadores: { nome: string; logo_url: string; link: string } | null;
          }>()
      : Promise.resolve({ data: null }),
    // com o mercado fechado, avisa quando fecha o da próxima rodada
    rodada && rodada.status !== "aberta"
      ? supabase
          .from("rodadas")
          .select("numero, fecha_em")
          .eq("campeonato_id", camp)
          .gt("numero", rodada.numero)
          .not("fecha_em", "is", null)
          .order("numero")
          .limit(1)
          .maybeSingle<{ numero: number; fecha_em: string }>()
      : Promise.resolve({ data: null }),
  ]);

  const camisa = inscricao?.camisa ?? perfil.camisa;
  const escudo = inscricao?.escudo ?? meuEscudo?.escudo ?? escudoPadrao(camisa, perfil.nome_time);
  const patrocinador = inscricao?.patrocinadores ?? null;

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3">
        <Escudo escudo={escudo} tamanho={60} />
        <Camisa
          camisa={camisa}
          escudo={escudo}
          patrocinio={patrocinador ? { nome: patrocinador.nome, logo: patrocinador.logo_url } : null}
          tamanho={72}
        />
        <div>
          <p className="text-sm opacity-70">Olá, {perfil.nome || "craque"}!</p>
          <h1 className="text-2xl font-bold">
            {perfil.nome_time}
            {perfil.pro && <span className="ml-2 align-middle rounded bg-sky-400 px-1.5 text-xs text-black">PRO</span>}
          </h1>
          <p className="text-sm text-verde">Patrimônio: {moeda(perfil.patrimonio)}</p>
          {patrocinador && (
            <p className="text-xs opacity-70">
              Patrocínio:{" "}
              {patrocinador.link ? (
                <a href={patrocinador.link} target="_blank" rel="noopener noreferrer" className="underline">
                  {patrocinador.nome}
                </a>
              ) : (
                patrocinador.nome
              )}
              {liga && (
                <>
                  {" · "}
                  <Link href={`/ligas/${liga.id}/uniforme`} className="underline">
                    trocar
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
      </header>

      <BotaoPro pro={!!perfil.pro} className="w-full py-2.5" />

      {perfil.is_admin && <AvisoPagamentos supabase={supabase} />}
      <ConvitesLiga supabase={supabase} />

      {nomeEhDoEmail(perfil.nome, perfil.email) && (
        <Link href="/perfil" className="cartao block border-destaque text-sm">
          👋 Seus amigos veem você como <strong>&ldquo;{perfil.nome || "sem nome"}&rdquo;</strong>. Toque aqui e coloque seu
          nome em Meu time para eles saberem de quem é o {perfil.nome_time}.
        </Link>
      )}

      <section className="cartao">
        {rodada ? (
          <>
            <p className="text-sm opacity-70">
              {campeonato ? `${campeonato.nome} · ` : ""}Rodada {rodada.numero}
            </p>
            <p className="text-xl font-bold">{NOME_STATUS[rodada.status]}</p>
            {rodada.status === "aberta" && (
              <p className="text-sm opacity-80">
                Fecha {dataHora(rodada.fecha_em)}
                {rodada.fecha_em && (
                  <>
                    {" "}· faltam <Contagem ate={rodada.fecha_em} />
                  </>
                )}
              </p>
            )}
            {rodada.status !== "aberta" && proxima && (
              <p className="text-sm opacity-80">
                O mercado da rodada {proxima.numero} abre quando esta rodada terminar e fecha {dataHora(proxima.fecha_em)}.
              </p>
            )}
            <div className="mt-3 text-sm">
              {minha ? (
                <p>
                  Seu time ({minha.formacao}) custou {moeda(minha.custo)}
                  {minha.pontos !== null && (
                    <>
                      {" "}e fez <strong className="text-destaque">{pontos(minha.pontos)} pts</strong>
                    </>
                  )}
                  .
                </p>
              ) : (
                <p>Você ainda não escalou nesta rodada.</p>
              )}
            </div>
            {rodada.status === "aberta" && (
              <Link href="/escalar" className="botao mt-4 w-full">
                {minha ? "Mexer no time" : "Escalar agora"}
              </Link>
            )}
          </>
        ) : (
          <p>Nenhuma rodada aberta ainda. O admin avisa quando o mercado abrir.</p>
        )}
      </section>

      {jogos.length > 0 && (
        <section className="cartao">
          <h2 className="mb-1 font-bold">Jogos da rodada {rodada?.numero}</h2>
          <ListaJogos partidas={jogos} />
        </section>
      )}

      <section className="cartao">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">Classificação{liga ? ` · ${liga.nome}` : ""}</h2>
          <Link href="/ranking" className="text-sm text-destaque">
            Ver tudo
          </Link>
        </div>
        <ol className="space-y-1">
          {(ranking ?? []).map((r, i) => (
            <li key={r.usuario_id} className="flex justify-between text-sm">
              <span>
                {i + 1}. <NomeTime time={r.nome_time} dono={r.nome} />
              </span>
              <span className="font-semibold">{pontos(r.pontos)}</span>
            </li>
          ))}
        </ol>
      </section>

      <Suspense fallback={null}>
        <VitrinePatrocinadores campeonatoId={camp} nomeCampeonato={campeonato?.nome} />
      </Suspense>

      <Link href="/regras" className="botao-sec w-full">
        📖 Regras do jogo
      </Link>
    </div>
  );
}
