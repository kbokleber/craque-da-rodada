-- Convite dentro do app: o admin convida quem já tem conta para outra liga,
-- e a pessoa aceita ou recusa num aviso na tela inicial.

create table if not exists liga_convites (
  liga_id int not null references ligas(id) on delete cascade,
  usuario_id uuid not null references perfis(id) on delete cascade,
  convidado_por uuid references perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  primary key (liga_id, usuario_id)
);

alter table liga_convites enable row level security;

drop policy if exists "ver meus convites" on liga_convites;
create policy "ver meus convites" on liga_convites for select using (usuario_id = auth.uid() or eh_admin());
drop policy if exists "admin convites" on liga_convites;
create policy "admin convites" on liga_convites for all using (eh_admin()) with check (eh_admin());

grant select, insert, update, delete on liga_convites to authenticated;
grant all on liga_convites to service_role;

-- Convites pendentes da pessoa logada, com o nome da liga e do campeonato
-- (ela ainda não é da liga, então não enxerga a tabela ligas).
create or replace function meus_convites_liga()
returns table (liga_id int, liga text, campeonato text, taxa_inscricao numeric)
language sql stable security definer set search_path = public as $$
  select l.id, l.nome, c.nome, l.taxa_inscricao
  from liga_convites lc
  join ligas l on l.id = lc.liga_id
  left join campeonatos c on c.id = l.campeonato_id
  where lc.usuario_id = auth.uid()
  order by lc.criado_em;
$$;
grant execute on function meus_convites_liga() to authenticated;

-- Aceita (entra na liga) ou recusa o convite. Devolve o campeonato da liga, se cobra inscrição
-- e o código do convite (para mostrar o Pix), ou null se não havia convite.
create or replace function responder_convite_liga(p_liga int, p_aceitar boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_liga ligas;
begin
  if auth.uid() is null then return null; end if;
  delete from liga_convites where liga_id = p_liga and usuario_id = auth.uid();
  if not found then return null; end if;
  if not p_aceitar then return jsonb_build_object('aceito', false); end if;

  select * into v_liga from ligas where id = p_liga;
  if v_liga.id is null then return null; end if;
  insert into liga_membros (liga_id, usuario_id, inscricao_paga)
  values (v_liga.id, auth.uid(), false)
  on conflict do nothing;

  return jsonb_build_object(
    'aceito', true,
    'campeonato', v_liga.campeonato_id,
    'cobra', coalesce(v_liga.taxa_inscricao, 0) > 0,
    'codigo', v_liga.codigo_convite
  );
end;
$$;
grant execute on function responder_convite_liga(int, boolean) to authenticated;
