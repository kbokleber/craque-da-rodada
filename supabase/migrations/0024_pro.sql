-- Plano PRO (por enquanto o admin liga/desliga; a cobrança vem depois):
--   * mínimo de pontos para cada atleta valorizar (agora varia pelo preço, como no Cartola)
--   * valorização do time em tempo real durante a rodada
--   * comparar as parciais ao vivo com até 20 amigos
-- Também passa a calcular os pontos parciais dos atletas enquanto os jogos acontecem.
-- Pode rodar de novo sem problema.

-- ---------------------------------------------------------------- PRO no perfil
alter table perfis add column if not exists pro boolean not null default false;
-- validade (opcional): vazio = sem prazo. Fica pronto para quando houver cobrança.
alter table perfis add column if not exists pro_ate timestamptz;

create or replace function eh_pro() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.is_admin or (p.pro and (p.pro_ate is null or p.pro_ate > now()))
    from perfis p where p.id = (select auth.uid())
  ), false);
$$;
grant execute on function eh_pro() to authenticated;

-- só o admin (ou o sistema) liga o PRO
create or replace function travar_campos_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin() then
    new.patrimonio := old.patrimonio;
    new.is_admin := old.is_admin;
    new.email := old.email;
    new.inscricao_paga := old.inscricao_paga;
    new.inscricao_paga_em := old.inscricao_paga_em;
    new.pro := old.pro;
    new.pro_ate := old.pro_ate;
  end if;
  return new;
end;
$$;

-- sessao_atual(): perfil agora traz "pro" (já considerando a validade e o admin)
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
           (is_admin or (pro and (pro_ate is null or pro_ate > now()))) as pro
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

-- ---------------------------------------------------------------- mínimo para valorizar
-- Pontos que o atleta precisa fazer para o preço subir. Segue a fórmula do preço inicial
-- (preço = 2 + 2,2 × pontos por jogo): quem é caro precisa render mais.
-- Precisa bater com minimoParaValorizar() em src/lib/futebol.ts.
create or replace function minimo_valorizar(p_preco numeric) returns numeric
language sql immutable as $$
  select greatest(round((p_preco - 2) / 2.2, 1), 0);
$$;
grant execute on function minimo_valorizar(numeric) to authenticated, service_role;

create or replace function pontuar_rodada_sistema(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  select status into v_status from rodadas where numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  perform lancar_tecnicos(p_numero);

  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero;

  -- técnico: média dos pontos dos atletas do clube que entraram em campo na rodada
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and j.posicao = 'TEC';

  perform aplicar_substituicoes(p_numero);

  -- capitão vale 1,5x, só se ele mesmo pontuou (reserva não herda a braçadeira)
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 1.5 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = p_numero;

  -- valoriza quem passou do mínimo do seu preço; desvaloriza quem ficou abaixo
  update scouts s set variacao = round(greatest(j.preco + (s.pontos - minimo_valorizar(j.preco)) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero;

  update perfis p set patrimonio = greatest(p.patrimonio + coalesce((
    select sum(s.variacao)
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id and ej.entrou
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0)
  where exists (select 1 from escalacoes e where e.usuario_id = p.id and e.rodada = p_numero);

  update rodadas set status = 'pontuada' where numero = p_numero;
  perform atualizar_rodadas();
end;
$$;

-- ---------------------------------------------------------------- parciais ao vivo
-- Recalcula os pontos parciais da rodada em andamento (chamado a cada busca de scouts).
-- O técnico fica com a média parcial do clube. A pontuação final continua em pontuar_rodada_sistema().
create or replace function atualizar_parciais(p_numero int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select status from rodadas where numero = p_numero) is distinct from 'fechada' then return; end if;

  update scouts s set pontos = calcular_pontos(s.valores)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and j.posicao <> 'TEC'
    and s.pontos is distinct from calcular_pontos(s.valores);

  -- técnico entra assim que o clube tiver alguém em campo
  insert into scouts (rodada, jogador_id)
  select distinct p_numero, t.id
  from jogadores t
  join jogadores j2 on j2.clube_id = t.clube_id and j2.posicao <> 'TEC'
  join scouts s2 on s2.jogador_id = j2.id and s2.rodada = p_numero
  where t.posicao = 'TEC' and t.ativo
  on conflict (rodada, jogador_id) do nothing;

  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and j.posicao = 'TEC';
end;
$$;
revoke all on function atualizar_parciais(int) from public, anon, authenticated;
grant execute on function atualizar_parciais(int) to service_role;

-- ---------------------------------------------------------------- amigos (comparar parciais)
create table if not exists pro_amigos (
  usuario_id uuid not null references perfis (id) on delete cascade,
  amigo_id uuid not null references perfis (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (usuario_id, amigo_id),
  check (usuario_id <> amigo_id)
);
create index if not exists pro_amigos_amigo_id_idx on pro_amigos (amigo_id);
alter table pro_amigos enable row level security;

drop policy if exists "ver meus amigos" on pro_amigos;
create policy "ver meus amigos" on pro_amigos for select using (usuario_id = (select auth.uid()));
drop policy if exists "pro adiciona amigos" on pro_amigos;
create policy "pro adiciona amigos" on pro_amigos for insert with check (usuario_id = (select auth.uid()) and eh_pro());
drop policy if exists "remover meus amigos" on pro_amigos;
create policy "remover meus amigos" on pro_amigos for delete using (usuario_id = (select auth.uid()));
grant select, insert, delete on pro_amigos to authenticated;

create or replace function limitar_amigos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from pro_amigos where usuario_id = new.usuario_id) >= 20 then
    raise exception 'Você já compara com 20 amigos. Remova alguém para adicionar outro.';
  end if;
  return new;
end;
$$;
drop trigger if exists limitar_amigos on pro_amigos;
create trigger limitar_amigos before insert on pro_amigos
for each row execute function limitar_amigos();

-- regras do jogo: explica a nova valorização
update configuracao set regras_texto = replace(
  regras_texto,
  'Jogador que pontua bem valoriza; quem vai mal desvaloriza.',
  'Cada atleta tem um mínimo de pontos para valorizar, que depende do preço: (preço − 2) ÷ 2,2. Acima dele o preço sobe, abaixo cai (F$ 0,25 por ponto de diferença).'
)
where id = 1;

notify pgrst, 'reload schema';
