-- Sem PRO: 1 liga no total (não mais 1 por campeonato).
--   * Conta as ligas em que a pessoa está e as que ela criou (mesmo que tenha saído delas).
--   * Quem já entrou em uma por convite não cria outra; quem criou uma não entra em outra.
--   * PRO em dia (perfis.pro_ate no futuro): quantas ligas quiser.
--   * Quem já está acima do limite continua nas ligas que tem; só não entra nem cria outras.
-- O gatilho limitar_ligas_por_usuario (0032) continua valendo para todos os caminhos:
-- link e código, convite direto e criar liga. O parâmetro p_campeonato fica só por compatibilidade.
-- Pode rodar de novo sem problema.

create or replace function limite_ligas_usuario(p_usuario uuid, p_campeonato int default null) returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select pro_ate is not null and pro_ate > now() from perfis where id = p_usuario), false)
     and (
       select count(*) from (
         select m.liga_id from liga_membros m where m.usuario_id = p_usuario
         union
         select l.id from ligas l where l.dono_id = p_usuario
       ) x
     ) >= limite_ligas_sem_pro();
$$;
revoke execute on function limite_ligas_usuario(uuid, int) from public, anon, authenticated;
grant execute on function limite_ligas_usuario(uuid, int) to service_role;

create or replace function limite_ligas_atingido(p_campeonato int default null) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and limite_ligas_usuario(auth.uid(), p_campeonato);
$$;
grant execute on function limite_ligas_atingido(int) to authenticated;

create or replace function limitar_ligas_por_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dono uuid;
  v_outras int;
begin
  -- já está nesta liga: o insert vai cair no "on conflict do nothing"
  if exists (select 1 from liga_membros where liga_id = new.liga_id and usuario_id = new.usuario_id) then
    return new;
  end if;
  -- PRO em dia não tem limite
  if coalesce((select pro_ate is not null and pro_ate > now() from perfis where id = new.usuario_id), false) then
    return new;
  end if;
  select dono_id into v_dono from ligas where id = new.liga_id;

  -- outras ligas da pessoa (em que está ou que criou), sem contar esta
  select count(*) into v_outras from (
    select m.liga_id from liga_membros m where m.usuario_id = new.usuario_id and m.liga_id <> new.liga_id
    union
    select l.id from ligas l where l.dono_id = new.usuario_id and l.id <> new.liga_id
  ) x;

  if v_outras >= limite_ligas_sem_pro() then
    raise exception '%', case
      when v_dono = new.usuario_id then
        'Sem o PRO você participa de 1 liga, e já está em uma. Vire PRO para criar e participar de quantas ligas quiser.'
      when exists (select 1 from ligas where dono_id = new.usuario_id and id <> new.liga_id) then
        'Sem o PRO você participa de 1 liga, e já criou a sua. Vire PRO para entrar em outras ligas.'
      else
        'Sem o PRO você participa de 1 liga, e já está em uma. Vire PRO para participar de quantas ligas quiser.'
    end using hint = 'limite_ligas';
  end if;
  return new;
end;
$$;

drop trigger if exists limitar_ligas_por_usuario on liga_membros;
create trigger limitar_ligas_por_usuario before insert on liga_membros
for each row execute function limitar_ligas_por_usuario();

notify pgrst, 'reload schema';
