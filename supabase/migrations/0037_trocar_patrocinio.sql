-- A pessoa pode trocar o patrocínio da camisa quando quiser, separado em cada liga.
-- (Antes só dava para escolher uma vez, ao entrar.) Pode rodar de novo sem problema.
create or replace function escolher_patrocinio(p_liga int, p_patrocinador int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from liga_membros where liga_id = p_liga and usuario_id = auth.uid()) then
    raise exception 'Você não está nessa liga.';
  end if;
  if not exists (select 1 from patrocinadores_da_liga(p_liga) where id = p_patrocinador) then
    raise exception 'Escolha um dos patrocinadores da lista.';
  end if;
  update liga_membros set patrocinador_id = p_patrocinador
  where liga_id = p_liga and usuario_id = auth.uid();
end;
$$;
grant execute on function escolher_patrocinio(int, int) to authenticated;
