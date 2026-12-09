-- Scouts automáticos pela API-Football (api-sports.io), Brasileirão Série A = liga 71.
-- O calendário continua vindo do football-data.org. A API-Football é usada só para scouts e elencos,
-- dentro de um limite diário de requisições (plano gratuito: 100 por dia).

alter table clubes add column af_id int unique;      -- id do time na API-Football
alter table jogadores add column af_id int unique;   -- id do jogador (técnico usa o id negativo)

-- Scouts em duas camadas: o que veio da API e o que o admin lançou/corrigiu à mão (ex.: FT, bola na trave).
-- valores = api + manuais (o manual vence). A sincronização só mexe em `api`.
alter table scouts add column api jsonb not null default '{}'::jsonb;
alter table scouts add column manuais jsonb not null default '{}'::jsonb;
update scouts set manuais = valores;

create or replace function compor_scouts() returns trigger
language plpgsql as $$
begin
  new.valores := new.api || new.manuais;
  return new;
end;
$$;
create trigger compor_scouts before insert or update on scouts
for each row execute function compor_scouts();

alter table configuracao add column af_liga int not null default 71;
alter table configuracao add column af_limite_diario int not null default 90 check (af_limite_diario >= 0);
alter table configuracao add column preco_inicial numeric(6, 2) not null default 5;

-- Contador de requisições por dia (horário de Brasília)
create table uso_api (
  dia date primary key,
  requisicoes int not null default 0
);
alter table uso_api enable row level security;
create policy "admin le uso" on uso_api for select using (eh_admin());

-- Reserva `p_qtd` requisições do dia. Retorna false se passaria do limite.
create or replace function reservar_requisicoes(p_qtd int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_limite int := (select af_limite_diario from configuracao where id = 1);
  v_usadas int;
begin
  insert into uso_api (dia) values (v_dia) on conflict do nothing;
  select requisicoes into v_usadas from uso_api where dia = v_dia for update;
  if v_usadas + p_qtd > v_limite then
    return false;
  end if;
  update uso_api set requisicoes = requisicoes + p_qtd where dia = v_dia;
  return true;
end;
$$;
revoke all on function reservar_requisicoes(int) from public, anon, authenticated;

-- Técnico pelo placar: agora grava na camada `api` (automática); o admin ainda pode corrigir em `manuais`.
create or replace function lancar_tecnicos(p_numero int) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into scouts (rodada, jogador_id, api)
  select p_numero, j.id,
    jsonb_build_object(
      case
        when (case when p.mandante_id = j.clube_id then p.gols_mandante - p.gols_visitante
                   else p.gols_visitante - p.gols_mandante end) > 0 then 'V'
        when p.gols_mandante = p.gols_visitante then 'E'
        else 'D'
      end, 1)
  from jogadores j
  join partidas p on p.rodada = p_numero and j.clube_id in (p.mandante_id, p.visitante_id)
  where j.posicao = 'TEC' and j.ativo
    and p.gols_mandante is not null and p.gols_visitante is not null
  on conflict (rodada, jogador_id) do update
    set api = scouts.api || excluded.api;
end;
$$;
revoke all on function lancar_tecnicos(int) from public, anon, authenticated;
grant execute on function reservar_requisicoes(int) to service_role;
grant execute on function lancar_tecnicos(int) to service_role;
