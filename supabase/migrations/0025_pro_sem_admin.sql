-- PRO mensal e sem PRO automático para admin.
--   * Só é PRO quem tem perfis.pro_ate no futuro (cada liberação/pagamento vale 1 mês).
--   * Venceu sem renovar: volta a não PRO sozinho.
--   * Ser admin não dá PRO: o admin também precisa ter o PRO (e no futuro, pagar).
-- Pode rodar de novo sem problema.

-- quem já tinha PRO sem prazo ganha 1 mês a partir de agora
update perfis set pro_ate = now() + interval '1 month' where pro and pro_ate is null;

create or replace function eh_pro() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.pro_ate is not null and p.pro_ate > now()
    from perfis p where p.id = (select auth.uid())
  ), false);
$$;
grant execute on function eh_pro() to authenticated;

-- sessao_atual(): "pro" = PRO em dia (pro_ate no futuro)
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
    select id, email, nome, nome_time, camisa, clube_coracao, patrimonio, is_admin, inscricao_paga,
           (pro_ate is not null and pro_ate > now()) as pro, pro_ate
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

notify pgrst, 'reload schema';
