-- Permite começar os testes mesmo com o calendário real já sincronizado.
-- As rodadas/jogos do calendário são apagados (voltam na próxima sincronização depois de "Apagar dados de teste").
-- Só bloqueia se já houver jogo de verdade: alguma escalação ou rodada pontuada.
create or replace function teste_iniciar()
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  if (select modo_teste from configuracao where id = 1) then
    raise exception 'O modo de teste já está ligado. Apague os dados de teste para começar de novo.';
  end if;
  if exists (select 1 from escalacoes) or exists (select 1 from rodadas where status = 'pontuada') then
    raise exception 'O campeonato de verdade já começou (há escalações ou rodadas pontuadas). Não dá para testar por cima.';
  end if;

  delete from partidas where true;
  delete from rodadas where true;
  insert into teste_precos (jogador_id, preco) select id, preco from jogadores on conflict do nothing;
  update configuracao set modo_teste = true where id = 1;
end;
$$;

notify pgrst, 'reload schema';
