-- Banco de reservas e reserva de luxo.
--
-- Regras:
-- - Reservas são opcionais: no máximo um por posição (GOL, ZAG, LAT, MEI, ATA). Técnico não tem reserva.
--   Lateral reserva só vale em formação com laterais.
-- - O reserva não entra no preço do time, mas precisa custar no máximo o mesmo que o titular
--   mais caro da posição dele.
-- - Titular que não entrou em campo é substituído pelo reserva da posição (se o reserva jogou).
--   O reserva não herda a braçadeira de capitão.
-- - Reserva de luxo: um dos reservas. Se todos os titulares da posição dele jogaram, ele entra no lugar
--   do titular da posição que pontuou menos (sem contar o capitão), desde que tenha pontuado mais.
-- - Só quem pontuou pelo time (titular que jogou ou reserva que entrou) mexe no patrimônio.
-- Pode rodar de novo sem problema.

alter table escalacao_jogadores add column if not exists reserva boolean not null default false;
alter table escalacao_jogadores add column if not exists luxo boolean not null default false;
-- preenchido na pontuação: true se o jogador contou pontos para o time
alter table escalacao_jogadores add column if not exists entrou boolean;

drop function if exists salvar_escalacao(text, int[], int);

create or replace function salvar_escalacao(
  p_formacao text,
  p_jogadores int[],
  p_capitao int,
  p_reservas int[] default '{}',
  p_luxo int default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_rodada int;
  v_fecha timestamptz;
  v_patrimonio numeric;
  v_custo numeric;
  v_id uuid;
  r record;
begin
  if not eh_membro() then
    raise exception 'Sua inscrição ainda não foi liberada pelo admin.';
  end if;

  select numero, fecha_em into v_rodada, v_fecha
  from rodadas where status = 'aberta' order by numero limit 1;
  if v_rodada is null then
    raise exception 'O mercado está fechado.';
  end if;
  if v_fecha is not null and now() >= v_fecha then
    raise exception 'O prazo para escalar esta rodada já acabou.';
  end if;

  if not exists (select 1 from vagas_formacao(p_formacao)) then
    raise exception 'Formação inválida.';
  end if;

  if array_length(p_jogadores, 1) is distinct from 12
     or (select count(distinct x) from unnest(p_jogadores) x) <> 12 then
    raise exception 'Escale 11 jogadores e 1 técnico, sem repetir.';
  end if;

  for r in
    select v.pos, v.qtd, count(j.id) as escalados
    from vagas_formacao(p_formacao) v
    left join jogadores j on j.posicao = v.pos and j.id = any (p_jogadores) and j.ativo
    group by v.pos, v.qtd
  loop
    if r.escalados <> r.qtd then
      raise exception 'A formação % pede % jogador(es) na posição %.', p_formacao, r.qtd, r.pos;
    end if;
  end loop;

  if not (p_capitao = any (p_jogadores))
     or (select posicao from jogadores where id = p_capitao) = 'TEC' then
    raise exception 'Escolha um capitão entre os jogadores de linha ou o goleiro.';
  end if;

  -- reservas
  p_reservas := coalesce(p_reservas, '{}');
  if (select count(distinct x) from unnest(p_reservas) x) <> coalesce(array_length(p_reservas, 1), 0) then
    raise exception 'Reserva repetido.';
  end if;
  if exists (select 1 from unnest(p_reservas) x where x = any (p_jogadores)) then
    raise exception 'Um titular não pode ser reserva ao mesmo tempo.';
  end if;
  if (select count(*) from jogadores where id = any (p_reservas) and ativo) <> coalesce(array_length(p_reservas, 1), 0) then
    raise exception 'Reserva fora do mercado.';
  end if;
  if exists (
    select 1 from jogadores j where j.id = any (p_reservas)
    group by j.posicao having count(*) > 1 or j.posicao = 'TEC'
  ) then
    raise exception 'Escolha no máximo um reserva por posição (técnico não tem reserva).';
  end if;
  if exists (
    select 1 from jogadores j
    where j.id = any (p_reservas)
      and not exists (select 1 from vagas_formacao(p_formacao) v where v.pos = j.posicao and v.qtd > 0)
  ) then
    raise exception 'A formação % não tem essa posição para o reserva.', p_formacao;
  end if;
  if exists (
    select 1 from jogadores j
    where j.id = any (p_reservas)
      and j.preco > (select max(t.preco) from jogadores t where t.id = any (p_jogadores) and t.posicao = j.posicao)
  ) then
    raise exception 'O reserva precisa custar no máximo o mesmo que o titular mais caro da posição.';
  end if;
  if p_luxo is not null and not (p_luxo = any (p_reservas)) then
    raise exception 'O reserva de luxo precisa estar no banco.';
  end if;

  select coalesce(sum(preco), 0) into v_custo from jogadores where id = any (p_jogadores);
  select patrimonio into v_patrimonio from perfis where id = auth.uid();
  if v_custo > v_patrimonio then
    raise exception 'Time custa % e você tem %.', v_custo, v_patrimonio;
  end if;

  insert into escalacoes (usuario_id, rodada, formacao, capitao_id, custo, atualizado_em)
  values (auth.uid(), v_rodada, p_formacao, p_capitao, v_custo, now())
  on conflict (usuario_id, rodada) do update
    set formacao = excluded.formacao,
        capitao_id = excluded.capitao_id,
        custo = excluded.custo,
        atualizado_em = now()
  returning id into v_id;

  delete from escalacao_jogadores where escalacao_id = v_id;
  insert into escalacao_jogadores (escalacao_id, jogador_id, preco_pago, reserva, luxo)
  select v_id, id, preco, false, false from jogadores where id = any (p_jogadores)
  union all
  select v_id, id, preco, true, id is not distinct from p_luxo from jogadores where id = any (p_reservas);

  return v_id;
end;
$$;

revoke all on function salvar_escalacao(text, int[], int, int[], int) from public, anon;
grant execute on function salvar_escalacao(text, int[], int, int[], int) to authenticated;

-- Decide quem pontua por cada time da rodada (titulares, reservas e reserva de luxo).
create or replace function aplicar_substituicoes(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e record;
  res record;
  v_sai int;
  v_pts_res numeric;
  v_pts_sai numeric;
begin
  -- titulares contam se jogaram; reservas começam fora
  update escalacao_jogadores ej set entrou = (
    not ej.reserva and exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
  )
  from escalacoes es
  where es.id = ej.escalacao_id and es.rodada = p_numero;

  for e in select id, capitao_id from escalacoes where rodada = p_numero loop
    for res in
      select ej.jogador_id, ej.luxo, j.posicao
      from escalacao_jogadores ej join jogadores j on j.id = ej.jogador_id
      where ej.escalacao_id = e.id and ej.reserva
        and exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
    loop
      -- titular da posição que não jogou (o capitão por último)
      select ej.jogador_id into v_sai
      from escalacao_jogadores ej join jogadores j on j.id = ej.jogador_id
      where ej.escalacao_id = e.id and not ej.reserva and j.posicao = res.posicao
        and not exists (select 1 from scouts s where s.jogador_id = ej.jogador_id and s.rodada = p_numero)
      order by (ej.jogador_id = e.capitao_id), ej.jogador_id
      limit 1;

      if v_sai is not null then
        update escalacao_jogadores set entrou = true where escalacao_id = e.id and jogador_id = res.jogador_id;
      elsif res.luxo then
        -- todos jogaram: o de luxo entra no lugar do que pontuou menos, se fez mais pontos
        select ej.jogador_id, s.pontos into v_sai, v_pts_sai
        from escalacao_jogadores ej
        join jogadores j on j.id = ej.jogador_id
        join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
        where ej.escalacao_id = e.id and not ej.reserva and j.posicao = res.posicao
          and ej.jogador_id <> e.capitao_id
        order by s.pontos, ej.jogador_id
        limit 1;

        select pontos into v_pts_res from scouts where jogador_id = res.jogador_id and rodada = p_numero;

        if v_sai is not null and v_pts_res > v_pts_sai then
          update escalacao_jogadores set entrou = false where escalacao_id = e.id and jogador_id = v_sai;
          update escalacao_jogadores set entrou = true where escalacao_id = e.id and jogador_id = res.jogador_id;
        end if;
      end if;
      v_sai := null;
    end loop;
  end loop;
end;
$$;

revoke all on function aplicar_substituicoes(int) from public, anon, authenticated;

create or replace function pontuar_rodada_sistema(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  select status into v_status from rodadas where numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  perform lancar_tecnicos(p_numero);

  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero;

  -- técnico: média dos pontos dos atletas do clube que entraram em campo na rodada
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and j.posicao = 'TEC';

  perform aplicar_substituicoes(p_numero);

  -- capitão em dobro só se ele mesmo pontuou (reserva não herda a braçadeira)
  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 2 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id and ej.entrou
  ), 0)
  where e.rodada = p_numero;

  update scouts s set variacao = round(greatest(j.preco + (s.pontos - 3) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero;

  update perfis p set patrimonio = greatest(p.patrimonio + coalesce((
    select sum(s.variacao)
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id and ej.entrou
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0)
  where exists (select 1 from escalacoes e where e.usuario_id = p.id and e.rodada = p_numero);

  update rodadas set status = 'pontuada' where numero = p_numero;
  perform atualizar_rodadas();
end;
$$;

-- Explica o banco na página de regras (uma vez só)
update configuracao set regras_texto = replace(
  regras_texto,
  '- Escolha um capitão: ele pontua em dobro.',
  '- Escolha um capitão: ele pontua em dobro.
- Banco de reservas (opcional): um reserva por posição (goleiro, zagueiro, lateral, meia e atacante). Reserva não gasta cartoletas, mas custa no máximo o mesmo que o titular mais caro da posição. Se um titular não entrar em campo, o reserva da posição entra no lugar dele (sem a braçadeira de capitão).
- Reserva de luxo: escolha um dos reservas. Se todos os titulares da posição dele jogarem, ele entra no lugar do que pontuou menos (menos o capitão), caso tenha feito mais pontos.'
) where id = 1 and regras_texto not like '%Reserva de luxo%';

notify pgrst, 'reload schema';
