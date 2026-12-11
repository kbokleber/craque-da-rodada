-- Desempenho: menos idas e voltas ao banco por página.
--
-- sessao_atual() devolve numa chamada só o que toda página pedia em 5 a 7 chamadas:
-- perfil, configuração, se é membro liberado, a rodada atual (já abrindo/fechando pelo
-- horário) e as ligas do usuário.

create or replace function public.sessao_atual()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_perfil jsonb;
  v_config jsonb;
  v_membro boolean := false;
  v_rodada jsonb;
  v_ligas jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  select to_jsonb(p) into v_perfil
  from (
    select id, email, nome, nome_time, camisa, clube_coracao, patrimonio, is_admin, inscricao_paga
    from perfis where id = v_uid
  ) p;

  if v_perfil is null then
    return jsonb_build_object('perfil', null, 'config', null, 'membro', false, 'rodada', null, 'ligas', v_ligas);
  end if;

  select to_jsonb(c) into v_config
  from (
    select nome_liga, taxa_inscricao, chave_pix, instrucoes_pagamento, patrimonio_inicial, codigo_convite,
           regras_texto, temporada, fechar_minutos_antes, abrir_automatico, ultima_sincronizacao,
           af_limite_diario, preco_inicial
    from configuracao where id = 1
  ) c;

  v_membro := eh_membro();

  if v_membro then
    -- só grava quando o mercado precisa abrir ou fechar; nas outras visitas é só leitura
    if exists (select 1 from rodadas where status = 'aberta' and fecha_em is not null and fecha_em <= now())
       or not exists (select 1 from rodadas where status in ('aberta', 'fechada')) then
      perform atualizar_rodadas();
    end if;

    select to_jsonb(r) into v_rodada
    from (select numero, status, fecha_em from rodadas where status = 'aberta' order by numero limit 1) r;
    if v_rodada is null then
      select to_jsonb(r) into v_rodada
      from (
        select numero, status, fecha_em from rodadas where status <> 'planejada' order by numero desc limit 1
      ) r;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome) order by l.id), '[]'::jsonb)
      into v_ligas
    from ligas l
    where l.id in (select minhas_ligas());
  end if;

  return jsonb_build_object(
    'perfil', v_perfil,
    'config', v_config,
    'membro', v_membro,
    'rodada', v_rodada,
    'ligas', v_ligas
  );
end;
$$;

revoke execute on function public.sessao_atual() from public, anon;
grant execute on function public.sessao_atual() to authenticated;

-- Índices nas chaves estrangeiras apontadas pelo Supabase Advisor.
create index if not exists escalacao_jogadores_jogador_id_idx on escalacao_jogadores (jogador_id);
create index if not exists escalacoes_capitao_id_idx on escalacoes (capitao_id);
create index if not exists partidas_mandante_id_idx on partidas (mandante_id);
create index if not exists partidas_visitante_id_idx on partidas (visitante_id);

-- RLS: auth.uid() dentro de (select ...) é avaliado uma vez por consulta, não por linha.
alter policy "ver meu perfil" on perfis using (id = (select auth.uid()));
alter policy "editar meu perfil" on perfis
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
alter policy "ver minhas ligas" on ligas using (
  eh_admin() or exists (
    select 1 from liga_membros m where m.liga_id = ligas.id and m.usuario_id = (select auth.uid())
  )
);
alter policy "ver membros das minhas ligas" on liga_membros using (
  usuario_id = (select auth.uid()) or liga_id in (select minhas_ligas())
);
alter policy "ver escalacoes" on escalacoes using (
  usuario_id = (select auth.uid())
  or (
    exists (
      select 1 from rodadas r
      where r.numero = escalacoes.rodada and r.status in ('fechada', 'pontuada')
    )
    and (
      eh_admin()
      or exists (
        select 1 from liga_membros a join liga_membros b on a.liga_id = b.liga_id
        where a.usuario_id = (select auth.uid()) and b.usuario_id = escalacoes.usuario_id
      )
    )
  )
);
