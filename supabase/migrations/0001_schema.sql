-- Craque da Rodada: esquema inicial
-- Rode no SQL Editor do Supabase (ou via `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------
create type posicao as enum ('GOL', 'LAT', 'ZAG', 'MEI', 'ATA', 'TEC');
create type status_rodada as enum ('planejada', 'aberta', 'fechada', 'pontuada');

-- ---------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------

create table perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  nome text not null default '',
  nome_time text not null default '',
  -- camisa do time: modelo e duas cores
  camisa jsonb not null default '{"modelo": "lisa", "cor1": "#16a34a", "cor2": "#ffffff"}'::jsonb,
  clube_coracao text not null default '',
  patrimonio numeric(8, 2) not null default 100,
  is_admin boolean not null default false,
  inscricao_paga boolean not null default false,
  inscricao_paga_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Configuração da liga (linha única, id = 1)
create table configuracao (
  id int primary key default 1 check (id = 1),
  nome_liga text not null default 'Craque da Rodada',
  taxa_inscricao numeric(8, 2) not null default 0 check (taxa_inscricao >= 0),
  chave_pix text not null default '',
  instrucoes_pagamento text not null default '',
  patrimonio_inicial numeric(8, 2) not null default 100,
  -- código do link de convite (compartilhado no grupo). Trocar o código invalida o link antigo.
  codigo_convite text not null default replace(replace(encode(gen_random_bytes(9), 'base64'), '/', '_'), '+', '-'),
  regras_texto text not null default ''
);
insert into configuracao (id) values (1);

create table clubes (
  id serial primary key,
  nome text not null unique,
  sigla text not null unique,
  cor text not null default '#16a34a'
);

create table jogadores (
  id serial primary key,
  nome text not null,
  clube_id int not null references clubes (id) on delete cascade,
  posicao posicao not null,
  preco numeric(6, 2) not null default 5 check (preco >= 1),
  ativo boolean not null default true,
  unique (nome, clube_id)
);

create table rodadas (
  numero int primary key,
  status status_rodada not null default 'planejada',
  fecha_em timestamptz
);

-- Valor de cada scout. O admin pode ajustar à vontade.
create table regras_pontuacao (
  sigla text primary key,
  descricao text not null,
  pontos numeric(5, 2) not null
);

-- Scouts lançados pelo admin, um registro por jogador por rodada.
create table scouts (
  rodada int not null references rodadas (numero) on delete cascade,
  jogador_id int not null references jogadores (id) on delete cascade,
  valores jsonb not null default '{}'::jsonb,
  pontos numeric(6, 2) not null default 0,
  variacao numeric(6, 2) not null default 0,
  primary key (rodada, jogador_id)
);

create table escalacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfis (id) on delete cascade,
  rodada int not null references rodadas (numero) on delete cascade,
  formacao text not null,
  capitao_id int not null references jogadores (id),
  custo numeric(8, 2) not null default 0,
  pontos numeric(7, 2),
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, rodada)
);

create table escalacao_jogadores (
  escalacao_id uuid not null references escalacoes (id) on delete cascade,
  jogador_id int not null references jogadores (id),
  preco_pago numeric(6, 2) not null,
  primary key (escalacao_id, jogador_id)
);

create index on jogadores (clube_id);
create index on escalacoes (rodada);
create index on scouts (jogador_id);

-- ---------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------

-- Convidado que já entrou (pode estar com a inscrição pendente)
create or replace function eh_cadastrado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid());
$$;

-- Membro liberado: inscrição paga, liga gratuita ou admin
create or replace function eh_membro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfis p, configuracao c
    where p.id = auth.uid() and c.id = 1
      and (p.inscricao_paga or p.is_admin or c.taxa_inscricao = 0)
  );
$$;

create or replace function eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from perfis where id = auth.uid()), false);
$$;

-- O link de convite é válido? (pode ser chamado sem login)
create or replace function convite_valido(p_codigo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from configuracao where id = 1 and codigo_convite = p_codigo);
$$;

-- Usuário logado entra na liga usando o código do link de convite.
-- O primeiro a entrar vira admin. Os demais ficam aguardando o admin liberar.
create or replace function entrar_com_convite(p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_email text;
begin
  if auth.uid() is null then return false; end if;
  if not convite_valido(p_codigo) then return false; end if;

  select lower(email) into v_email from auth.users where id = auth.uid();
  insert into perfis (id, email, nome, is_admin, inscricao_paga, patrimonio)
  values (
    auth.uid(),
    v_email,
    split_part(v_email, '@', 1),
    not exists (select 1 from perfis),
    not exists (select 1 from perfis),
    (select patrimonio_inicial from configuracao where id = 1)
  )
  on conflict (id) do nothing;
  return true;
end;
$$;

-- Gera um novo código de convite (o link antigo para de funcionar).
create or replace function gerar_novo_convite() returns text
language plpgsql security definer set search_path = public as $$
declare
  v text := replace(replace(encode(gen_random_bytes(9), 'base64'), '/', '_'), '+', '-');
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update configuracao set codigo_convite = v where id = 1;
  return v;
end;
$$;

-- Quantidade de jogadores por posição em cada formação.
create or replace function vagas_formacao(f text)
returns table (pos posicao, qtd int)
language sql immutable as $$
  select p::posicao, q from (values
    ('3-4-3', 'GOL', 1), ('3-4-3', 'ZAG', 3), ('3-4-3', 'LAT', 0), ('3-4-3', 'MEI', 4), ('3-4-3', 'ATA', 3), ('3-4-3', 'TEC', 1),
    ('3-5-2', 'GOL', 1), ('3-5-2', 'ZAG', 3), ('3-5-2', 'LAT', 0), ('3-5-2', 'MEI', 5), ('3-5-2', 'ATA', 2), ('3-5-2', 'TEC', 1),
    ('4-3-3', 'GOL', 1), ('4-3-3', 'ZAG', 2), ('4-3-3', 'LAT', 2), ('4-3-3', 'MEI', 3), ('4-3-3', 'ATA', 3), ('4-3-3', 'TEC', 1),
    ('4-4-2', 'GOL', 1), ('4-4-2', 'ZAG', 2), ('4-4-2', 'LAT', 2), ('4-4-2', 'MEI', 4), ('4-4-2', 'ATA', 2), ('4-4-2', 'TEC', 1),
    ('4-5-1', 'GOL', 1), ('4-5-1', 'ZAG', 2), ('4-5-1', 'LAT', 2), ('4-5-1', 'MEI', 5), ('4-5-1', 'ATA', 1), ('4-5-1', 'TEC', 1),
    ('5-3-2', 'GOL', 1), ('5-3-2', 'ZAG', 3), ('5-3-2', 'LAT', 2), ('5-3-2', 'MEI', 3), ('5-3-2', 'ATA', 2), ('5-3-2', 'TEC', 1),
    ('5-4-1', 'GOL', 1), ('5-4-1', 'ZAG', 3), ('5-4-1', 'LAT', 2), ('5-4-1', 'MEI', 4), ('5-4-1', 'ATA', 1), ('5-4-1', 'TEC', 1)
  ) v(form, p, q)
  where form = f;
$$;

-- ---------------------------------------------------------------
-- Salvar escalação (valida tudo no servidor)
-- ---------------------------------------------------------------
create or replace function salvar_escalacao(p_formacao text, p_jogadores int[], p_capitao int)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_rodada int;
  v_fecha timestamptz;
  v_patrimonio numeric;
  v_custo numeric;
  v_id uuid;
  r record;
begin
  if not eh_membro() then
    raise exception 'Sua inscrição ainda não foi liberada pelo admin.';
  end if;


  select numero, fecha_em into v_rodada, v_fecha
  from rodadas where status = 'aberta' order by numero limit 1;
  if v_rodada is null then
    raise exception 'O mercado está fechado.';
  end if;
  if v_fecha is not null and now() >= v_fecha then
    raise exception 'O prazo para escalar esta rodada já acabou.';
  end if;

  if not exists (select 1 from vagas_formacao(p_formacao)) then
    raise exception 'Formação inválida.';
  end if;

  if array_length(p_jogadores, 1) is distinct from 12
     or (select count(distinct x) from unnest(p_jogadores) x) <> 12 then
    raise exception 'Escale 11 jogadores e 1 técnico, sem repetir.';
  end if;

  for r in
    select v.pos, v.qtd, count(j.id) as escalados
    from vagas_formacao(p_formacao) v
    left join jogadores j on j.posicao = v.pos and j.id = any (p_jogadores) and j.ativo
    group by v.pos, v.qtd
  loop
    if r.escalados <> r.qtd then
      raise exception 'A formação % pede % jogador(es) na posição %.', p_formacao, r.qtd, r.pos;
    end if;
  end loop;

  if not (p_capitao = any (p_jogadores))
     or (select posicao from jogadores where id = p_capitao) = 'TEC' then
    raise exception 'Escolha um capitão entre os jogadores de linha ou o goleiro.';
  end if;

  select coalesce(sum(preco), 0) into v_custo from jogadores where id = any (p_jogadores);
  select patrimonio into v_patrimonio from perfis where id = auth.uid();
  if v_custo > v_patrimonio then
    raise exception 'Time custa % e você tem %.', v_custo, v_patrimonio;
  end if;

  insert into escalacoes (usuario_id, rodada, formacao, capitao_id, custo, atualizado_em)
  values (auth.uid(), v_rodada, p_formacao, p_capitao, v_custo, now())
  on conflict (usuario_id, rodada) do update
    set formacao = excluded.formacao,
        capitao_id = excluded.capitao_id,
        custo = excluded.custo,
        atualizado_em = now()
  returning id into v_id;

  delete from escalacao_jogadores where escalacao_id = v_id;
  insert into escalacao_jogadores (escalacao_id, jogador_id, preco_pago)
  select v_id, id, preco from jogadores where id = any (p_jogadores);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------
-- Rodadas (somente admin)
-- ---------------------------------------------------------------

-- Abre o mercado de uma rodada (fecha qualquer outra que esteja aberta).
create or replace function abrir_rodada(p_numero int, p_fecha_em timestamptz)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update rodadas set status = 'fechada' where status = 'aberta' and numero <> p_numero;
  insert into rodadas (numero, status, fecha_em) values (p_numero, 'aberta', p_fecha_em)
  on conflict (numero) do update set status = 'aberta', fecha_em = excluded.fecha_em;
end;
$$;

create or replace function fechar_rodada(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update rodadas set status = 'fechada' where numero = p_numero;
end;
$$;

-- Calcula os pontos de um conjunto de scouts.
create or replace function calcular_pontos(p_valores jsonb)
returns numeric
language sql stable set search_path = public as $$
  select coalesce(sum((v.value)::numeric * r.pontos), 0)
  from jsonb_each_text(p_valores) v
  join regras_pontuacao r on r.sigla = v.key;
$$;

-- Pontua a rodada: pontos dos jogadores, dos times, valorização e patrimônio.
create or replace function pontuar_rodada(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  select status into v_status from rodadas where numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  -- 1) pontos de cada jogador
  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero;

  -- 2) pontos de cada time (capitão vale em dobro)
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 2 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id
  ), 0)
  where e.rodada = p_numero;

  -- 3) valorização: quem pontua acima de 3 sobe, abaixo cai (mínimo C$ 1)
  update scouts s set variacao = round(greatest(j.preco + (s.pontos - 3) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero;

  -- 4) patrimônio: cada cartola ganha/perde a variação dos jogadores que escalou
  update perfis p set patrimonio = greatest(p.patrimonio + coalesce((
    select sum(s.variacao)
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0);

  update rodadas set status = 'pontuada' where numero = p_numero;
end;
$$;

-- ---------------------------------------------------------------
-- Rankings
-- ---------------------------------------------------------------
create or replace view ranking_geral with (security_invoker = true) as
select
  p.id as usuario_id,
  p.nome,
  p.nome_time,
  p.camisa,
  p.patrimonio,
  coalesce(sum(e.pontos), 0) as pontos,
  count(e.pontos) as rodadas_jogadas
from perfis p
left join escalacoes e on e.usuario_id = p.id and e.pontos is not null
group by p.id;

-- ---------------------------------------------------------------
-- Segurança (RLS)
-- ---------------------------------------------------------------
alter table configuracao enable row level security;
alter table perfis enable row level security;
alter table clubes enable row level security;
alter table jogadores enable row level security;
alter table rodadas enable row level security;
alter table regras_pontuacao enable row level security;
alter table scouts enable row level security;
alter table escalacoes enable row level security;
alter table escalacao_jogadores enable row level security;

-- Membros leem o que é público no grupo
create policy "membros leem perfis" on perfis for select using (eh_membro());
create policy "ver meu perfil" on perfis for select using (id = auth.uid());
create policy "cadastrados leem configuracao" on configuracao for select using (eh_cadastrado());
create policy "admin configuracao" on configuracao for update using (eh_admin()) with check (eh_admin());
create policy "cadastrados leem clubes" on clubes for select using (eh_cadastrado());
create policy "membros leem jogadores" on jogadores for select using (eh_membro());
create policy "membros leem rodadas" on rodadas for select using (eh_membro());
create policy "membros leem regras" on regras_pontuacao for select using (eh_membro());
create policy "membros leem scouts" on scouts for select using (eh_membro());

-- Escalações: a sua sempre; as dos outros só depois que o mercado fecha
create policy "ver escalacoes" on escalacoes for select using (
  usuario_id = auth.uid()
  or (eh_membro() and exists (
    select 1 from rodadas r where r.numero = escalacoes.rodada and r.status in ('fechada', 'pontuada')
  ))
);
create policy "ver jogadores escalados" on escalacao_jogadores for select using (
  exists (select 1 from escalacoes e where e.id = escalacao_jogadores.escalacao_id)
);

-- Cada um edita o próprio nome e nome do time (demais campos travados abaixo)
create policy "editar meu perfil" on perfis for update
  using (id = auth.uid()) with check (id = auth.uid());

create or replace function travar_campos_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then
    new.patrimonio := old.patrimonio;
    new.is_admin := old.is_admin;
    new.email := old.email;
    new.inscricao_paga := old.inscricao_paga;
    new.inscricao_paga_em := old.inscricao_paga_em;
  end if;
  return new;
end;
$$;
create trigger travar_perfil before update on perfis
for each row execute function travar_campos_perfil();

-- Admin faz tudo
create policy "admin perfis" on perfis for all using (eh_admin()) with check (eh_admin());
create policy "admin clubes" on clubes for all using (eh_admin()) with check (eh_admin());
create policy "admin jogadores" on jogadores for all using (eh_admin()) with check (eh_admin());
create policy "admin rodadas" on rodadas for all using (eh_admin()) with check (eh_admin());
create policy "admin regras" on regras_pontuacao for all using (eh_admin()) with check (eh_admin());
create policy "admin scouts" on scouts for all using (eh_admin()) with check (eh_admin());

-- As funções de escrita rodam como security definer e checam permissão por dentro
revoke all on function entrar_com_convite(text) from public, anon;
grant execute on function entrar_com_convite(text) to authenticated;
revoke all on function gerar_novo_convite() from public, anon;
grant execute on function gerar_novo_convite() to authenticated;
grant execute on function convite_valido(text) to anon, authenticated;
revoke all on function salvar_escalacao(text, int[], int) from public, anon;
grant execute on function salvar_escalacao(text, int[], int) to authenticated;
revoke all on function abrir_rodada(int, timestamptz) from public, anon;
grant execute on function abrir_rodada(int, timestamptz) to authenticated;
revoke all on function fechar_rodada(int) from public, anon;
grant execute on function fechar_rodada(int) to authenticated;
revoke all on function pontuar_rodada(int) from public, anon;
grant execute on function pontuar_rodada(int) to authenticated;
