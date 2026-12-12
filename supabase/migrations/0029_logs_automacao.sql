-- Logs das automações: o que a tarefa de 5 minutos (e o banco, ao abrir/fechar o mercado) fez sozinho.
-- Para a tela não virar ruído, uma execução igual à anterior da mesma tarefa (mesmo resultado e mesmo resumo)
-- não cria linha nova: soma 1 em `repeticoes` e atualiza `ultima_em`. Assim "Calendário: 380 jogos" rodando
-- a cada 5 minutos vira uma linha só ("rodou 140 vezes, de 08:00 a 19:40"), e o que mudou aparece separado.
create table if not exists logs_automacao (
  id bigint generated always as identity primary key,
  campeonato_id int references campeonatos (id) on delete cascade,
  tarefa text not null,
  resultado text not null check (resultado in ('sucesso', 'erro', 'pulada')),
  resumo text not null default '',
  erro text,
  detalhes jsonb,
  duracao_ms int,
  -- primeira e última execução do grupo, e quantas vezes rodou igual
  criado_em timestamptz not null default now(),
  ultima_em timestamptz not null default now(),
  repeticoes int not null default 1
);

create index if not exists logs_automacao_ultima_em on logs_automacao (ultima_em desc);
create index if not exists logs_automacao_tarefa on logs_automacao (campeonato_id, tarefa, ultima_em desc);

alter table logs_automacao enable row level security;
drop policy if exists "admin lê logs" on logs_automacao;
create policy "admin lê logs" on logs_automacao for select using (eh_admin());

-- Grava uma execução, juntando com a anterior se for igual. Só o servidor (service role) e o banco chamam.
create or replace function registrar_log_automacao(
  p_campeonato int,
  p_tarefa text,
  p_resultado text,
  p_resumo text,
  p_erro text default null,
  p_detalhes jsonb default null,
  p_duracao_ms int default null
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
     and v_ultimo.erro is not distinct from p_erro then
    update logs_automacao
    set ultima_em = now(), repeticoes = repeticoes + 1, detalhes = p_detalhes, duracao_ms = p_duracao_ms
    where id = v_ultimo.id;
  else
    insert into logs_automacao (campeonato_id, tarefa, resultado, resumo, erro, detalhes, duracao_ms)
    values (p_campeonato, p_tarefa, p_resultado, coalesce(p_resumo, ''), p_erro, p_detalhes, p_duracao_ms);
  end if;
end;
$$;
revoke execute on function registrar_log_automacao(int, text, text, text, text, jsonb, int) from public, anon, authenticated;
grant execute on function registrar_log_automacao(int, text, text, text, text, jsonb, int) to service_role;

-- A tabela não cresce sem limite: guarda 30 dias (erros, 90). A sincronização chama 1 vez por execução.
create or replace function limpar_logs_automacao() returns void
language sql security definer set search_path = public as $$
  delete from logs_automacao
  where (resultado <> 'erro' and ultima_em < now() - interval '30 days')
     or ultima_em < now() - interval '90 days';
$$;
revoke execute on function limpar_logs_automacao() from public, anon, authenticated;
grant execute on function limpar_logs_automacao() to service_role;

-- Mercado abrindo e fechando: acontece no banco (atualizar_rodadas, chamada pela sincronização e pelas telas),
-- então o registro sai de um gatilho na própria rodada.
create or replace function log_mercado_rodada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'aberta' and new.status = 'fechada' then
      perform registrar_log_automacao(new.campeonato_id, 'mercado', 'sucesso',
        format('Mercado fechou (rodada %s)', new.numero), null, jsonb_build_object('rodada', new.numero), null);
    elsif old.status = 'planejada' and new.status = 'aberta' then
      perform registrar_log_automacao(new.campeonato_id, 'mercado', 'sucesso',
        format('Mercado abriu (rodada %s)', new.numero), null, jsonb_build_object('rodada', new.numero), null);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists rodadas_log_mercado on rodadas;
create trigger rodadas_log_mercado after update of status on rodadas
  for each row execute function log_mercado_rodada();

notify pgrst, 'reload schema';
