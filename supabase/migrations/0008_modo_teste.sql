-- Modo de teste: temporada fictícia com rodadas controladas pelo admin, sem gastar consultas de API.
-- Tudo o que é de teste pode ser apagado com teste_limpar() antes do campeonato de verdade.

alter table configuracao add column modo_teste boolean not null default false;
alter table clubes add column teste boolean not null default false;
alter table jogadores add column teste boolean not null default false;
-- placar real guardado para a reprise (só é revelado quando a rodada é simulada)
alter table partidas add column real_mandante int;
alter table partidas add column real_visitante int;
-- preços antes dos testes, para voltar tudo ao normal depois
create table teste_precos (jogador_id int primary key references jogadores (id) on delete cascade, preco numeric(6, 2) not null);
alter table teste_precos enable row level security;

-- Gera elenco fictício para clubes (reais) que ainda não têm jogadores. Usado na reprise.
create or replace function teste_elencos_ficticios()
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
  where not exists (select 1 from jogadores j where j.clube_id = c.id)
    and exists (select 1 from partidas pa where c.id in (pa.mandante_id, pa.visitante_id));
  get diagnostics v = row_count;
  return v;
end;
$$;

-- Guarda os preços atuais (uma vez) e liga o modo de teste.
create or replace function teste_iniciar()
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  if exists (select 1 from rodadas) then
    raise exception 'Já existem rodadas. Use "Apagar dados de teste" antes de começar de novo.';
  end if;
  insert into teste_precos (jogador_id, preco) select id, preco from jogadores on conflict do nothing;
  update configuracao set modo_teste = true where id = 1;
end;
$$;

-- Cria clubes, jogadores e jogos de mentira e abre a rodada 1.
create or replace function teste_gerar(p_rodadas int default 5)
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
  perform teste_iniciar();

  -- 10 clubes fictícios com elenco completo
  for v_i in 1..10 loop
    insert into clubes (nome, sigla, cor, teste)
    values (v_nomes[v_i] || ' FC (teste)', 'T' || lpad(v_i::text, 2, '0'), v_cores[v_i], true)
    returning id into c;

    insert into jogadores (nome, clube_id, posicao, preco, teste)
    select v_nomes[v_i] || ' ' || p || ' ' || k, c, p::posicao, round((3 + random() * 12)::numeric, 2), true
    from (values ('GOL', 2), ('LAT', 3), ('ZAG', 3), ('MEI', 5), ('ATA', 4), ('TEC', 1)) q(p, qtd),
         generate_series(1, q.qtd) k;
  end loop;

  select array_agg(id order by id) into v_clubes from clubes where teste;
  v_n := array_length(v_clubes, 1);

  -- rodízio simples: cada rodada tem 5 jogos, sem horário (o admin controla o relógio)
  for v_r in 1..p_rodadas loop
    insert into rodadas (numero, status) values (v_r, 'planejada');
    for v_i in 0..(v_n / 2 - 1) loop
      insert into partidas (id, rodada, mandante_id, visitante_id, data_hora, status)
      values (
        -(v_r * 100 + v_i),
        v_r,
        v_clubes[1 + ((v_i + v_r) % v_n)],
        v_clubes[1 + ((v_n - 1 - v_i + v_r) % v_n)],
        now() + make_interval(days => v_r * 7),
        'SCHEDULED'
      );
    end loop;
  end loop;

  update rodadas set status = 'aberta' where numero = 1;
end;
$$;

-- Simula os jogos de uma rodada: fecha o mercado, sorteia placares e scouts e pontua.
-- A próxima rodada abre sozinha.
-- p_scouts_prontos = true quando os scouts reais já vieram da API (reprise); senão, são sorteados.
create or replace function teste_simular_rodada(p_scouts_prontos boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_rodada int;
  p record;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  if not (select modo_teste from configuracao where id = 1) then
    raise exception 'Só funciona no modo de teste.';
  end if;

  select numero into v_rodada from rodadas where status in ('aberta', 'fechada') order by numero limit 1;
  if v_rodada is null then raise exception 'Não há rodada para simular. Gere mais rodadas ou apague os testes.'; end if;

  update rodadas set status = 'fechada' where numero = v_rodada;

  -- placares: o real (reprise) ou sorteado
  update partidas set
    gols_mandante = coalesce(real_mandante, floor(random() * 4)::int),
    gols_visitante = coalesce(real_visitante, floor(random() * 3)::int),
    status = 'FINISHED'
  where rodada = v_rodada;

  if p_scouts_prontos then
    perform pontuar_rodada_sistema(v_rodada);
    return v_rodada;
  end if;

  -- scouts: cada jogador de linha tem 75% de chance de ter jogado
  for p in select * from partidas where rodada = v_rodada loop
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

  perform pontuar_rodada_sistema(v_rodada);
  return v_rodada;
end;
$$;

-- Apaga tudo o que é de jogo (rodadas, jogos, scouts, escalações) e volta preços e patrimônios ao início.
-- Usuários, convites, configurações e regras continuam.
create or replace function teste_limpar()
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  delete from escalacoes where true;
  delete from scouts where true;
  delete from partidas where true;
  delete from rodadas where true;
  delete from clubes where teste;
  delete from jogadores where teste;
  -- quem já existia volta ao preço de antes; quem entrou durante os testes volta ao preço inicial
  update jogadores j set preco = coalesce(
    (select t.preco from teste_precos t where t.jogador_id = j.id),
    (select preco_inicial from configuracao where id = 1)
  ) where true;
  delete from teste_precos where true;
  update perfis set patrimonio = (select patrimonio_inicial from configuracao where id = 1) where true;
  update configuracao set modo_teste = false where id = 1;
end;
$$;

grant execute on function teste_gerar(int), teste_simular_rodada(boolean), teste_limpar(), teste_iniciar(), teste_elencos_ficticios() to authenticated;
grant select, insert, update, delete on teste_precos to authenticated, service_role;
