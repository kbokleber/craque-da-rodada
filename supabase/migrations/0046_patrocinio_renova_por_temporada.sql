-- Patrocínio de campeonato vale uma temporada só: quando o campeonato vira de temporada, quem estava
-- com um patrocinador da temporada que acabou volta para o patrocinador padrão (KBO). A empresa precisa
-- patrocinar de novo a temporada nova para voltar à lista e às camisas.
-- Pode rodar de novo sem problema.

create or replace function encerrar_patrocinios_da_temporada() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_padrao int;
begin
  if new.temporada is not distinct from old.temporada then return new; end if;
  select id into v_padrao from patrocinadores where padrao limit 1;
  update liga_membros m
     set patrocinador_id = v_padrao
    from ligas l, patrocinadores p
   where l.id = m.liga_id
     and l.campeonato_id = new.id
     and p.id = m.patrocinador_id
     and p.campeonato_id = new.id
     and p.temporada < new.temporada;
  return new;
end;
$$;

drop trigger if exists encerrar_patrocinios_da_temporada on campeonatos;
create trigger encerrar_patrocinios_da_temporada after update of temporada on campeonatos
for each row execute function encerrar_patrocinios_da_temporada();
