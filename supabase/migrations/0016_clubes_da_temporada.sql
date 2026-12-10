-- Só os clubes que disputam a temporada aparecem para escolha e escalação,
-- e cada clube usa a sigla oficial (ex.: Coritiba = CFC, Corinthians = COR).
-- Pode rodar de novo sem problema.

alter table clubes add column if not exists ativo boolean not null default true;

do $$
declare
  r record;
begin
  create temp table siglas_oficiais (espn_id int, sigla text, nome text) on commit drop;
  insert into siglas_oficiais values
    (3458, 'CAP', 'Athletico-PR'), (7632, 'CAM', 'Atlético-MG'), (9967, 'BAH', 'Bahia'),
    (6086, 'BOT', 'Botafogo'), (9318, 'CHA', 'Chapecoense'), (874, 'COR', 'Corinthians'),
    (3456, 'CFC', 'Coritiba'), (2022, 'CRU', 'Cruzeiro'), (819, 'FLA', 'Flamengo'),
    (3445, 'FLU', 'Fluminense'), (6273, 'GRE', 'Grêmio'), (1936, 'INT', 'Internacional'),
    (9169, 'MIR', 'Mirassol'), (2029, 'PAL', 'Palmeiras'), (6079, 'RBB', 'RB Bragantino'),
    (4936, 'REM', 'Remo'), (2674, 'SAN', 'Santos'), (2026, 'SAO', 'São Paulo'),
    (3454, 'VAS', 'Vasco da Gama'), (3457, 'VIT', 'Vitória');

  -- clubes ainda sem o id da ESPN: liga pelo nome
  update clubes c set espn_id = s.espn_id
  from siglas_oficiais s
  where c.espn_id is null and not c.teste
    and lower(translate(c.nome, 'ÁÀÃÂÉÊÍÓÔÕÚÇáàãâéêíóôõúç', 'AAAAEEIOOOUCaaaaeeiooouc'))
      = lower(translate(s.nome, 'ÁÀÃÂÉÊÍÓÔÕÚÇáàãâéêíóôõúç', 'AAAAEEIOOOUCaaaaeeiooouc'))
    and not exists (select 1 from clubes o where o.espn_id = s.espn_id);

  -- tira do caminho quem está com uma sigla oficial que não é dele (siglas são únicas)
  update clubes c set sigla = c.sigla || c.id
  where c.sigla in (select sigla from siglas_oficiais)
    and c.espn_id is distinct from (select s.espn_id from siglas_oficiais s where s.sigla = c.sigla);

  for r in select c.id, s.sigla, s.nome from clubes c join siglas_oficiais s on s.espn_id = c.espn_id loop
    update clubes set sigla = r.sigla where id = r.id;
    -- nome só muda se nenhum outro clube já usa (nomes também são únicos)
    update clubes set nome = r.nome where id = r.id and not exists (select 1 from clubes o where o.nome = r.nome and o.id <> r.id);
  end loop;

  -- ativos: os que estão no calendário (ou são da Série A atual); o resto sai das listas
  update clubes c set ativo = (
    c.teste
    or coalesce(c.espn_id in (select espn_id from siglas_oficiais), false)
    or exists (select 1 from partidas p where c.id in (p.mandante_id, p.visitante_id))
  )
  where c.id is not null;
end;
$$;

notify pgrst, 'reload schema';
