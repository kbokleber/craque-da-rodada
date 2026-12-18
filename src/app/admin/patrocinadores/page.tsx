import { CampoLogo } from "@/components/CampoLogo";
import Link from "next/link";
import { Suspense } from "react";
import { exigirAdmin } from "@/lib/sessao";
import type { Patrocinador } from "@/lib/futebol";
import { nomeTemporada, type CampeonatoPatrocinavel } from "@/lib/campeonatoPatrocinio";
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
  const [{ data: patrocinadores, error }, { data: ligas }, { data: usos }, { data: campeonatosRpc }, { data: todosCampeonatos }] = await Promise.all([
    supabase
      .from("patrocinadores")
      .select("*")
      .order("padrao", { ascending: false })
      .order("nome")
      .returns<Patrocinador[]>(),
    supabase.from("ligas").select("id, nome").order("nome").returns<{ id: number; nome: string }[]>(),
    supabase
      .from("liga_membros")
      .select("patrocinador_id, liga_id, perfis(nome, nome_time)")
      .not("patrocinador_id", "is", null)
      .returns<{ patrocinador_id: number; liga_id: number; perfis: { nome: string; nome_time: string } | null }[]>(),
    supabase.rpc("campeonatos_patrocinaveis"),
    supabase
      .from("campeonatos")
      .select("id, nome, virada_ano")
      .returns<{ id: number; nome: string; virada_ano: boolean }[]>(),
  ]);
  if (error) {
    return <p className="cartao text-sm text-red-400">Falta rodar a migração 0035_patrocinios.sql no Supabase.</p>;
  }
  const nomeLiga = new Map((ligas ?? []).map((l) => [l.id, l.nome]));
  // quem escolheu cada patrocinador, separado por liga: patrocinador -> liga -> times
  const times = new Map<number, Map<number, { time: string; dono: string }[]>>();
  for (const u of usos ?? []) {
    const porLiga = times.get(u.patrocinador_id) ?? new Map<number, { time: string; dono: string }[]>();
    const lista = porLiga.get(u.liga_id) ?? [];
    lista.push({ time: u.perfis?.nome_time || "Sem nome", dono: u.perfis?.nome ?? "" });
    porLiga.set(u.liga_id, lista);
    times.set(u.patrocinador_id, porLiga);
  }
  const campeonatos = (campeonatosRpc ?? []) as CampeonatoPatrocinavel[];
  // todos (até os desativados), para mostrar o nome de patrocínios antigos
  const campeonato = new Map((todosCampeonatos ?? []).map((c) => [c.id, c]));
  const periodo = (p: Patrocinador) => {
    if (!p.campeonato_id) return "Todos os campeonatos";
    const c = campeonato.get(p.campeonato_id);
    return `${c?.nome ?? "Campeonato"} ${p.temporada ? nomeTemporada(p.temporada, !!c?.virada_ano) : ""}`.trim();
  };
  const seletorCampeonato = (atual: number | null, temporada: number | null = null) => (
    <label className="block text-sm">
      Campeonato (vale todas as rodadas da temporada)
      <select name="campeonato" className="campo mt-1" defaultValue={atual ?? ""}>
        <option value="">Todos os campeonatos, sem prazo</option>
        {/* o campeonato atual continua na lista mesmo se não estiver mais à venda, para não ser trocado sem querer */}
        {atual && !campeonatos.some((c) => c.id === atual) && (
          <option value={atual}>
            {campeonato.get(atual)?.nome ?? "Campeonato"}{" "}
            {temporada ? nomeTemporada(temporada, !!campeonato.get(atual)?.virada_ano) : ""}
          </option>
        )}
        {campeonatos.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome} {nomeTemporada(c.temporada, c.virada_ano)}
          </option>
        ))}
      </select>
    </label>
  );
  const total = (id: number) => [...(times.get(id)?.values() ?? [])].reduce((n, l) => n + l.length, 0);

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
          <div className={`flex flex-wrap items-center gap-3 ${p.ativo || p.padrao ? "" : "opacity-50"}`}>
            <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.logo_url} alt="" className="max-h-full max-w-full object-contain" />
            </span>
            <div className="min-w-0 flex-1 basis-40 text-sm">
              <div className="font-semibold">
                {p.nome}
                {p.padrao && <span className="ml-2 rounded bg-destaque px-1.5 text-xs text-black">padrão</span>}
              </div>
              <div className="text-xs opacity-70">
                {!p.padrao && <>{periodo(p)} · </>}
                {p.liga_id ? `Só na liga ${nomeLiga.get(p.liga_id) ?? p.liga_id}` : "Todas as ligas"} ·{" "}
                {total(p.id)} {total(p.id) === 1 ? "time" : "times"}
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
          {total(p.id) > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs underline opacity-80">
                Ver os times que escolheram ({total(p.id)})
              </summary>
              <div className="mt-2 space-y-2">
                {[...(times.get(p.id) ?? new Map()).entries()]
                  .sort(([a], [b]) => (nomeLiga.get(a) ?? "").localeCompare(nomeLiga.get(b) ?? ""))
                  .map(([ligaId, lista]) => (
                    <div key={ligaId}>
                      <div className="text-xs font-semibold opacity-80">
                        🏆 {nomeLiga.get(ligaId) ?? `Liga ${ligaId}`} ({lista.length})
                      </div>
                      <ul className="ml-4 list-disc text-xs">
                        {[...lista]
                          .sort((a, b) => a.time.localeCompare(b.time))
                          .map((t, i) => (
                            <li key={i}>
                              {t.time}
                              {t.dono && <span className="opacity-60"> · {t.dono}</span>}
                            </li>
                          ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </details>
          )}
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
                <CampoLogo accept="image/png,image/jpeg,image/webp,image/svg+xml" />
              </label>
              <label className="block">
                Site ou Instagram
                <input name="link" defaultValue={p.link} className="campo mt-1" />
              </label>
              {!p.padrao && seletorCampeonato(p.campeonato_id, p.temporada)}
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
          Logo (PNG, JPG, WEBP ou SVG, até 5 MB). O fundo branco ou de uma cor só é removido sozinho.
          <CampoLogo accept="image/png,image/jpeg,image/webp,image/svg+xml" required />
        </label>
        <label className="block text-sm">
          Site ou Instagram (opcional)
          <input name="link" className="campo mt-1" placeholder="www.empresa.com.br" />
        </label>
        {seletorCampeonato(null)}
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
