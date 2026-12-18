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
  const { supabase, perfil, ligas, campeonato } = await exigirMembro();
  const [{ data: clubes }, { data: meu }] = await Promise.all([
    supabase
      .from("clubes")
      .select("nome")
      // clube do coração: os brasileiros (campeonato 1)
      .eq("campeonato_id", 1)
      .eq("ativo", true)
      .eq("teste", false)
      .order("nome"),
    supabase.from("perfis").select("escudo").eq("id", perfil.id).maybeSingle<{ escudo: Escudo | null }>(),
  ]);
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
      <PatrociniosPorLiga
        supabase={supabase}
        usuarioId={perfil.id}
        camisaPadrao={perfil.camisa}
        escudoDoPerfil={meu?.escudo ?? null}
        nomeTime={perfil.nome_time}
        ligaIds={ligas.map((l) => l.id)}
        titulo={`Seu uniforme${campeonato ? ` no ${campeonato.nome}` : ""}`}
      />
      <FormPerfil
        nome={perfil.nome}
        nomeTime={perfil.nome_time}
        clubeCoracao={perfil.clube_coracao}
        camisa={perfil.camisa}
        escudo={meu?.escudo}
        clubes={(clubes ?? []).map((c) => c.nome)}
      />
      <Link href="/senha" className="botao-sec block w-full text-center">
        🔑 Trocar senha
      </Link>
      <BotaoSair />
    </div>
  );
}
