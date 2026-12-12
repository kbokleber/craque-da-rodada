-- Qualquer pessoa cria a própria liga e é dona dela. A dona cuida do convite, de quem entra e do
-- pagamento, sem depender do admin geral. Ligas continuam fechadas: só entra quem tem convite.

alter table ligas add column if not exists dono_id uuid references perfis(id) on delete set null;
create index if not exists ligas_dono_id_idx on ligas (dono_id);

-- ligas que já existiam ficam com o admin
update ligas set dono_id = (select id from perfis where is_admin order by criado_em nulls last limit 1)
where dono_id is null;

-- Pode gerenciar a liga: a dona ou o admin geral.
create or replace function pode_gerenciar_liga(p_liga int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and is_admin)
      or exists (select 1 from ligas where id = p_liga and dono_id = auth.uid());
$$;
grant execute on function pode_gerenciar_liga(int) to authenticated;

-- ------------------------------------------------------------------ ligas

-- A dona edita só nome, taxa e Pix, pela função salvar_liga (sem acesso direto ao update da tabela,
-- que deixaria trocar campeonato ou dono).
drop policy if exists "dona edita liga" on ligas;
create or replace function salvar_liga(
  p_liga int, p_nome text, p_taxa numeric, p_chave_pix text, p_instrucoes text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só o dono da liga edita.'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome para a liga.'; end if;
  if coalesce(p_taxa, 0) < 0 then raise exception 'Confira a taxa.'; end if;
  update ligas set nome = left(trim(p_nome), 60), taxa_inscricao = coalesce(p_taxa, 0),
    chave_pix = coalesce(trim(p_chave_pix), ''), instrucoes_pagamento = coalesce(trim(p_instrucoes), '')
  where id = p_liga;
end;
$$;
grant execute on function salvar_liga(int, text, numeric, text, text) to authenticated;
drop policy if exists "dona exclui liga" on ligas;
create policy "dona exclui liga" on ligas for delete using (dono_id = (select auth.uid()));

-- Cria a liga já com a pessoa como dona e participante (sem inscrição a pagar para ela mesma).
create or replace function criar_liga(
  p_nome text, p_campeonato int, p_taxa numeric, p_chave_pix text, p_instrucoes text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_id int;
begin
  if auth.uid() is null or not exists (select 1 from perfis where id = auth.uid()) then
    raise exception 'Entre na sua conta para criar uma liga.';
  end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome para a liga.'; end if;
  if coalesce(p_taxa, 0) < 0 then raise exception 'Confira a taxa.'; end if;
  if not exists (select 1 from campeonatos where id = p_campeonato and ativo) then
    raise exception 'Escolha um campeonato.';
  end if;
  if (select count(*) from ligas where dono_id = auth.uid()) >= 10 then
    raise exception 'Você já tem 10 ligas. Exclua uma para criar outra.';
  end if;

  -- o código do convite vem do default da coluna
  insert into ligas (nome, campeonato_id, taxa_inscricao, chave_pix, instrucoes_pagamento, dono_id)
  values (
    left(trim(p_nome), 60), p_campeonato, coalesce(p_taxa, 0), coalesce(trim(p_chave_pix), ''),
    coalesce(trim(p_instrucoes), ''), auth.uid()
  )
  returning id into v_id;

  insert into liga_membros (liga_id, usuario_id, inscricao_paga, inscricao_paga_em)
  values (v_id, auth.uid(), true, now());
  return v_id;
end;
$$;
grant execute on function criar_liga(text, int, numeric, text, text) to authenticated;

-- gen_random_bytes fica no schema extensions (o search_path = public não acha: "Gerar link novo" falhava)
create or replace function gerar_novo_convite(p_liga int) returns text
language plpgsql security definer set search_path = public as $$
declare
  v text := replace(replace(encode(extensions.gen_random_bytes(9), 'base64'), '/', '_'), '+', '-');
begin
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só o dono da liga troca o convite.'; end if;
  update ligas set codigo_convite = v where id = p_liga;
  return v;
end;
$$;

-- ------------------------------------------------------------------ participantes

-- Pagamento só pela função (um update direto deixaria trocar o usuario_id da linha).
drop policy if exists "dona gerencia membros" on liga_membros;
create or replace function marcar_pagamento_liga(p_liga int, p_usuario uuid, p_pago boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só o dono da liga confirma pagamento.'; end if;
  update liga_membros set inscricao_paga = p_pago, inscricao_paga_em = case when p_pago then now() end
  where liga_id = p_liga and usuario_id = p_usuario;
end;
$$;
grant execute on function marcar_pagamento_liga(int, uuid, boolean) to authenticated;
drop policy if exists "dona remove membros" on liga_membros;
create policy "dona remove membros" on liga_membros for delete
  using (pode_gerenciar_liga(liga_id) and usuario_id <> (select auth.uid()));
-- a dona vê também quem está com a inscrição pendente
drop policy if exists "dona ve membros" on liga_membros;
create policy "dona ve membros" on liga_membros for select using (pode_gerenciar_liga(liga_id));

-- ------------------------------------------------------------------ perfis
-- Antes qualquer participante liberado via o perfil (e o e-mail) de todo mundo do app.
-- Agora: o próprio, quem divide liga comigo, quem está na liga que eu gerencio, ou o admin.
drop policy if exists "membros leem perfis" on perfis;
drop policy if exists "ver perfis das minhas ligas" on perfis;
create policy "ver perfis das minhas ligas" on perfis for select using (
  exists (
    select 1 from liga_membros m
    where m.usuario_id = perfis.id
      and (m.liga_id in (select minhas_ligas()) or pode_gerenciar_liga(m.liga_id))
  )
);

-- ------------------------------------------------------------------ convites diretos
-- A dona convida só quem já divide alguma liga com ela, ou pelo e-mail exato da pessoa.
-- Ninguém vê lista de usuários desconhecidos.

drop policy if exists "dona ve convites" on liga_convites;
create policy "dona ve convites" on liga_convites for select using (pode_gerenciar_liga(liga_id));
drop policy if exists "dona cancela convites" on liga_convites;
create policy "dona cancela convites" on liga_convites for delete using (pode_gerenciar_liga(liga_id));

-- Convites por e-mail ficam guardados pelo e-mail digitado, exista a conta ou não.
-- A dona vê só o e-mail que ela mesma digitou; a pessoa vê o convite quando entrar com esse e-mail
-- (inclusive se criar a conta depois).
create table if not exists liga_convites_email (
  liga_id int not null references ligas(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%@%'),
  convidado_por uuid references perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  primary key (liga_id, email)
);
alter table liga_convites_email enable row level security;
drop policy if exists "dona ve convites por email" on liga_convites_email;
create policy "dona ve convites por email" on liga_convites_email for select using (pode_gerenciar_liga(liga_id));
drop policy if exists "dona cancela convites por email" on liga_convites_email;
create policy "dona cancela convites por email" on liga_convites_email for delete using (pode_gerenciar_liga(liga_id));
grant select, delete on liga_convites_email to authenticated;
grant all on liga_convites_email to service_role;

-- Conhecidos que dá para convidar: dividem alguma liga comigo e não estão nesta.
create or replace function conhecidos_para_convidar(p_liga int)
returns table (id uuid, nome text, nome_time text, convidado boolean)
language sql stable security definer set search_path = public as $$
  select distinct p.id, p.nome, p.nome_time,
    exists (select 1 from liga_convites c where c.liga_id = p_liga and c.usuario_id = p.id)
  from liga_membros eu
  join liga_membros outro on outro.liga_id = eu.liga_id and outro.usuario_id <> eu.usuario_id
  join perfis p on p.id = outro.usuario_id
  where pode_gerenciar_liga(p_liga)
    and eu.usuario_id = auth.uid()
    and not exists (select 1 from liga_membros x where x.liga_id = p_liga and x.usuario_id = p.id);
$$;
grant execute on function conhecidos_para_convidar(int) to authenticated;

-- Convida uma pessoa conhecida (por id) ou pelo e-mail exato (sempre a mesma resposta).
create or replace function convidar_para_liga(p_liga int, p_usuario uuid default null, p_email text default null)
returns text
language plpgsql security definer set search_path = public as $$
begin
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só o dono da liga convida.'; end if;

  if p_usuario is not null then
    -- só quem divide alguma liga com quem convida (o admin geral convida qualquer um)
    if not exists (select 1 from perfis where id = auth.uid() and is_admin) and not exists (
      select 1 from liga_membros eu join liga_membros outro on outro.liga_id = eu.liga_id
      where eu.usuario_id = auth.uid() and outro.usuario_id = p_usuario
    ) then
      raise exception 'Convide essa pessoa pelo e-mail.';
    end if;
    if exists (select 1 from liga_membros where liga_id = p_liga and usuario_id = p_usuario) then
      return 'ja_na_liga';
    end if;
    insert into liga_convites (liga_id, usuario_id, convidado_por) values (p_liga, p_usuario, auth.uid())
    on conflict do nothing;
    return 'enviado';
  end if;

  if coalesce(trim(p_email), '') not like '%_@_%' then raise exception 'Digite o e-mail da pessoa.'; end if;
  insert into liga_convites_email (liga_id, email, convidado_por)
  values (p_liga, lower(trim(p_email)), auth.uid())
  on conflict do nothing;
  return 'enviado';
end;
$$;
grant execute on function convidar_para_liga(int, uuid, text) to authenticated;

-- Convites da pessoa logada: diretos e pelo e-mail dela.
create or replace function meus_convites_liga()
returns table (liga_id int, liga text, campeonato text, taxa_inscricao numeric)
language sql stable security definer set search_path = public as $$
  with meus as (
    select lc.liga_id, lc.criado_em from liga_convites lc where lc.usuario_id = auth.uid()
    union all
    select le.liga_id, le.criado_em from liga_convites_email le
    where le.email = (select lower(email) from auth.users where id = auth.uid())
  )
  select l.id, l.nome, c.nome, l.taxa_inscricao
  from (select liga_id, min(criado_em) criado_em from meus group by liga_id) m
  join ligas l on l.id = m.liga_id
  left join campeonatos c on c.id = l.campeonato_id
  where not exists (select 1 from liga_membros x where x.liga_id = l.id and x.usuario_id = auth.uid())
  order by m.criado_em;
$$;

create or replace function responder_convite_liga(p_liga int, p_aceitar boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_liga ligas;
  v_direto int;
  v_email int;
begin
  if auth.uid() is null then return null; end if;
  delete from liga_convites where liga_id = p_liga and usuario_id = auth.uid();
  get diagnostics v_direto = row_count;
  delete from liga_convites_email where liga_id = p_liga
    and email = (select lower(email) from auth.users where id = auth.uid());
  get diagnostics v_email = row_count;
  if v_direto + v_email = 0 then return null; end if;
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
