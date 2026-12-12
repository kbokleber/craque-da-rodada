-- Fotos dos atletas: a ESPN só tem foto de parte dos jogadores. A foto passa a ser gravada no atleta,
-- vinda da fonte de cada campeonato (Cartola no Brasileirão, Fantasy Premier League na Premier League)
-- ou da ESPN quando ela existe. Sem foto, a tela mostra o escudo do clube.
alter table jogadores add column if not exists foto_url text;
-- quando a foto (ou a falta dela na ESPN) foi conferida
alter table jogadores add column if not exists foto_verificada_em timestamptz;
alter table campeonatos add column if not exists ultima_atualizacao_fotos timestamptz;

notify pgrst, 'reload schema';
