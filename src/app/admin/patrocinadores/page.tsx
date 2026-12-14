import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import type { Patrocinador } from "@/lib/futebol";
import { Carregando } from "@/components/Carregando";
import { FormAcao } from "@/components/FormAcao";
import { BotaoAcao } from "@/components/BotaoAcao";
import { alternarPatrocinador, criarPatrocinador, editarPatrocinador, excluirPatrocinador, tirarFundoDaLogo } from "./actions";

export default function AdminPatrocinadores() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase } = await exigirAdmin();
  const [{ data: patrocinadores, error }, { data: ligas }, { data: usos }] = await Promise.all([
    supabase
      .from("patrocinadores")
      .select("*")
      .order("padrao", { ascending: false })
      .order("nome")
      .returns<Patrocinador[]>(),
    supabase.from("ligas").select("id, nome").order("nome").returns<{ id: number; nome: string }[]>(),
    supabase.from("liga_membros").select("patrocinador_id").not("patrocinador_id", "is", null),
  ]);
  if (error) {
    return <p className="cartao text-sm text-red-400">Falta rodar a migração 0035_patrocinios.sql no Supabase.</p>;
  }
  const nomeLiga = new Map((ligas ?? []).map((l) => [l.id, l.nome]));
  const times = new Map<number, number>();
  for (const u of usos ?? []) times.set(u.patrocinador_id, (times.get(u.patrocinador_id) ?? 0) + 1);

  return (
    <div className="space-y-4">
      <div className="cartao text-sm">
        Empresas que aparecem no peito da camisa. Quem entra numa liga escolhe uma delas; a{" "}
        <strong>{patrocinadores?.find((p) => p.padrao)?.nome ?? "padrão"}</strong> sempre está na lista. Desativar tira
        da lista de escolha, mas quem já escolheu continua com a logo. Empresas podem se cadastrar e pagar sozinhas em{" "}
        <Link href="/patrocinar" className="underline">
          /patrocinar
        </Link>{" "}
        (a logo só entra depois que você confirmar o PIX em Pagamentos).
      </div>

      <ul className="cartao divide-y divide-borda p-0">
        {(patrocinadores ?? []).map((p) => (
          <li key={p.id} className="px-4 py-3">
          <div className={`flex items-center gap-3 ${p.ativo || p.padrao ? "" : "opacity-50"}`}>
            <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.logo_url} alt="" className="max-h-full max-w-full object-contain" />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="truncate font-semibold">
                {p.nome}
                {p.padrao && <span className="ml-2 rounded bg-destaque px-1.5 text-xs text-black">padrão</span>}
              </div>
              <div className="text-xs opacity-70">
                {p.liga_id ? `Só na liga ${nomeLiga.get(p.liga_id) ?? p.liga_id}` : "Todas as ligas"} ·{" "}
                {times.get(p.id) ?? 0} times
                {p.link && (
                  <>
                    {" · "}
                    <a href={p.link} target="_blank" rel="noopener noreferrer" className="underline">
                      site
                    </a>
                  </>
                )}
              </div>
            </div>
            {!p.padrao && (
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                {!p.logo_url.endsWith(".svg") && (
                  <BotaoAcao acao={tirarFundoDaLogo.bind(null, p.id)}>Tirar fundo</BotaoAcao>
                )}
                <BotaoAcao acao={alternarPatrocinador.bind(null, p.id, !p.ativo)}>{p.ativo ? "Desativar" : "Ativar"}</BotaoAcao>
                <BotaoAcao
                  acao={excluirPatrocinador.bind(null, p.id)}
                  confirmar={`Excluir ${p.nome}? Quem escolheu essa empresa vai escolher o patrocínio de novo.`}
                >
                  Excluir
                </BotaoAcao>
              </div>
            )}
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-xs underline opacity-80">Editar ou trocar a logo</summary>
            <FormAcao acao={editarPatrocinador} botao="Salvar" className="mt-2 space-y-3">
              <input type="hidden" name="id" value={p.id} />
              <label className="block">
                Nome da empresa
                <input name="nome" defaultValue={p.nome} className="campo mt-1" maxLength={60} required />
              </label>
              <label className="block">
                Nova logo (opcional; o fundo branco ou de uma cor só é removido sozinho)
                <input name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="campo mt-1" />
              </label>
              <label className="block">
                Site ou Instagram
                <input name="link" defaultValue={p.link} className="campo mt-1" />
              </label>
              {!p.padrao && (
                <label className="block">
                  Onde aparece
                  <select name="liga" className="campo mt-1" defaultValue={p.liga_id ?? ""}>
                    <option value="">Todas as ligas</option>
                    {(ligas ?? []).map((l) => (
                      <option key={l.id} value={l.id}>
                        Só na liga {l.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </FormAcao>
          </details>
          </li>
        ))}
      </ul>

      <FormAcao acao={criarPatrocinador} botao="Cadastrar patrocinador" className="cartao space-y-3">
        <p className="text-sm font-semibold">Novo patrocinador</p>
        <label className="block text-sm">
          Nome da empresa
          <input name="nome" className="campo mt-1" maxLength={60} required placeholder="Ex.: Padaria Pão Quente" />
        </label>
        <label className="block text-sm">
          Logo (PNG, JPG, WEBP ou SVG, até 900 KB). O fundo branco ou de uma cor só é removido sozinho.
          <input name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="campo mt-1" required />
        </label>
        <label className="block text-sm">
          Site ou Instagram (opcional)
          <input name="link" className="campo mt-1" placeholder="www.empresa.com.br" />
        </label>
        <label className="block text-sm">
          Onde aparece
          <select name="liga" className="campo mt-1" defaultValue="">
            <option value="">Todas as ligas</option>
            {(ligas ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                Só na liga {l.nome}
              </option>
            ))}
          </select>
        </label>
      </FormAcao>
    </div>
  );
}
