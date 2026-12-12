-- Vários campeonatos: cada liga escolhe um campeonato na criação.
-- Clubes, atletas, jogos, rodadas, mercado, scouts, escalações e patrimônio ficam separados por campeonato.
-- O que já existe (Brasileirão, liga "Pangas Twice") vira o campeonato 1 e continua igual.
-- As funções ganham um parâmetro p_campeonato no fim, com padrão 1: chamadas antigas continuam valendo.

-- ------------------------------------------------------------------ campeonatos

create table if not exists campeonatos (
  id serial primary key,
  nome text not null,
  -- código da liga na ESPN (scouts, elencos, ao vivo), ex.: bra.1, eng.1
  espn_liga text not null,
  -- código no football-data.org (calendário), ex.: BSA, PL
  fd_codigo text not null,
  -- país, para a IA buscar notícias e dar notas de relevância
  pais text not null default 'Brasil',
  -- temporada que começa num ano e termina no outro (europeu: ago a mai). Fica o ano em que começa.
  virada_ano boolean not null default false,
  temporada int not null default extract(year from now())::int,
  modo_teste boolean not null default false,
  temporada_teste int,
  abrir_automatico boolean not null default true,
  ultima_sincronizacao timestamptz,
  ultima_importacao_elencos timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

insert into campeonatos (id, nome, espn_liga, fd_codigo, pais, virada_ano, temporada, modo_teste, temporada_teste,
                         abrir_automatico, ultima_sincronizacao, ultima_importacao_elencos)
select 1, 'Brasileirão Série A', 'bra.1', 'BSA', 'Brasil', false,
       coalesce(c.temporada, extract(year from now())::int), coalesce(c.modo_teste, false), c.temporada_teste,
       coalesce(c.abrir_automatico, true), c.ultima_sincronizacao, c.ultima_importacao_elencos
from configuracao c where c.id = 1
on conflict (id) do nothing;

insert into campeonatos (id, nome, espn_liga, fd_codigo, pais, virada_ano, temporada)
values (2, 'Premier League', 'eng.1', 'PL', 'Inglaterra', true, 2026)
on conflict (id) do nothing;

select setval('campeonatos_id_seq', greatest((select max(id) from campeonatos), 1));

alter table campeonatos enable row level security;
drop policy if exists "cadastrados leem campeonatos" on campeonatos;
create policy "cadastrados leem campeonatos" on campeonatos for select using (eh_cadastrado());
drop policy if exists "admin campeonatos" on campeonatos;
create policy "admin campeonatos" on campeonatos for all using (eh_admin()) with check (eh_admin());
grant select, insert, update, delete on campeonatos to authenticated;
grant all on campeonatos to service_role;
grant usage, select on sequence campeonatos_id_seq to authenticated, service_role;

-- ------------------------------------------------------------------ campeonato em cada tabela

alter table ligas add column if not exists campeonato_id int not null default 1 references campeonatos (id);
alter table clubes add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;
alter table jogadores add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;
alter table partidas add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;
alter table rodadas add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;
alter table escalacoes add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;
alter table scouts add column if not exists campeonato_id int not null default 1 references campeonatos (id) on delete cascade;

create index if not exists clubes_campeonato_idx on clubes (campeonato_id);
create index if not exists jogadores_campeonato_idx on jogadores (campeonato_id);
create index if not exists partidas_campeonato_rodada_idx on partidas (campeonato_id, rodada);
create index if not exists escalacoes_campeonato_rodada_idx on escalacoes (campeonato_id, rodada);
create index if not exists scouts_campeonato_rodada_idx on scouts (campeonato_id, rodada);

-- o atleta é do campeonato do clube; o scout é do campeonato do atleta (sempre, sem depender do app)
create or replace function campeonato_do_jogador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.campeonato_id := coalesce((select campeonato_id from clubes where id = new.clube_id), new.campeonato_id);
  return new;
end;
$$;
drop trigger if exists campeonato_do_jogador on jogadores;
create trigger campeonato_do_jogador before insert or update of clube_id on jogadores
for each row execute function campeonato_do_jogador();

create or replace function campeonato_do_scout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.campeonato_id := coalesce((select campeonato_id from jogadores where id = new.jogador_id), new.campeonato_id);
  return new;
end;
$$;
drop trigger if exists campeonato_do_scout on scouts;
create trigger campeonato_do_scout before insert or update of jogador_id on scouts
for each row execute function campeonato_do_scout();

-- únicos passam a valer dentro do campeonato
alter table clubes drop constraint if exists clubes_nome_key;
alter table clubes drop constraint if exists clubes_sigla_key;
alter table clubes drop constraint if exists clubes_espn_id_key;
alter table clubes drop constraint if exists clubes_externo_id_key;
alter table clubes add constraint clubes_campeonato_nome_key unique (campeonato_id, nome);
alter table clubes add constraint clubes_campeonato_sigla_key unique (campeonato_id, sigla);
alter table clubes add constraint clubes_campeonato_espn_id_key unique (campeonato_id, espn_id);
alter table clubes add constraint clubes_campeonato_externo_id_key unique (campeonato_id, externo_id);
alter table jogadores drop constraint if exists jogadores_espn_id_key;
alter table jogadores add constraint jogadores_campeonato_espn_id_key unique (campeonato_id, espn_id);

-- rodadas: número dentro do campeonato
alter table scouts drop constraint if exists scouts_rodada_fkey;
alter table escalacoes drop constraint if exists escalacoes_rodada_fkey;
alter table rodadas drop constraint if exists rodadas_pkey;
alter table rodadas add primary key (campeonato_id, numero);
alter table escalacoes add constraint escalacoes_rodada_fkey
  foreign key (campeonato_id, rodada) references rodadas (campeonato_id, numero) on delete cascade;
alter table scouts add constraint scouts_rodada_fkey
  foreign key (campeonato_id, rodada) references rodadas (campeonato_id, numero) on delete cascade;

-- um time por pessoa, por rodada, em cada campeonato
alter table escalacoes drop constraint if exists escalacoes_usuario_id_rodada_key;
alter table escalacoes add constraint escalacoes_usuario_campeonato_rodada_key unique (usuario_id, campeonato_id, rodada);

-- ------------------------------------------------------------------ patrimônio por campeonato

create table if not exists carteiras (
  usuario_id uuid not null references perfis (id) on delete cascade,
  campeonato_id int not null references campeonatos (id) on delete cascade,
  patrimonio numeric(8, 2) not null,
  primary key (usuario_id, campeonato_id)
);
insert into carteiras (usuario_id, campeonato_id, patrimonio)
select id, 1, patrimonio from perfis
on conflict do nothing;

alter table carteiras enable row level security;
drop policy if exists "membros leem carteiras" on carteiras;
create policy "membros leem carteiras" on carteiras for select using (eh_membro() or usuario_id = auth.uid());
drop policy if exists "admin carteiras" on carteiras;
create policy "admin carteiras" on carteiras for all using (eh_admin()) with check (eh_admin());
grant select, insert, update, delete on carteiras to authenticated;
grant all on carteiras to service_role;

-- patrimônio de alguém num campeonato (quem ainda não jogou nele começa com o patrimônio inicial)
create or replace function patrimonio_de(p_usuario uuid, p_campeonato int) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select patrimonio from carteiras where usuario_id = p_usuario and campeonato_id = p_campeonato),
    (select patrimonio_inicial from configuracao where id = 1),
    100
  );
$$;
grant execute on function patrimonio_de(uuid, int) to authenticated, service_role;

-- ------------------------------------------------------------------ ranking por liga (só o campeonato da liga)

drop view if exists ranking_liga;
create view ranking_liga with (security_invoker = true) as
select
  m.liga_id,
  p.id as usuario_id,
  p.nome,
  p.nome_time,
  p.camisa,
  patrimonio_de(p.id, l.campeonato_id) as patrimonio,
  coalesce(sum(e.pontos), 0) as pontos,
  count(e.pontos) as rodadas_jogadas
from liga_membros m
join ligas l on l.id = m.liga_id
join perfis p on p.id = m.usuario_id
left join escalacoes e on e.usuario_id = p.id and e.campeonato_id = l.campeonato_id and e.pontos is not null
where m.inscricao_paga or l.taxa_inscricao = 0
group by m.liga_id, p.id, l.campeonato_id;
grant select on ranking_liga to authenticated;

-- escalações dos outros: só depois que o mercado daquela rodada (daquele campeonato) fecha
drop policy if exists "ver escalacoes" on escalacoes;
create policy "ver escalacoes" on escalacoes for select using (
  usuario_id = (select auth.uid())
  or (
    exists (
      select 1 from rodadas r
      where r.campeonato_id = escalacoes.campeonato_id and r.numero = escalacoes.rodada
        and r.status in ('fechada', 'pontuada')
    )
    and (eh_admin() or exists (
      select 1 from liga_membros a join liga_membros b on a.liga_id = b.liga_id
      where a.usuario_id = (select auth.uid()) and b.usuario_id = escalacoes.usuario_id
    ))
  )
);

-- ------------------------------------------------------------------ rodadas

drop function if exists abrir_rodada(int, timestamptz);
create or replace function abrir_rodada(p_numero int, p_fecha_em timestamptz, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update rodadas set status = 'fechada'
  where campeonato_id = p_campeonato and status = 'aberta' and numero <> p_numero;
  insert into rodadas (campeonato_id, numero, status, fecha_em) values (p_campeonato, p_numero, 'aberta', p_fecha_em)
  on conflict (campeonato_id, numero) do update
    set status = 'aberta', fecha_em = coalesce(excluded.fecha_em, rodadas.fecha_em);
end;
$$;

drop function if exists fechar_rodada(int);
create or replace function fechar_rodada(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update rodadas set status = 'fechada' where campeonato_id = p_campeonato and numero = p_numero;
end;
$$;

-- fecha o mercado no prazo e abre a próxima rodada; sem campeonato, faz isso em todos
drop function if exists atualizar_rodadas();
create or replace function atualizar_rodadas(p_campeonato int default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c record;
  v_prox int;
begin
  update rodadas set status = 'fechada'
  where status = 'aberta' and fecha_em is not null and fecha_em <= now()
    and (p_campeonato is null or campeonato_id = p_campeonato);

  for c in select id, abrir_automatico from campeonatos where p_campeonato is null or id = p_campeonato loop
    if c.abrir_automatico
       and not exists (select 1 from rodadas where campeonato_id = c.id and status in ('aberta', 'fechada')) then
      select numero into v_prox
      from rodadas
      where campeonato_id = c.id and status = 'planejada' and (fecha_em is null or fecha_em > now())
      order by numero
      limit 1;
      if v_prox is not null then
        update rodadas set status = 'aberta' where campeonato_id = c.id and numero = v_prox;
      end if;
      v_prox := null;
    end if;
  end loop;
end;
$$;

drop function if exists recalcular_prazos();
create or replace function recalcular_prazos(p_campeonato int default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into rodadas (campeonato_id, numero, status)
  select distinct campeonato_id, rodada, 'planejada'::status_rodada from partidas
  where rodada is not null and (p_campeonato is null or campeonato_id = p_campeonato)
  on conflict (campeonato_id, numero) do nothing;

  update rodadas r set fecha_em = sub.primeiro - make_interval(mins => c.fechar_minutos_antes)
  from (
    select campeonato_id, rodada, min(data_hora) as primeiro
    from partidas
    where status not in ('POSTPONED', 'CANCELLED', 'SUSPENDED') and data_hora is not null
      and (p_campeonato is null or campeonato_id = p_campeonato)
    group by campeonato_id, rodada
  ) sub, configuracao c
  where c.id = 1 and r.campeonato_id = sub.campeonato_id and r.numero = sub.rodada and r.status in ('planejada', 'aberta');
end;
$$;

-- ------------------------------------------------------------------ pontuação

drop function if exists lancar_tecnicos(int);
create or replace function lancar_tecnicos(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into scouts (rodada, jogador_id, api)
  select p_numero, j.id,
    jsonb_build_object(
      case
        when (case when p.mandante_id = j.clube_id then p.gols_mandante - p.gols_visitante
                   else p.gols_visitante - p.gols_mandante end) > 0 then 'V'
        when p.gols_mandante = p.gols_visitante then 'E'
        else 'D'
      end, 1)
  from jogadores j
  join partidas p on p.campeonato_id = p_campeonato and p.rodada = p_numero and j.clube_id in (p.mandante_id, p.visitante_id)
  where j.posicao = 'TEC' and j.ativo and j.campeonato_id = p_campeonato
    and p.gols_mandante is not null and p.gols_visitante is not null
  on conflict (rodada, jogador_id) do update
    set api = scouts.api || excluded.api;
end;
$$;

drop function if exists aplicar_substituicoes(int);
create or replace function aplicar_substituicoes(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e record;
  res record;
  v_sai int;
  v_pts_res numeric;
  v_pts_sai numeric;
begin
  -- titulares contam se jogaram; reservas começam fora
  update escalacao_jogadores ej set entrou = (
    not ej.reserva and exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
  )
  from escalacoes es
  where es.id = ej.escalacao_id and es.rodada = p_numero and es.campeonato_id = p_campeonato;

  for e in select id, capitao_id from escalacoes where rodada = p_numero and campeonato_id = p_campeonato loop
    for res in
      select ej.jogador_id, ej.luxo, j.posicao
      from escalacao_jogadores ej join jogadores j on j.id = ej.jogador_id
      where ej.escalacao_id = e.id and ej.reserva
        and exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
    loop
      -- titular da posição que não jogou (o capitão por último)
      select ej.jogador_id into v_sai
      from escalacao_jogadores ej join jogadores j on j.id = ej.jogador_id
      where ej.escalacao_id = e.id and not ej.reserva and j.posicao = res.posicao
        and not exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
      order by (ej.jogador_id = e.capitao_id), ej.jogador_id
      limit 1;

      if v_sai is not null then
        update escalacao_jogadores set entrou = true where escalacao_id = e.id and jogador_id = res.jogador_id;
      elsif res.luxo then
        -- todos jogaram: o de luxo entra no lugar do que pontuou menos, se fez mais pontos
        select ej.jogador_id, s.pontos into v_sai, v_pts_sai
        from escalacao_jogadores ej
        join jogadores j on j.id = ej.jogador_id
        join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
        where ej.escalacao_id = e.id and not ej.reserva and j.posicao = res.posicao
          and ej.jogador_id <> e.capitao_id
        order by s.pontos, ej.jogador_id
        limit 1;

        select pontos into v_pts_res from scouts where jogador_id = res.jogador_id and rodada = p_numero;

        if v_sai is not null and v_pts_res > v_pts_sai then
          update escalacao_jogadores set entrou = false where escalacao_id = e.id and jogador_id = v_sai;
          update escalacao_jogadores set entrou = true where escalacao_id = e.id and jogador_id = res.jogador_id;
        end if;
      end if;
      v_sai := null;
    end loop;
  end loop;
end;
$$;

drop function if exists atualizar_parciais(int);
create or replace function atualizar_parciais(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select status from rodadas where campeonato_id = p_campeonato and numero = p_numero) is distinct from 'fechada' then
    return;
  end if;

  update scouts s set pontos = calcular_pontos(s.valores)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato and j.posicao <> 'TEC'
    and s.pontos is distinct from calcular_pontos(s.valores);

  -- técnico entra assim que o clube tiver alguém em campo
  insert into scouts (rodada, jogador_id)
  select distinct p_numero, t.id
  from jogadores t
  join jogadores j2 on j2.clube_id = t.clube_id and j2.posicao <> 'TEC'
  join scouts s2 on s2.jogador_id = j2.id and s2.rodada = p_numero
  where t.posicao = 'TEC' and t.ativo and t.campeonato_id = p_campeonato
  on conflict (rodada, jogador_id) do nothing;

  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato and j.posicao = 'TEC';
end;
$$;

drop function if exists pontuar_rodada_sistema(int);
create or replace function pontuar_rodada_sistema(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  select status into v_status from rodadas where campeonato_id = p_campeonato and numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  perform lancar_tecnicos(p_numero, p_campeonato);

  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero and campeonato_id = p_campeonato;

  -- técnico: média dos pontos dos atletas do clube que entraram em campo na rodada
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato and j.posicao = 'TEC';

  perform aplicar_substituicoes(p_numero, p_campeonato);

  -- capitão vale 1,5x, só se ele mesmo pontuou (reserva não herda a braçadeira)
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 1.5 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = p_numero and e.campeonato_id = p_campeonato;

  -- valoriza quem passou do mínimo do seu preço; desvaloriza quem ficou abaixo
  update scouts s set variacao = round(greatest(j.preco + (s.pontos - minimo_valorizar(j.preco)) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero and s.campeonato_id = p_campeonato;

  -- patrimônio do campeonato: cada um ganha/perde a variação dos atletas que entraram em campo por ele
  insert into carteiras (usuario_id, campeonato_id, patrimonio)
  select e.usuario_id, p_campeonato, greatest(patrimonio_de(e.usuario_id, p_campeonato) + coalesce((
    select sum(s.variacao)
    from escalacao_jogadores ej
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0), 0)
  from escalacoes e
  where e.rodada = p_numero and e.campeonato_id = p_campeonato
  on conflict (usuario_id, campeonato_id) do update set patrimonio = excluded.patrimonio;

  update rodadas set status = 'pontuada' where campeonato_id = p_campeonato and numero = p_numero;
  perform atualizar_rodadas(p_campeonato);
end;
$$;

drop function if exists pontuar_rodada(int);
create or replace function pontuar_rodada(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  perform pontuar_rodada_sistema(p_numero, p_campeonato);
end;
$$;

-- ------------------------------------------------------------------ escalação

drop function if exists salvar_escalacao(text, int[], int, int[], int);
create or replace function salvar_escalacao(
  p_formacao text, p_jogadores int[], p_capitao int, p_reservas int[] default '{}', p_luxo int default null,
  p_campeonato int default 1
)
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
  if not eh_admin() and not exists (
    select 1 from liga_membros m join ligas l on l.id = m.liga_id
    where m.usuario_id = auth.uid() and l.campeonato_id = p_campeonato and (m.inscricao_paga or l.taxa_inscricao = 0)
  ) then
    raise exception 'Você não está em nenhuma liga deste campeonato.';
  end if;

  select numero, fecha_em into v_rodada, v_fecha
  from rodadas where campeonato_id = p_campeonato and status = 'aberta' order by numero limit 1;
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

  if exists (
    select 1 from jogadores where id = any (p_jogadores || coalesce(p_reservas, '{}')) and campeonato_id <> p_campeonato
  ) then
    raise exception 'Tem atleta de outro campeonato no time.';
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

  -- reservas
  p_reservas := coalesce(p_reservas, '{}');
  if (select count(distinct x) from unnest(p_reservas) x) <> coalesce(array_length(p_reservas, 1), 0) then
    raise exception 'Reserva repetido.';
  end if;
  if exists (select 1 from unnest(p_reservas) x where x = any (p_jogadores)) then
    raise exception 'Um titular não pode ser reserva ao mesmo tempo.';
  end if;
  if (select count(*) from jogadores where id = any (p_reservas) and ativo) <> coalesce(array_length(p_reservas, 1), 0) then
    raise exception 'Reserva fora do mercado.';
  end if;
  if exists (
    select 1 from jogadores j where j.id = any (p_reservas)
    group by j.posicao having count(*) > 1 or j.posicao = 'TEC'
  ) then
    raise exception 'Escolha no máximo um reserva por posição (técnico não tem reserva).';
  end if;
  if exists (
    select 1 from jogadores j
    where j.id = any (p_reservas)
      and not exists (select 1 from vagas_formacao(p_formacao) v where v.pos = j.posicao and v.qtd > 0)
  ) then
    raise exception 'A formação % não tem essa posição para o reserva.', p_formacao;
  end if;
  if exists (
    select 1 from jogadores j
    where j.id = any (p_reservas)
      and j.preco > (select max(t.preco) from jogadores t where t.id = any (p_jogadores) and t.posicao = j.posicao)
  ) then
    raise exception 'O reserva precisa custar no máximo o mesmo que o titular mais caro da posição.';
  end if;
  if p_luxo is not null and not (p_luxo = any (p_reservas)) then
    raise exception 'O reserva de luxo precisa estar no banco.';
  end if;

  select coalesce(sum(preco), 0) into v_custo from jogadores where id = any (p_jogadores);
  v_patrimonio := patrimonio_de(auth.uid(), p_campeonato);
  if v_custo > v_patrimonio then
    raise exception 'Time custa % e você tem %.', v_custo, v_patrimonio;
  end if;

  insert into escalacoes (usuario_id, campeonato_id, rodada, formacao, capitao_id, custo, atualizado_em)
  values (auth.uid(), p_campeonato, v_rodada, p_formacao, p_capitao, v_custo, now())
  on conflict (usuario_id, campeonato_id, rodada) do update
    set formacao = excluded.formacao,
        capitao_id = excluded.capitao_id,
        custo = excluded.custo,
        atualizado_em = now()
  returning id into v_id;

  delete from escalacao_jogadores where escalacao_id = v_id;
  insert into escalacao_jogadores (escalacao_id, jogador_id, preco_pago, reserva, luxo)
  select v_id, id, preco, false, false from jogadores where id = any (p_jogadores)
  union all
  select v_id, id, preco, true, id is not distinct from p_luxo from jogadores where id = any (p_reservas);

  return v_id;
end;
$$;

-- ------------------------------------------------------------------ sessão

-- Campeonatos que o usuário logado pode ver: os das ligas dele (liberadas) ou todos os ativos, se admin
create or replace function meus_campeonatos() returns setof int
language sql stable security definer set search_path = public as $$
  select id from campeonatos where ativo and exists (select 1 from perfis where id = auth.uid() and is_admin)
  union
  select l.campeonato_id from liga_membros m join ligas l on l.id = m.liga_id
  where m.usuario_id = auth.uid() and (m.inscricao_paga or l.taxa_inscricao = 0);
$$;
grant execute on function meus_campeonatos() to authenticated;

drop function if exists sessao_atual();
create or replace function sessao_atual(p_campeonato int default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_perfil jsonb;
  v_config jsonb;
  v_membro boolean := false;
  v_rodada jsonb;
  v_ligas jsonb := '[]'::jsonb;
  v_campeonatos jsonb := '[]'::jsonb;
  v_camp int;
  v_campeonato jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  v_membro := eh_membro();

  -- campeonato pedido (cookie), se a pessoa tiver acesso; senão o primeiro dela
  if v_membro then
    select coalesce(
      (select id from meus_campeonatos() id where id = p_campeonato),
      (select min(id) from meus_campeonatos() id)
    ) into v_camp;
  end if;
  v_camp := coalesce(v_camp, 1);

  select to_jsonb(p) into v_perfil
  from (
    select id, email, nome, nome_time, camisa, clube_coracao, patrimonio_de(id, v_camp) as patrimonio, is_admin,
           inscricao_paga, (pro_ate is not null and pro_ate > now()) as pro, pro_ate
    from perfis where id = v_uid
  ) p;

  if v_perfil is null then
    return jsonb_build_object('perfil', null, 'config', null, 'membro', false, 'rodada', null, 'ligas', v_ligas,
                              'campeonato', null, 'campeonatos', v_campeonatos);
  end if;

  select to_jsonb(c) into v_campeonato
  from (
    select id, nome, espn_liga, fd_codigo, pais, virada_ano, temporada, modo_teste, temporada_teste, abrir_automatico,
           ultima_sincronizacao
    from campeonatos where id = v_camp
  ) c;

  select to_jsonb(c) into v_config
  from (
    select cf.nome_liga, cf.taxa_inscricao, cf.chave_pix, cf.instrucoes_pagamento, cf.patrimonio_inicial, cf.codigo_convite,
           cf.regras_texto, cp.temporada, cf.fechar_minutos_antes, cp.abrir_automatico, cp.ultima_sincronizacao,
           cf.af_limite_diario, cf.preco_inicial
    from configuracao cf, campeonatos cp where cf.id = 1 and cp.id = v_camp
  ) c;

  if v_membro then
    if exists (select 1 from rodadas where campeonato_id = v_camp and status = 'aberta' and fecha_em is not null and fecha_em <= now())
       or not exists (select 1 from rodadas where campeonato_id = v_camp and status in ('aberta', 'fechada')) then
      perform atualizar_rodadas(v_camp);
    end if;

    select to_jsonb(r) into v_rodada
    from (
      select numero, status, fecha_em from rodadas where campeonato_id = v_camp and status = 'aberta' order by numero limit 1
    ) r;
    if v_rodada is null then
      select to_jsonb(r) into v_rodada
      from (
        select numero, status, fecha_em from rodadas
        where campeonato_id = v_camp and status <> 'planejada' order by numero desc limit 1
      ) r;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome) order by l.id), '[]'::jsonb)
      into v_ligas
    from ligas l
    where l.id in (select minhas_ligas()) and l.campeonato_id = v_camp;

    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.id), '[]'::jsonb)
      into v_campeonatos
    from campeonatos c
    where c.id in (select meus_campeonatos());
  end if;

  return jsonb_build_object(
    'perfil', v_perfil,
    'config', v_config,
    'membro', v_membro,
    'rodada', v_rodada,
    'ligas', v_ligas,
    'campeonato', v_campeonato,
    'campeonatos', v_campeonatos
  );
end;
$$;

-- ------------------------------------------------------------------ modo de teste, por campeonato

drop function if exists teste_iniciar();
create or replace function teste_iniciar(p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  if (select modo_teste from campeonatos where id = p_campeonato) then
    raise exception 'O modo de teste já está ligado. Apague os dados de teste para começar de novo.';
  end if;
  if exists (select 1 from escalacoes where campeonato_id = p_campeonato)
     or exists (select 1 from rodadas where campeonato_id = p_campeonato and status = 'pontuada') then
    raise exception 'O campeonato de verdade já começou (há escalações ou rodadas pontuadas). Não dá para testar por cima.';
  end if;

  delete from partidas where campeonato_id = p_campeonato;
  delete from rodadas where campeonato_id = p_campeonato;
  insert into teste_precos (jogador_id, preco)
  select id, preco from jogadores where campeonato_id = p_campeonato
  on conflict do nothing;
  update campeonatos set modo_teste = true where id = p_campeonato;
end;
$$;

drop function if exists teste_elencos_ficticios();
create or replace function teste_elencos_ficticios(p_campeonato int default 1)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v int;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  insert into jogadores (nome, clube_id, posicao, preco, teste)
  select initcap(lower(case p when 'GOL' then 'Goleiro' when 'LAT' then 'Lateral' when 'ZAG' then 'Zagueiro'
                               when 'MEI' then 'Meia' when 'ATA' then 'Atacante' else 'Técnico' end))
         || case when p = 'TEC' then '' else ' ' || k end || ' · ' || c.sigla,
         c.id, p::posicao, round((3 + random() * 12)::numeric, 2), true
  from clubes c
  cross join (values ('GOL', 2), ('LAT', 3), ('ZAG', 3), ('MEI', 5), ('ATA', 4), ('TEC', 1)) q(p, qtd)
  cross join lateral generate_series(1, q.qtd) k
  where c.campeonato_id = p_campeonato
    and not exists (select 1 from jogadores j where j.clube_id = c.id)
    and exists (select 1 from partidas pa where pa.campeonato_id = p_campeonato and c.id in (pa.mandante_id, pa.visitante_id));
  get diagnostics v = row_count;
  return v;
end;
$$;

drop function if exists teste_gerar(int);
create or replace function teste_gerar(p_rodadas int default 5, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_clubes int[];
  v_n int;
  v_r int;
  v_i int;
  v_cores text[] := array['#dc2626','#2563eb','#16a34a','#f59e0b','#7c3aed','#0891b2','#db2777','#65a30d','#ea580c','#475569'];
  v_nomes text[] := array['Trovão','Ventania','Relâmpago','Tempestade','Furacão','Brisa','Granizo','Neblina','Garoa','Orvalho'];
  c int;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  perform teste_iniciar(p_campeonato);

  -- 10 clubes fictícios com elenco completo
  for v_i in 1..10 loop
    insert into clubes (campeonato_id, nome, sigla, cor, teste)
    values (p_campeonato, v_nomes[v_i] || ' FC (teste)', 'T' || lpad(v_i::text, 2, '0'), v_cores[v_i], true)
    returning id into c;

    insert into jogadores (nome, clube_id, posicao, preco, teste)
    select v_nomes[v_i] || ' ' || p || ' ' || k, c, p::posicao, round((3 + random() * 12)::numeric, 2), true
    from (values ('GOL', 2), ('LAT', 3), ('ZAG', 3), ('MEI', 5), ('ATA', 4), ('TEC', 1)) q(p, qtd),
         generate_series(1, q.qtd) k;
  end loop;

  select array_agg(id order by id) into v_clubes from clubes where teste and campeonato_id = p_campeonato;
  v_n := array_length(v_clubes, 1);

  -- rodízio simples: cada rodada tem 5 jogos, sem horário (o admin controla o relógio)
  for v_r in 1..p_rodadas loop
    insert into rodadas (campeonato_id, numero, status) values (p_campeonato, v_r, 'planejada');
    for v_i in 0..(v_n / 2 - 1) loop
      insert into partidas (id, campeonato_id, rodada, mandante_id, visitante_id, data_hora, status)
      values (
        -(p_campeonato * 100000 + v_r * 100 + v_i),
        p_campeonato,
        v_r,
        v_clubes[1 + ((v_i + v_r) % v_n)],
        v_clubes[1 + ((v_n - 1 - v_i + v_r) % v_n)],
        now() + make_interval(days => v_r * 7),
        'SCHEDULED'
      );
    end loop;
  end loop;

  update rodadas set status = 'aberta' where campeonato_id = p_campeonato and numero = 1;
end;
$$;

drop function if exists teste_simular_rodada(boolean);
create or replace function teste_simular_rodada(p_scouts_prontos boolean default false, p_campeonato int default 1)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_rodada int;
  p record;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  if not (select modo_teste from campeonatos where id = p_campeonato) then
    raise exception 'Só funciona no modo de teste.';
  end if;

  select numero into v_rodada from rodadas
  where campeonato_id = p_campeonato and status in ('aberta', 'fechada') order by numero limit 1;
  if v_rodada is null then raise exception 'Não há rodada para simular. Gere mais rodadas ou apague os testes.'; end if;

  update rodadas set status = 'fechada' where campeonato_id = p_campeonato and numero = v_rodada;

  -- placares: o real (reprise) ou sorteado
  update partidas set
    gols_mandante = coalesce(real_mandante, floor(random() * 4)::int),
    gols_visitante = coalesce(real_visitante, floor(random() * 3)::int),
    status = 'FINISHED'
  where campeonato_id = p_campeonato and rodada = v_rodada;

  if p_scouts_prontos then
    perform pontuar_rodada_sistema(v_rodada, p_campeonato);
    return v_rodada;
  end if;

  -- scouts: cada jogador de linha tem 75% de chance de ter jogado
  for p in select * from partidas where campeonato_id = p_campeonato and rodada = v_rodada loop
    insert into scouts (rodada, jogador_id, api)
    select v_rodada, j.id,
      jsonb_strip_nulls(jsonb_build_object(
        'G',  nullif(case j.posicao when 'ATA' then floor(random() * 1.8) when 'MEI' then floor(random() * 1.3) else floor(random() * 1.05) end, 0),
        'A',  nullif(floor(random() * 1.3), 0),
        'FD', nullif(floor(random() * case when j.posicao in ('ATA', 'MEI') then 3 else 1.3 end), 0),
        'FF', nullif(floor(random() * case when j.posicao in ('ATA', 'MEI') then 3 else 1.5 end), 0),
        'DS', nullif(floor(random() * case when j.posicao in ('ZAG', 'LAT', 'MEI') then 4 else 1.5 end), 0),
        'FS', nullif(floor(random() * 3), 0),
        'FC', nullif(floor(random() * 3), 0),
        'CA', nullif(floor(random() * 1.25), 0),
        'CV', nullif(floor(random() * 1.03), 0),
        'I',  case when j.posicao = 'ATA' then nullif(floor(random() * 2), 0) end,
        'DE', case when j.posicao = 'GOL' then nullif(floor(random() * 6), 0) end,
        'GS', case when j.posicao = 'GOL' then nullif(case when j.clube_id = p.mandante_id then p.gols_visitante else p.gols_mandante end, 0) end,
        'SG', case when j.posicao in ('GOL', 'ZAG', 'LAT')
                    and (case when j.clube_id = p.mandante_id then p.gols_visitante else p.gols_mandante end) = 0 then 1 end
      ))
    from jogadores j
    where j.clube_id in (p.mandante_id, p.visitante_id)
      and j.ativo and j.posicao <> 'TEC'
      -- um goleiro por time; os demais com 75% de chance
      and (case when j.posicao = 'GOL'
                then j.id = (select min(id) from jogadores g where g.clube_id = j.clube_id and g.posicao = 'GOL' and g.ativo)
                else random() < 0.75 end)
    on conflict (rodada, jogador_id) do update set api = excluded.api;
  end loop;

  perform pontuar_rodada_sistema(v_rodada, p_campeonato);
  return v_rodada;
end;
$$;

-- Apaga o que é de jogo de um campeonato (rodadas, jogos, scouts, escalações) e volta preços e patrimônios ao início.
-- Usuários, ligas, configurações e regras continuam. Os outros campeonatos não são tocados.
drop function if exists teste_limpar();
create or replace function teste_limpar(p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  delete from escalacoes where campeonato_id = p_campeonato;
  delete from scouts where campeonato_id = p_campeonato;
  delete from partidas where campeonato_id = p_campeonato;
  delete from rodadas where campeonato_id = p_campeonato;
  delete from jogadores where teste and campeonato_id = p_campeonato;
  delete from clubes where teste and campeonato_id = p_campeonato;
  -- quem já existia volta ao preço de antes; quem entrou durante os testes volta ao preço inicial
  update jogadores j set preco = coalesce(
    (select t.preco from teste_precos t where t.jogador_id = j.id),
    (select preco_inicial from configuracao where id = 1)
  ) where j.campeonato_id = p_campeonato;
  delete from teste_precos t using jogadores j where j.id = t.jogador_id and j.campeonato_id = p_campeonato;
  delete from carteiras where campeonato_id = p_campeonato;
  update campeonatos set modo_teste = false where id = p_campeonato;
end;
$$;

-- ------------------------------------------------------------------ permissões das funções

revoke all on function abrir_rodada(int, timestamptz, int) from public, anon;
revoke all on function fechar_rodada(int, int) from public, anon;
revoke all on function pontuar_rodada(int, int) from public, anon;
revoke all on function pontuar_rodada_sistema(int, int) from public, anon, authenticated;
revoke all on function lancar_tecnicos(int, int) from public, anon, authenticated;
revoke all on function aplicar_substituicoes(int, int) from public, anon, authenticated;
revoke all on function atualizar_parciais(int, int) from public, anon;
revoke all on function salvar_escalacao(text, int[], int, int[], int, int) from public, anon;
revoke all on function sessao_atual(int) from public, anon;
grant execute on function abrir_rodada(int, timestamptz, int), fechar_rodada(int, int), pontuar_rodada(int, int),
  atualizar_parciais(int, int), salvar_escalacao(text, int[], int, int[], int, int), sessao_atual(int),
  atualizar_rodadas(int), recalcular_prazos(int),
  teste_iniciar(int), teste_elencos_ficticios(int), teste_gerar(int, int), teste_simular_rodada(boolean, int), teste_limpar(int)
  to authenticated;
grant execute on function abrir_rodada(int, timestamptz, int), fechar_rodada(int, int), pontuar_rodada(int, int),
  pontuar_rodada_sistema(int, int), lancar_tecnicos(int, int), aplicar_substituicoes(int, int),
  atualizar_parciais(int, int), salvar_escalacao(text, int[], int, int[], int, int), sessao_atual(int),
  atualizar_rodadas(int), recalcular_prazos(int)
  to service_role;

notify pgrst, 'reload schema';
