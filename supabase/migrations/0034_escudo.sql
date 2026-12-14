-- Escudo do time montado pelo usuário (formato, padrão, cores e símbolo), como no Cartola.
-- Vazio = ainda não montou: o app mostra um escudo padrão com as cores da camisa.
-- Pode rodar de novo sem problema.
alter table perfis add column if not exists escudo jsonb;
