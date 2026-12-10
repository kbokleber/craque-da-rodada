-- Técnico passa a pontuar pela média dos atletas do clube que jogaram na rodada.
-- Vitória/empate/derrota deixam de valer pontos (o resultado já pesa nos scouts dos jogadores).

update regras_pontuacao set pontos = 0 where sigla in ('V', 'E', 'D');
update regras_pontuacao set descricao = 'Vitória do time (técnico, só informativo)' where sigla = 'V';
update regras_pontuacao set descricao = 'Empate do time (técnico, só informativo)' where sigla = 'E';
update regras_pontuacao set descricao = 'Derrota do time (técnico, só informativo)' where sigla = 'D';

update configuracao set regras_texto = replace(
  regras_texto,
  '- Técnico pontua pelo resultado do time: vitória, empate ou derrota.',
  '- Técnico pontua pela média dos pontos dos atletas do clube dele que entraram em campo na rodada.'
) where id = 1;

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
  -- (V, E e D continuam aparecendo como informação, mas não somam)
  update scouts s set pontos = coalesce((
    select round(avg(s2.pontos), 2)
    from scouts s2
    join jogadores j2 on j2.id = s2.jogador_id
    where s2.rodada = p_numero and j2.clube_id = j.clube_id and j2.posicao <> 'TEC'
  ), 0)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero and j.posicao = 'TEC';

  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 2 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id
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
    join escalacao_jogadores ej on ej.escalacao_id = e.id
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0)
  where exists (select 1 from escalacoes e where e.usuario_id = p.id and e.rodada = p_numero);

  update rodadas set status = 'pontuada' where numero = p_numero;
  perform atualizar_rodadas();
end;
$$;


notify pgrst, 'reload schema';
