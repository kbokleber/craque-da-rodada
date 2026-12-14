-- Salvaguardas para o técnico nunca ficar sem pontuar no fluxo automático.
--
-- 1) pontuar_rodada_sistema não marca a rodada como pontuada se algum clube que jogou (partida não adiada,
--    cancelada ou suspensa) ficou sem scouts de atletas ou com o técnico sem linha de scouts. Levanta erro:
--    o robô registra nos logs das automações e tenta de novo na próxima chamada (os scouts podem chegar depois).
-- 2) lancar_tecnicos troca o resultado (V/E/D) em vez de juntar, para não ficar "E" e "V" juntos quando o
--    placar muda.
-- 3) Placar que chega depois (football-data atrasado): um gatilho em partidas atualiza o V/E/D informativo dos
--    técnicos que já têm linha na rodada. Os pontos do técnico não dependem do placar (média dos atletas).
-- 4) reparar_tecnicos(rodada): lança e pontua técnicos que ficaram de fora numa rodada já pontuada (pontos,
--    preço, "entrou" no time, pontos dos times e patrimônio), só para eles.
-- 5) conferir_tecnicos(campeonato): o robô chama a cada execução. Olha a última rodada pontuada, repara o que
--    der e devolve o que achou, para virar alerta nos logs.

create or replace function lancar_tecnicos(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into scouts (rodada, jogador_id, api)
  select p_numero, j.id,
    jsonb_build_object(
      case
        when (case when p.mandante_id = j.clube_id
                   then coalesce(p.gols_mandante, p.real_mandante) - coalesce(p.gols_visitante, p.real_visitante)
                   else coalesce(p.gols_visitante, p.real_visitante) - coalesce(p.gols_mandante, p.real_mandante) end) > 0 then 'V'
        when coalesce(p.gols_mandante, p.real_mandante) = coalesce(p.gols_visitante, p.real_visitante) then 'E'
        else 'D'
      end, 1)
  from jogadores j
  join partidas p on p.campeonato_id = p_campeonato and p.rodada = p_numero and j.clube_id in (p.mandante_id, p.visitante_id)
  where j.posicao = 'TEC' and j.ativo and j.campeonato_id = p_campeonato
    and coalesce(p.gols_mandante, p.real_mandante) is not null
    and coalesce(p.gols_visitante, p.real_visitante) is not null
  on conflict (rodada, jogador_id) do update
    set api = (scouts.api - 'V' - 'E' - 'D') || excluded.api;

  -- sem placar nenhum: o técnico entra mesmo assim se algum atleta do clube jogou
  insert into scouts (rodada, jogador_id)
  select distinct p_numero, t.id
  from jogadores t
  join jogadores j2 on j2.clube_id = t.clube_id and j2.posicao <> 'TEC'
  join scouts s2 on s2.jogador_id = j2.id and s2.rodada = p_numero
  where t.posicao = 'TEC' and t.ativo and t.campeonato_id = p_campeonato
  on conflict (rodada, jogador_id) do nothing;
end;
$$;

-- clubes que jogaram a rodada e estão sem scouts de atletas ou com técnico sem linha (vazio = tudo certo)
create or replace function tecnicos_pendentes(p_numero int, p_campeonato int default 1)
returns text[]
language sql stable security definer set search_path = public as $$
  with clubes_da_rodada as (
    select distinct unnest(array[p.mandante_id, p.visitante_id]) clube_id
    from partidas p
    where p.campeonato_id = p_campeonato and p.rodada = p_numero
      and coalesce(p.status, '') not in ('POSTPONED', 'CANCELLED', 'SUSPENDED')
  )
  select coalesce(array_agg(c.sigla || case when sem_atletas then ' (sem scouts de atletas)' else ' (técnico sem pontuação)' end
                            order by c.sigla), '{}')
  from (
    select cr.clube_id,
      not exists (
        select 1 from scouts s join jogadores j on j.id = s.jogador_id
        where s.rodada = p_numero and j.clube_id = cr.clube_id and j.posicao <> 'TEC'
      ) sem_atletas,
      exists (
        select 1 from jogadores t
        where t.clube_id = cr.clube_id and t.posicao = 'TEC' and t.ativo
          and not exists (select 1 from scouts s where s.jogador_id = t.id and s.rodada = p_numero)
      ) tecnico_sem_linha
    from clubes_da_rodada cr
  ) x
  join clubes c on c.id = x.clube_id
  where x.sem_atletas or x.tecnico_sem_linha;
$$;

create or replace function pontuar_rodada_sistema(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
  v_pendentes text[];
begin
  select status into v_status from rodadas where campeonato_id = p_campeonato and numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;
  -- modo de teste pontuado pela tela de rodadas: revela os placares reais que ainda faltam
  if (select modo_teste from campeonatos where id = p_campeonato) then
    update partidas set gols_mandante = real_mandante, gols_visitante = real_visitante, status = 'FINISHED'
    where campeonato_id = p_campeonato and rodada = p_numero
      and gols_mandante is null and real_mandante is not null and real_visitante is not null;
  end if;
  perform lancar_tecnicos(p_numero, p_campeonato);

  -- salvaguarda: nunca pontua com clube que jogou sem atletas ou sem técnico
  v_pendentes := tecnicos_pendentes(p_numero, p_campeonato);
  if cardinality(v_pendentes) > 0 then
    raise exception 'Rodada % não pontuada: faltam scouts de %. Busque os scouts de novo (ou lance manualmente) e pontue.',
      p_numero, array_to_string(v_pendentes, ', ');
  end if;

  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero and campeonato_id = p_campeonato;
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato and j.posicao = 'TEC';
  perform aplicar_substituicoes(p_numero, p_campeonato);
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 1.5 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = p_numero and e.campeonato_id = p_campeonato;
  update scouts s set variacao = round(greatest(j.preco + (s.pontos - minimo_valorizar(j.preco)) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.campeonato_id = p_campeonato;
  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero and s.campeonato_id = p_campeonato;
  insert into carteiras (usuario_id, campeonato_id, patrimonio)
  select e.usuario_id, p_campeonato, greatest(patrimonio_de(e.usuario_id, p_campeonato) + coalesce((
    select sum(s.variacao)
    from escalacao_jogadores ej
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0), 0)
  from escalacoes e
  where e.rodada = p_numero and e.campeonato_id = p_campeonato
  on conflict (usuario_id, campeonato_id) do update set patrimonio = excluded.patrimonio;
  update rodadas set status = 'pontuada' where campeonato_id = p_campeonato and numero = p_numero;
  perform atualizar_rodadas(p_campeonato);
end;
$$;

-- técnicos que ficaram de fora de uma rodada já pontuada: lança e pontua só eles. Devolve quantos.
create or replace function reparar_tecnicos(p_numero int, p_campeonato int default 1)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ids int[];
begin
  if (select status from rodadas where campeonato_id = p_campeonato and numero = p_numero) is distinct from 'pontuada' then
    return 0;
  end if;
  -- uma reparação por vez no campeonato: execuções sobrepostas do robô esperam e reconferem o que já foi gravado,
  -- sem creditar a valorização do técnico duas vezes
  perform pg_advisory_xact_lock(hashtext('reparar_tecnicos'), p_campeonato);
  -- só técnico de clube que teve atleta em campo na rodada
  select coalesce(array_agg(t.id), '{}') into v_ids
  from jogadores t
  where t.posicao = 'TEC' and t.ativo and t.campeonato_id = p_campeonato
    and not exists (select 1 from scouts s where s.jogador_id = t.id and s.rodada = p_numero)
    and exists (
      select 1 from scouts s2 join jogadores j2 on j2.id = s2.jogador_id
      where s2.rodada = p_numero and j2.clube_id = t.clube_id and j2.posicao <> 'TEC'
    );
  if cardinality(v_ids) = 0 then return 0; end if;

  perform lancar_tecnicos(p_numero, p_campeonato);

  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2 join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.jogador_id = any(v_ids);

  update scouts s set variacao = round(greatest(j.preco + (s.pontos - minimo_valorizar(j.preco)) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and s.jogador_id = any(v_ids);

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero and s.jogador_id = any(v_ids);

  update escalacao_jogadores ej set entrou = true
  from escalacoes e
  where e.id = ej.escalacao_id and e.rodada = p_numero and e.campeonato_id = p_campeonato
    and not ej.reserva and ej.jogador_id = any(v_ids);

  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 1.5 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = p_numero and e.campeonato_id = p_campeonato
    and exists (select 1 from escalacao_jogadores ej where ej.escalacao_id = e.id and ej.jogador_id = any(v_ids));

  -- patrimônio: soma só a valorização dos técnicos reparados
  update carteiras ca set patrimonio = greatest(ca.patrimonio + v.total, 0)
  from (
    select e.usuario_id, sum(s.variacao) total
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id and ej.entrou and ej.jogador_id = any(v_ids)
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.rodada = p_numero and e.campeonato_id = p_campeonato
    group by e.usuario_id
  ) v
  where ca.usuario_id = v.usuario_id and ca.campeonato_id = p_campeonato;

  return cardinality(v_ids);
end;
$$;

-- conferência do robô: última rodada pontuada do campeonato. Repara técnicos que dá e devolve o que achou.
-- (só a última: técnico novo de um clube não pode ganhar pontos de rodadas antigas)
create or replace function conferir_tecnicos(p_campeonato int default 1)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rodada int;
  v_reparados int;
  v_pendentes text[];
begin
  select max(numero) into v_rodada from rodadas where campeonato_id = p_campeonato and status = 'pontuada';
  if v_rodada is null then return null; end if;
  v_reparados := reparar_tecnicos(v_rodada, p_campeonato);
  v_pendentes := tecnicos_pendentes(v_rodada, p_campeonato);
  if v_reparados = 0 and cardinality(v_pendentes) = 0 then return null; end if;
  return jsonb_build_object('rodada', v_rodada, 'reparados', v_reparados, 'pendentes', to_jsonb(v_pendentes));
end;
$$;

-- placar que chega depois: atualiza o V/E/D (informativo) dos técnicos que já têm linha na rodada
create or replace function resultado_do_tecnico()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.gols_mandante is null or new.gols_visitante is null then return new; end if;
  if new.gols_mandante is not distinct from old.gols_mandante and new.gols_visitante is not distinct from old.gols_visitante then
    return new;
  end if;
  update scouts s set api = (s.api - 'V' - 'E' - 'D') || jsonb_build_object(
    case
      when (case when new.mandante_id = j.clube_id then new.gols_mandante - new.gols_visitante
                 else new.gols_visitante - new.gols_mandante end) > 0 then 'V'
      when new.gols_mandante = new.gols_visitante then 'E'
      else 'D'
    end, 1)
  from jogadores j
  where j.id = s.jogador_id and j.posicao = 'TEC' and j.clube_id in (new.mandante_id, new.visitante_id)
    and s.rodada = new.rodada and s.campeonato_id = new.campeonato_id;
  return new;
end;
$$;

drop trigger if exists resultado_do_tecnico on partidas;
create trigger resultado_do_tecnico
  after update of gols_mandante, gols_visitante on partidas
  for each row execute function resultado_do_tecnico();

revoke execute on function reparar_tecnicos(int, int) from public, anon, authenticated;
revoke execute on function conferir_tecnicos(int) from public, anon, authenticated;
revoke execute on function tecnicos_pendentes(int, int) from public, anon, authenticated;

notify pgrst, 'reload schema';
