import { Suspense } from "react";
import { exigirMembro } from "@/lib/sessao";
import { moeda, type Escudo } from "@/lib/futebol";
import { PatrociniosPorLiga } from "./PatrociniosPorLiga";
import { BotaoSair } from "@/components/BotaoSair";
import { Carregando } from "@/components/Carregando";
import { FormPerfil } from "./FormPerfil";
import Link from "next/link";

export default function PerfilPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase, perfil, ligas } = await exigirMembro();
  const liga = ligas[0];
  const [{ data: clubes }, { data: meu }, { data: inscricao }] = await Promise.all([
    supabase
      .from("clubes")
      .select("nome")
      // clube do coração: os brasileiros (campeonato 1)
      .eq("campeonato_id", 1)
      .eq("ativo", true)
      .eq("teste", false)
      .order("nome"),
    supabase.from("perfis").select("escudo").eq("id", perfil.id).maybeSingle<{ escudo: Escudo | null }>(),
    // a camisa de Meu time mostra o patrocínio da liga atual (a mesma do início)
    liga
      ? supabase
          .from("liga_membros")
          .select("patrocinadores(nome, logo_url)")
          .eq("liga_id", liga.id)
          .eq("usuario_id", perfil.id)
          .maybeSingle<{ patrocinadores: { nome: string; logo_url: string } | null }>()
      : Promise.resolve({ data: null }),
  ]);
  const patrocinador = inscricao?.patrocinadores ?? null;
  return (
    <div className="space-y-4">
      <h1 className="titulo">Meu time</h1>
      <Link href="/ligas" className="cartao block text-sm">
        🏆 <strong>Minhas ligas</strong>
        <span className="block text-xs opacity-70">Ver suas ligas, aceitar convites ou usar um convite que você recebeu</span>
      </Link>
      <div className="cartao text-sm">
        <p>{perfil.email}</p>
        <p className="text-verde">Patrimônio: {moeda(perfil.patrimonio)}</p>
        {perfil.is_admin && <p className="text-destaque">Você é admin da liga</p>}
        {perfil.pro ? (
          <p className="text-sky-400">
            ⭐ Plano PRO ativo
            {perfil.pro_ate &&
              ` até ${new Date(perfil.pro_ate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}
            : mínimo para valorizar, valorização ao vivo e
            parciais com amigos.
          </p>
        ) : (
          <p className="opacity-70">
            Sem plano PRO.{" "}
            <Link href="/pro" className="text-sky-400 underline">
              Quero o PRO
            </Link>
          </p>
        )}
      </div>
      <FormPerfil
        nome={perfil.nome}
        nomeTime={perfil.nome_time}
        clubeCoracao={perfil.clube_coracao}
        camisa={perfil.camisa}
        escudo={meu?.escudo}
        patrocinio={patrocinador ? { nome: patrocinador.nome, logo: patrocinador.logo_url } : null}
        clubes={(clubes ?? []).map((c) => c.nome)}
      />
      <PatrociniosPorLiga supabase={supabase} usuarioId={perfil.id} />
      <Link href="/senha" className="botao-sec block w-full text-center">
        🔑 Trocar senha
      </Link>
      <BotaoSair />
    </div>
  );
}
