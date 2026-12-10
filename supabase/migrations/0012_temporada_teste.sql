-- Temporada usada no modo de teste (ex.: 2024, que o plano grátis da API-Football libera).
alter table configuracao add column if not exists temporada_teste int;

notify pgrst, 'reload schema';
