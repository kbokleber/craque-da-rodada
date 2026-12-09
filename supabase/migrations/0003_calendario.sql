-- Calendário automático do Brasileirão e fechamento automático do mercado

alter table clubes add column externo_id int unique;
alter table clubes add column escudo_url text;

alter table configuracao add column temporada int not null default extract(year from now())::int;
-- quantos minutos antes do primeiro jogo da rodada o mercado fecha
alter table configuracao add column fechar_minutos_antes int not null default 60 check (fechar_minutos_antes >= 0);
alter table configuracao add column abrir_automatico boolean not null default true;
alter table configuracao add column ultima_sincronizacao timestamptz;

create table partidas (
  id int primary key,               -- id do provedor de dados
  rodada int not null,
  mandante_id int references clubes (id),
  visitante_id int references clubes (id),
  data_hora timestamptz,
  status text not null default 'SCHEDULED',
  gols_mandante int,
  gols_visitante int
);
create index on partidas (rodada);

alter table partidas enable row level security;
create policy "membros leem partidas" on partidas for select using (eh_membro());
create policy "admin partidas" on partidas for all using (eh_admin()) with check (eh_admin());

-- Mantém o status das rodadas em dia:
--  * rodada aberta cujo prazo passou → fechada
--  * se nenhuma está aberta e a anterior já foi pontuada (ou é a primeira), abre a próxima planejada
-- Chamada pela sincronização e a cada carregamento das telas principais.
create or replace function atualizar_rodadas() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prox int;
begin
  update rodadas set status = 'fechada'
  where status = 'aberta' and fecha_em is not null and fecha_em <= now();

  if (select abrir_automatico from configuracao where id = 1)
     and not exists (select 1 from rodadas where status in ('aberta', 'fechada')) then
    select numero into v_prox
    from rodadas
    where status = 'planejada' and (fecha_em is null or fecha_em > now())
    order by numero
    limit 1;
    if v_prox is not null then
      update rodadas set status = 'aberta' where numero = v_prox;
    end if;
  end if;
end;
$$;
grant execute on function atualizar_rodadas() to authenticated;

-- Recalcula o prazo de cada rodada a partir do primeiro jogo dela.
-- Rodadas já fechadas ou pontuadas não mudam.
create or replace function recalcular_prazos() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into rodadas (numero, status)
  select distinct rodada, 'planejada'::status_rodada from partidas
  on conflict (numero) do nothing;

  update rodadas r set fecha_em = sub.primeiro - make_interval(mins => c.fechar_minutos_antes)
  from (
    select rodada, min(data_hora) as primeiro
    from partidas
    where status not in ('POSTPONED', 'CANCELLED', 'SUSPENDED') and data_hora is not null
    group by rodada
  ) sub, configuracao c
  where c.id = 1 and r.numero = sub.rodada and r.status in ('planejada', 'aberta');
end;
$$;
revoke all on function recalcular_prazos() from public, anon, authenticated;

-- Abrir rodada manualmente continua possível (prazo nulo = usa o calculado pelos jogos)
create or replace function abrir_rodada(p_numero int, p_fecha_em timestamptz)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  update rodadas set status = 'fechada' where status = 'aberta' and numero <> p_numero;
  insert into rodadas (numero, status, fecha_em) values (p_numero, 'aberta', p_fecha_em)
  on conflict (numero) do update
    set status = 'aberta', fecha_em = coalesce(excluded.fecha_em, rodadas.fecha_em);
end;
$$;

-- Técnico pontua sozinho pelo placar (vitória/empate/derrota) quando o admin não lançou nada para ele.
create or replace function lancar_tecnicos(p_numero int) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into scouts (rodada, jogador_id, valores)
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
  on conflict (rodada, jogador_id) do nothing;
end;
$$;
revoke all on function lancar_tecnicos(int) from public, anon, authenticated;

create or replace function pontuar_rodada(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  select status into v_status from rodadas where numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  perform lancar_tecnicos(p_numero);

  -- 1) pontos de cada jogador
  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero;

  -- 2) pontos de cada time (capitão vale em dobro)
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 2 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id
  ), 0)
  where e.rodada = p_numero;

  -- 3) valorização: quem pontua acima de 3 sobe, abaixo cai (mínimo F$ 1)
  update scouts s set variacao = round(greatest(j.preco + (s.pontos - 3) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero;

  -- 4) patrimônio: cada um ganha/perde a variação dos jogadores que escalou
  update perfis p set patrimonio = greatest(p.patrimonio + coalesce((
    select sum(s.variacao)
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0);

  update rodadas set status = 'pontuada' where numero = p_numero;

  -- abre a próxima rodada, se houver
  perform atualizar_rodadas();
end;
$$;
grant execute on function recalcular_prazos() to service_role;
grant execute on function atualizar_rodadas() to service_role;
