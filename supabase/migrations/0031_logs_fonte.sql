-- Logs das automações: de onde veio a informação de cada execução (ESPN, API-Football, football-data.org,
-- Fantasy Premier League, Gemini...). Com fonte principal e reserva, grava a que foi usada de fato.
alter table logs_automacao add column if not exists fonte text;

-- mesma função, agora com a fonte; trocar de fonte (ex.: ESPN caiu e a reserva entrou) abre uma linha nova
drop function if exists registrar_log_automacao(int, text, text, text, text, jsonb, int);
create or replace function registrar_log_automacao(
  p_campeonato int,
  p_tarefa text,
  p_resultado text,
  p_resumo text,
  p_erro text default null,
  p_detalhes jsonb default null,
  p_duracao_ms int default null,
  p_fonte text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ultimo logs_automacao%rowtype;
begin
  select * into v_ultimo
  from logs_automacao
  where campeonato_id is not distinct from p_campeonato and tarefa = p_tarefa
  order by ultima_em desc
  limit 1;

  if found and v_ultimo.resultado = p_resultado and v_ultimo.resumo = coalesce(p_resumo, '')
     and v_ultimo.erro is not distinct from p_erro and v_ultimo.fonte is not distinct from p_fonte then
    update logs_automacao
    set ultima_em = now(), repeticoes = repeticoes + 1, detalhes = p_detalhes, duracao_ms = p_duracao_ms
    where id = v_ultimo.id;
  else
    insert into logs_automacao (campeonato_id, tarefa, resultado, resumo, erro, detalhes, duracao_ms, fonte)
    values (p_campeonato, p_tarefa, p_resultado, coalesce(p_resumo, ''), p_erro, p_detalhes, p_duracao_ms, p_fonte);
  end if;
end;
$$;
revoke execute on function registrar_log_automacao(int, text, text, text, text, jsonb, int, text) from public, anon, authenticated;
grant execute on function registrar_log_automacao(int, text, text, text, text, jsonb, int, text) to service_role;

-- mercado: quem abre e fecha é o próprio sistema, pelo horário do 1º jogo (calendário do football-data.org)
create or replace function log_mercado_rodada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'aberta' and new.status = 'fechada' then
      perform registrar_log_automacao(new.campeonato_id, 'mercado', 'sucesso',
        format('Mercado fechou (rodada %s)', new.numero), null, jsonb_build_object('rodada', new.numero), null,
        'Sistema (horário dos jogos do football-data.org)');
    elsif old.status = 'planejada' and new.status = 'aberta' then
      perform registrar_log_automacao(new.campeonato_id, 'mercado', 'sucesso',
        format('Mercado abriu (rodada %s)', new.numero), null, jsonb_build_object('rodada', new.numero), null,
        'Sistema (horário dos jogos do football-data.org)');
    end if;
  end if;
  return new;
end;
$$;

-- o que já foi gravado antes desta coluna: a fonte sai do resumo quando ele diz, senão da tarefa
update logs_automacao set fonte = case
  when tarefa = 'calendario' and resultado <> 'pulada' then 'football-data.org'
  when tarefa = 'mercado' then 'Sistema (horário dos jogos do football-data.org)'
  when resumo ~ '\((ESPN|API-Football)\)$' then substring(resumo from '\((ESPN|API-Football)\)$')
  else null end
where fonte is null;

notify pgrst, 'reload schema';
