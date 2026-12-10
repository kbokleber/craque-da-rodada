-- Várias ligas: cada liga tem seu link de convite, sua taxa e sua liberação de Pix.
-- Cada pessoa tem UM time por rodada, que pontua em todas as ligas em que ela está.
-- Admins veem e administram todas as ligas.

create table if not exists ligas (
  id serial primary key,
  nome text not null,
  codigo_convite text not null unique default replace(replace(encode(gen_random_bytes(9), 'base64'), '/', '_'), '+', '-'),
  taxa_inscricao numeric(8, 2) not null default 0 check (taxa_inscricao >= 0),
  chave_pix text not null default '',
  instrucoes_pagamento text not null default '',
  criado_em timestamptz not null default now()
);

create table if not exists liga_membros (
  liga_id int not null references ligas (id) on delete cascade,
  usuario_id uuid not null references perfis (id) on delete cascade,
  inscricao_paga boolean not null default false,
  inscricao_paga_em timestamptz,
  entrou_em timestamptz not null default now(),
  primary key (liga_id, usuario_id)
);
create index if not exists liga_membros_usuario_id_idx on liga_membros (usuario_id);

-- A liga que já existia vira a primeira liga, com o mesmo link e a mesma taxa
insert into ligas (nome, codigo_convite, taxa_inscricao, chave_pix, instrucoes_pagamento)
select nome_liga, codigo_convite, taxa_inscricao, chave_pix, instrucoes_pagamento from configuracao
where id = 1 and not exists (select 1 from ligas);

insert into liga_membros (liga_id, usuario_id, inscricao_paga, inscricao_paga_em)
select (select min(id) from ligas), id, inscricao_paga or is_admin, inscricao_paga_em from perfis
on conflict do nothing;

-- ------------------------------------------------------------------ acesso

-- Liberado = admin, ou membro pago (ou de liga grátis) de pelo menos uma liga
create or replace function eh_membro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and is_admin)
      or exists (
        select 1 from liga_membros m join ligas l on l.id = m.liga_id
        where m.usuario_id = auth.uid() and (m.inscricao_paga or l.taxa_inscricao = 0)
      );
$$;

-- Ligas que o usuário logado pode ver: as dele (liberadas) ou todas, se admin
create or replace function minhas_ligas() returns setof int
language sql stable security definer set search_path = public as $$
  select id from ligas where exists (select 1 from perfis where id = auth.uid() and is_admin)
  union
  select m.liga_id from liga_membros m join ligas l on l.id = m.liga_id
  where m.usuario_id = auth.uid() and (m.inscricao_paga or l.taxa_inscricao = 0);
$$;

alter table ligas enable row level security;
alter table liga_membros enable row level security;

-- quem tem inscrição pendente precisa ver a liga (nome, taxa, Pix) para pagar
drop policy if exists "ver minhas ligas" on ligas;
create policy "ver minhas ligas" on ligas for select using (
  eh_admin() or exists (select 1 from liga_membros m where m.liga_id = ligas.id and m.usuario_id = auth.uid())
);
drop policy if exists "admin ligas" on ligas;
create policy "admin ligas" on ligas for all using (eh_admin()) with check (eh_admin());

drop policy if exists "ver membros das minhas ligas" on liga_membros;
create policy "ver membros das minhas ligas" on liga_membros for select using (
  usuario_id = auth.uid() or liga_id in (select minhas_ligas())
);
drop policy if exists "admin membros" on liga_membros;
create policy "admin membros" on liga_membros for all using (eh_admin()) with check (eh_admin());

grant select, insert, update, delete on ligas, liga_membros to authenticated;
grant all on ligas, liga_membros to service_role;
grant usage, select on sequence ligas_id_seq to authenticated, service_role;
grant execute on function minhas_ligas() to authenticated;

-- ------------------------------------------------------------------ convite

create or replace function convite_valido(p_codigo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ligas where codigo_convite = p_codigo);
$$;

create or replace function entrar_com_convite(p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_liga ligas;
  v_primeiro boolean;
begin
  if auth.uid() is null then return false; end if;
  select * into v_liga from ligas where codigo_convite = p_codigo;
  if v_liga.id is null then return false; end if;

  v_primeiro := not exists (select 1 from perfis);
  select lower(email) into v_email from auth.users where id = auth.uid();
  insert into perfis (id, email, nome, is_admin, inscricao_paga, patrimonio)
  values (
    auth.uid(), v_email, split_part(v_email, '@', 1), v_primeiro, v_primeiro,
    (select patrimonio_inicial from configuracao where id = 1)
  )
  on conflict (id) do nothing;

  insert into liga_membros (liga_id, usuario_id, inscricao_paga, inscricao_paga_em)
  values (v_liga.id, auth.uid(), v_primeiro, case when v_primeiro then now() end)
  on conflict do nothing;
  return true;
end;
$$;

drop function if exists gerar_novo_convite();
create or replace function gerar_novo_convite(p_liga int) returns text
language plpgsql security definer set search_path = public as $$
declare
  v text := replace(replace(encode(gen_random_bytes(9), 'base64'), '/', '_'), '+', '-');
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update ligas set codigo_convite = v where id = p_liga;
  return v;
end;
$$;
grant execute on function gerar_novo_convite(int) to authenticated;

-- ------------------------------------------------------------------ ranking por liga

create or replace view ranking_liga with (security_invoker = true) as
select m.liga_id, r.*
from liga_membros m
join ligas l on l.id = m.liga_id
join ranking_geral r on r.usuario_id = m.usuario_id
where m.inscricao_paga or l.taxa_inscricao = 0;
grant select on ranking_liga to authenticated;

-- escalações dos outros: só de quem divide liga comigo (ou admin), e só depois que o mercado fecha
drop policy if exists "ver escalacoes" on escalacoes;
create policy "ver escalacoes" on escalacoes for select using (
  usuario_id = auth.uid()
  or (
    exists (select 1 from rodadas r where r.numero = escalacoes.rodada and r.status in ('fechada', 'pontuada'))
    and (eh_admin() or exists (
      select 1 from liga_membros a join liga_membros b on a.liga_id = b.liga_id
      where a.usuario_id = auth.uid() and b.usuario_id = escalacoes.usuario_id
    ))
  )
);

-- pode rodar de novo sem problema; avisa a API para enxergar as tabelas novas
notify pgrst, 'reload schema';
