-- Patrocínios locais (fase 1): o admin cadastra patrocinadores e cada pessoa escolhe um ao entrar em uma liga.
--   * patrocinadores: nome, logo, link; vale para todas as ligas (liga_id vazio) ou só para uma
--   * a KBO Soluções é o patrocinador padrão: sempre aparece na lista e é usado em quem já estava nas ligas
--   * liga_membros.patrocinador_id: vazio = ainda não escolheu (o app pede antes de liberar o jogo)
-- Pode rodar de novo sem problema.

create table if not exists patrocinadores (
  id serial primary key,
  nome text not null check (length(trim(nome)) between 1 and 60),
  logo_url text not null,
  link text not null default '',
  liga_id int references ligas (id) on delete cascade,
  padrao boolean not null default false,
  ativo boolean not null default true,
  valido_ate timestamptz,
  criado_em timestamptz not null default now()
);
-- só um patrocinador padrão
create unique index if not exists patrocinadores_um_padrao on patrocinadores (padrao) where padrao;

alter table patrocinadores enable row level security;
drop policy if exists "logados veem patrocinadores" on patrocinadores;
create policy "logados veem patrocinadores" on patrocinadores for select to authenticated using (true);
drop policy if exists "admin patrocinadores" on patrocinadores;
create policy "admin patrocinadores" on patrocinadores for all using (eh_admin()) with check (eh_admin());
grant select, insert, update, delete on patrocinadores to authenticated;
grant all on patrocinadores to service_role;
grant usage, select on sequence patrocinadores_id_seq to authenticated, service_role;

insert into patrocinadores (nome, logo_url, link, padrao)
select 'KBO Soluções', '/patrocinios/kbo-solucoes.svg', '', true
where not exists (select 1 from patrocinadores where padrao);

-- logos enviadas pelo admin (bucket público, só leitura para todos; quem grava é o servidor)
insert into storage.buckets (id, name, public)
values ('patrocinadores', 'patrocinadores', true)
on conflict (id) do update set public = true;

-- ------------------------------------------------------------ escolha por liga
-- Só na primeira vez: cria a coluna e quem já estava nas ligas fica com o padrão.
-- (Rodar de novo não mexe em quem entrou depois e ainda vai escolher.)
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'liga_membros' and column_name = 'patrocinador_id'
  ) then
    alter table liga_membros add column patrocinador_id int references patrocinadores (id) on delete set null;
    update liga_membros set patrocinador_id = (select id from patrocinadores where padrao);
  end if;
end;
$$;

-- Patrocinadores que a pessoa pode escolher nesta liga: os ativos e no prazo, de todas as ligas ou desta.
-- O padrão sempre entra.
create or replace function patrocinadores_da_liga(p_liga int)
returns setof patrocinadores
language sql stable security definer set search_path = public as $$
  select * from patrocinadores p
  where p.padrao
     or (p.ativo and (p.valido_ate is null or p.valido_ate > now()) and (p.liga_id is null or p.liga_id = p_liga))
  order by p.padrao desc, p.nome;
$$;
grant execute on function patrocinadores_da_liga(int) to authenticated;

-- A pessoa escolhe o patrocínio da sua inscrição. Por enquanto só uma vez (ao entrar na liga).
create or replace function escolher_patrocinio(p_liga int, p_patrocinador int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_atual int;
  v_achou boolean;
begin
  select true, patrocinador_id into v_achou, v_atual
  from liga_membros where liga_id = p_liga and usuario_id = auth.uid();
  if v_achou is null then raise exception 'Você não está nessa liga.'; end if;
  if v_atual is not null then raise exception 'O patrocínio desta liga já foi escolhido.'; end if;
  if not exists (select 1 from patrocinadores_da_liga(p_liga) where id = p_patrocinador) then
    raise exception 'Escolha um dos patrocinadores da lista.';
  end if;
  update liga_membros set patrocinador_id = p_patrocinador
  where liga_id = p_liga and usuario_id = auth.uid();
end;
$$;
grant execute on function escolher_patrocinio(int, int) to authenticated;
