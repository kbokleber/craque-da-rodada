-- Jogos disputados na temporada (vem do elenco da ESPN): o mercado mostra os regulares primeiro.
alter table jogadores add column if not exists jogos int not null default 0;

-- Atualiza os jogos de vários jogadores numa chamada só (usado pela importação de elencos).
create or replace function public.definir_jogos(p_jogos jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  update jogadores j set jogos = x.jogos
  from jsonb_to_recordset(p_jogos) as x(id int, jogos int)
  where j.id = x.id and j.jogos is distinct from x.jogos;
$$;

revoke execute on function public.definir_jogos(jsonb) from public, anon, authenticated;
grant execute on function public.definir_jogos(jsonb) to service_role;
