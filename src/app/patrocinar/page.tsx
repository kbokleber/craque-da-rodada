import { Suspense } from "react";
import { connection } from "next/server";
import { Carregando } from "@/components/Carregando";
import { campeonatosPatrocinaveis, configPagamentos, reais } from "@/lib/pagamentos";
import { mercadoPagoAtivo } from "@/lib/mercadopago";
import { FormPatrocinio } from "./FormPatrocinio";

/** Página pública: empresas da região colocam a logo na camisa dos times. */
export default function SejaPatrocinador() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  // preço e chave PIX mudam no admin: lê a cada acesso
  await connection();
  const [config, campeonatos] = await Promise.all([configPagamentos(), campeonatosPatrocinaveis()]);
  const automatico = mercadoPagoAtivo();
  const aberto =
    !!config && config.patrocinio_valor > 0 && (automatico || !!config.chave_pix) && campeonatos.length > 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="titulo">Seja patrocinador</h1>
        <p className="text-sm opacity-80">
          Coloque a logo da sua empresa no peito da camisa dos times do <strong>Craque da Rodada</strong>, o fantasy de
          futebol da turma. Quem monta o time escolhe o patrocinador, e a sua marca aparece para todo mundo da liga.
        </p>
        <p className="mt-2 text-sm opacity-80">
          O patrocínio é por campeonato e temporada: patrocinando o Brasileirão 2027, por exemplo, a sua logo aparece
          nas ligas do Brasileirão em todas as rodadas de 2027, mas não na Premier League. Para aparecer em outro
          campeonato, é só patrocinar ele também. Quando a temporada acaba o patrocínio termina: para seguir em 2028, é
          preciso patrocinar de novo.
        </p>
      </div>
      {aberto ? (
        <>
          <div className="cartao text-sm">
            <p>
              <strong>{reais(config.patrocinio_valor)}</strong> por campeonato, pago por PIX. A logo fica disponível em todas as
              rodadas da temporada, do começo ao fim do campeonato.
            </p>
            <p className="mt-1 opacity-70">
              {automatico
                ? "Preencha os dados e envie a logo. Em seguida aparece o PIX: assim que o pagamento cai, a logo entra na lista de patrocinadores na hora."
                : "Preencha os dados e envie a logo. Depois você faz o PIX e avisa por aqui; assim que conferirmos o pagamento a logo entra na lista de patrocinadores."}
            </p>
          </div>
          <FormPatrocinio campeonatos={campeonatos} />
        </>
      ) : (
        <p className="cartao text-sm">Os patrocínios abrem em breve. Volte mais tarde!</p>
      )}
    </div>
  );
}
