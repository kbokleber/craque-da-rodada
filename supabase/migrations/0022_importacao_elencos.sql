-- Janela de transferências: os elencos são relidos sozinhos, no máximo 1 vez por dia.
alter table configuracao add column if not exists ultima_importacao_elencos timestamptz;
notify pgrst, 'reload schema';
