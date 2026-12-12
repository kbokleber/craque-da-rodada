-- Limite de ligas para quem não é PRO.
--   * Sem PRO: até limite_ligas_sem_pro() ligas em cada campeonato (contando as que a pessoa criou).
--   * PRO em dia (perfis.pro_ate no futuro): quantas ligas quiser.
--   * Quem já está acima do limite continua nas ligas que tem; só não entra em outras.
-- A regra fica num gatilho em liga_membros, então vale para todos os caminhos de entrada:
-- link e código (entrar_com_convite), convite direto (responder_convite_liga) e criar liga (criar_liga).
-- Pode rodar de novo sem problema.

create or replace function limite_ligas_sem_pro() returns int
language sql immutable as $$ select 1 $$;
grant execute on function limite_ligas_sem_pro() to authenticated, service_role;

-- A pessoa já chegou no limite de ligas neste campeonato? (PRO nunca chega)
create or replace function limite_ligas_usuario(p_usuario uuid, p_campeonato int) returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select pro_ate is not null and pro_ate > now() from perfis where id = p_usuario), false)
     and (
       select count(*) from liga_membros m join ligas l on l.id = m.liga_id
       where m.usuario_id = p_usuario and l.campeonato_id is not distinct from p_campeonato
     ) >= limite_ligas_sem_pro();
$$;
revoke execute on function limite_ligas_usuario(uuid, int) from public, anon, authenticated;
grant execute on function limite_ligas_usuario(uuid, int) to service_role;

-- Para a tela: a pessoa logada já chegou no limite neste campeonato?
create or replace function limite_ligas_atingido(p_campeonato int) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and limite_ligas_usuario(auth.uid(), p_campeonato);
$$;
grant execute on function limite_ligas_atingido(int) to authenticated;

create or replace function limitar_ligas_por_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_campeonato int;
  v_nome text;
begin
  -- já está nesta liga: o insert vai cair no "on conflict do nothing"
  if exists (select 1 from liga_membros where liga_id = new.liga_id and usuario_id = new.usuario_id) then
    return new;
  end if;
  select l.campeonato_id, c.nome into v_campeonato, v_nome
  from ligas l left join campeonatos c on c.id = l.campeonato_id where l.id = new.liga_id;

  if limite_ligas_usuario(new.usuario_id, v_campeonato) then
    raise exception '%', format(
      'Sem o PRO você joga em %s liga%s%s. Vire PRO para participar de quantas ligas quiser.',
      limite_ligas_sem_pro(),
      case when limite_ligas_sem_pro() = 1 then '' else 's' end,
      case when v_nome is not null then ' no ' || v_nome else ' por campeonato' end
    ) using hint = 'limite_ligas';
  end if;
  return new;
end;
$$;

drop trigger if exists limitar_ligas_por_usuario on liga_membros;
create trigger limitar_ligas_por_usuario before insert on liga_membros
for each row execute function limitar_ligas_por_usuario();

notify pgrst, 'reload schema';
