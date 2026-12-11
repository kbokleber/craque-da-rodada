-- Prováveis: situação de cada jogador para a próxima rodada.
--   suspenso  → calculado pelos cartões (vermelho na rodada anterior ou 3º amarelo)
--   provavel / duvida / fora → lido por IA nas notícias de provável escalação de cada clube
--   provavel (sem notícia) → titular no último jogo, pela ESPN
alter table jogadores add column if not exists status text
  check (status in ('provavel', 'duvida', 'fora', 'suspenso'));
alter table jogadores add column if not exists status_motivo text;
alter table jogadores add column if not exists status_em timestamptz;

-- quem começou jogando, gravado na importação dos scouts da ESPN
alter table scouts add column if not exists titular boolean;

notify pgrst, 'reload schema';
