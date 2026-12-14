-- Primeiro acesso sem convite: quem ainda não tem perfil cria a liga em /ligas/nova,
-- mas a política "cadastrados leem campeonatos" (eh_cadastrado) exigia perfil e o seletor vinha vazio.
-- Qualquer pessoa logada vê os campeonatos ativos (só nome e id, nada sensível).
-- Pode rodar de novo sem problema.

drop policy if exists "logados leem campeonatos ativos" on campeonatos;
create policy "logados leem campeonatos ativos" on campeonatos for select to authenticated using (ativo);

notify pgrst, 'reload schema';
