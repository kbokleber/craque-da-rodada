-- Técnico ficava sem pontuar ("não jogou") quando a rodada era pontuada sem o placar das partidas gravado
-- (ex.: modo de teste, pontuando pela tela de rodadas em vez de "Simular próxima rodada"): lancar_tecnicos
-- só criava a linha do técnico com gols_mandante/gols_visitante preenchidos. Foi o que aconteceu na rodada 31.
--
-- 1) No modo de teste, pontuar revela os placares reais (real_mandante/real_visitante) que ainda faltarem.
-- 2) lancar_tecnicos usa o placar real como reserva e cria a linha do técnico de todo clube que teve atleta
--    em campo, mesmo sem placar (ele pontua pela média dos atletas; V/E/D é só informativo).
-- 3) Corrige a rodada 31 do Brasileirão: lança os técnicos, pontua, refaz os pontos dos times, o preço
--    dos técnicos e o patrimônio de quem escalou técnico.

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
    set api = scouts.api || excluded.api;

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

create or replace function pontuar_rodada_sistema(p_numero int, p_campeonato int default 1)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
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

-- ---------------------------------------------------------------- correção da rodada 31 (Brasileirão)
do $$
declare
  c int := 1;
  r int := 31;
begin
  if (select status from rodadas where campeonato_id = c and numero = r) is distinct from 'pontuada' then return; end if;
  if exists (select 1 from scouts s join jogadores j on j.id = s.jogador_id
             where s.rodada = r and s.campeonato_id = c and j.posicao = 'TEC') then return; end if;

  if (select modo_teste from campeonatos where id = c) then
    update partidas set gols_mandante = real_mandante, gols_visitante = real_visitante, status = 'FINISHED'
    where campeonato_id = c and rodada = r
      and gols_mandante is null and real_mandante is not null and real_visitante is not null;
  end if;

  perform lancar_tecnicos(r, c);

  -- pontos e valorização só dos técnicos (os atletas já foram pontuados)
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2 join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = r and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = r and s.campeonato_id = c and j.posicao = 'TEC';

  update scouts s set variacao = round(greatest(j.preco + (s.pontos - minimo_valorizar(j.preco)) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = r and s.campeonato_id = c and j.posicao = 'TEC';

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = r and s.campeonato_id = c and j.posicao = 'TEC';

  -- técnico escalado agora entrou em campo
  update escalacao_jogadores ej set entrou = true
  from escalacoes e, jogadores j
  where e.id = ej.escalacao_id and e.rodada = r and e.campeonato_id = c
    and j.id = ej.jogador_id and j.posicao = 'TEC' and not ej.reserva
    and exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = r);

  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 1.5 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = r
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = r and e.campeonato_id = c;

  -- patrimônio: soma só a valorização do técnico (a dos atletas já entrou)
  update carteiras ca set patrimonio = greatest(ca.patrimonio + v.total, 0)
  from (
    select e.usuario_id, sum(s.variacao) total
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id and ej.entrou
    join jogadores j on j.id = ej.jogador_id and j.posicao = 'TEC'
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = r
    where e.rodada = r and e.campeonato_id = c
    group by e.usuario_id
  ) v
  where ca.usuario_id = v.usuario_id and ca.campeonato_id = c;
end;
$$;

notify pgrst, 'reload schema';
