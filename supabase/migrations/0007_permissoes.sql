-- Projetos novos do Supabase não dão permissão automática nas tabelas criadas por SQL.
-- As regras de acesso de verdade são as políticas (RLS); aqui só liberamos o acesso às tabelas.
grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Funções que o usuário logado chama diretamente
grant execute on function eh_membro(), eh_admin(), eh_cadastrado() to authenticated;
grant execute on function convite_valido(text) to anon, authenticated;
grant execute on function entrar_com_convite(text), gerar_novo_convite(), salvar_escalacao(text, int[], int),
  abrir_rodada(int, timestamptz), fechar_rodada(int), pontuar_rodada(int), atualizar_rodadas() to authenticated;

-- Tabelas criadas daqui para frente já nascem com as mesmas permissões
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
