import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { Carregando } from "@/components/Carregando";
import { FormLogin } from "@/app/login/FormLogin";
import { limparCodigo } from "@/lib/convite";
import { buscarLigaDoConvite, cobraInscricao, situacaoNaLiga, type LigaDoConvite } from "@/lib/conviteServidor";
import { AvisoLimiteLigas } from "@/components/AvisoLimiteLigas";
import { abrirCampeonato, entrarNaLiga } from "./actions";

/** Link de convite compartilhado no grupo: /convite/<codigo> */
export default function ConvitePage({ params, searchParams }: PageProps<"/convite/[codigo]">) {
  return (
    <div className="flex min-h-[70vh] flex-col justify-center">
      <Suspense fallback={<Carregando />}>
        <Conteudo params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function valor(taxa: LigaDoConvite["taxa_inscricao"]) {
  return Number(taxa).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

async function Conteudo({
  params,
  searchParams,
}: {
  params: PageProps<"/convite/[codigo]">["params"];
  searchParams: PageProps<"/convite/[codigo]">["searchParams"];
}) {
  const codigo = limparCodigo((await params).codigo);
  const liga = codigo ? await buscarLigaDoConvite(codigo) : null;
  if (!codigo || !liga) redirect("/auth/sem-convite?invalido=1");
  const acabouDeEntrar = (await searchParams).entrou === "1";

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const usuario = data?.claims.sub;
  const situacao = usuario ? await situacaoNaLiga(liga.id, usuario) : null;
  // sem PRO, cada pessoa participa de 1 liga no total (criada ou por convite)
  const noLimite =
    situacao && !situacao.membro ? (await supabase.rpc("limite_ligas_atingido")).data === true : false;
  const jaCriou =
    noLimite && usuario
      ? ((await supabase.from("ligas").select("id", { count: "exact", head: true }).eq("dono_id", usuario)).count ??
          0) > 0
      : false;
  const cobra = cobraInscricao(liga);

  return (
    <div className="space-y-4">
      <div className="text-center">
        <div className="text-5xl">🏆</div>
        <p className="mt-2 text-sm opacity-80">Você foi convidado para a liga</p>
        <h1 className="text-2xl font-extrabold">{liga.nome}</h1>
        {liga.campeonatos && <p className="text-sm text-destaque">{liga.campeonatos.nome}</p>}
        <p className="mt-1 text-xs opacity-70">
          {cobra ? `Inscrição: ${valor(liga.taxa_inscricao)} (o admin confere o Pix)` : "Inscrição grátis"}
        </p>
      </div>

      <div className="cartao space-y-3">
        {!usuario && (
          <>
            <p className="text-sm">Para entrar na liga, entre na sua conta ou crie a sua.</p>
            <FormLogin convite={codigo} />
          </>
        )}

        {situacao && !situacao.membro && noLimite && <AvisoLimiteLigas acao="entrar" jaCriou={jaCriou} />}

        {situacao && !situacao.membro && !noLimite && (
          <form action={entrarNaLiga.bind(null, codigo)} className="space-y-3">
            <p className="text-sm">
              Você já tem conta: é só tocar no botão. Seu time e sua senha continuam os mesmos
              {liga.campeonatos ? `, e você ganha um elenco novo para a ${liga.campeonatos.nome}` : ""}.
            </p>
            <button className="botao w-full">Entrar na liga</button>
          </form>
        )}

        {situacao?.membro && (
          <>
            <p className={acabouDeEntrar ? "text-verde" : "text-sm"}>
              {acabouDeEntrar ? "✓ Você entrou na liga!" : "Você já está nesta liga."}
            </p>
            {cobra && !situacao.paga && (
              <div className="space-y-2 text-sm">
                <p>
                  Falta a inscrição de <strong className="text-destaque">{valor(liga.taxa_inscricao)}</strong>. Faça o
                  Pix e aguarde o admin conferir.
                </p>
                {liga.chave_pix && (
                  <p className="select-all break-all rounded-xl bg-black/30 p-3 font-mono">{liga.chave_pix}</p>
                )}
                {liga.instrucoes_pagamento && (
                  <p className="whitespace-pre-line opacity-80">{liga.instrucoes_pagamento}</p>
                )}
              </div>
            )}
            <form action={abrirCampeonato.bind(null, liga.campeonato_id)}>
              <button className="botao w-full">Abrir o app</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
