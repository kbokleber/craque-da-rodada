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

drop policy if exists "dona edita liga" on ligas;
create policy "dona edita liga" on ligas for update using (dono_id = (select auth.uid()))
  with check (dono_id = (select auth.uid()));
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
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só a dona da liga troca o convite.'; end if;
  update ligas set codigo_convite = v where id = p_liga;
  return v;
end;
$$;

-- ------------------------------------------------------------------ participantes

drop policy if exists "dona gerencia membros" on liga_membros;
create policy "dona gerencia membros" on liga_membros for update using (pode_gerenciar_liga(liga_id))
  with check (pode_gerenciar_liga(liga_id));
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
    and not exists (select 1 from liga_membros x where x.liga_id = p_liga and x.usuario_id = p.id)
  union
  -- convites já mandados por e-mail (gente que não divide liga) aparecem para poder cancelar
  select p.id, p.nome, p.nome_time, true
  from liga_convites c join perfis p on p.id = c.usuario_id
  where pode_gerenciar_liga(p_liga) and c.liga_id = p_liga;
$$;
grant execute on function conhecidos_para_convidar(int) to authenticated;

-- Convida uma pessoa conhecida (por id) ou pelo e-mail exato.
-- Por e-mail, a resposta é a mesma exista ou não a conta, para não revelar quem está cadastrado.
create or replace function convidar_para_liga(p_liga int, p_usuario uuid default null, p_email text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_alvo uuid;
begin
  if not pode_gerenciar_liga(p_liga) then raise exception 'Só a dona da liga convida.'; end if;

  if p_usuario is not null then
    -- só quem divide alguma liga com quem convida (o admin geral convida qualquer um)
    if not exists (select 1 from perfis where id = auth.uid() and is_admin) and not exists (
      select 1 from liga_membros eu join liga_membros outro on outro.liga_id = eu.liga_id
      where eu.usuario_id = auth.uid() and outro.usuario_id = p_usuario
    ) then
      raise exception 'Convide essa pessoa pelo e-mail.';
    end if;
    v_alvo := p_usuario;
  elsif coalesce(trim(p_email), '') <> '' then
    select id into v_alvo from perfis where lower(email) = lower(trim(p_email));
    if v_alvo is null then return 'enviado'; end if;
  else
    raise exception 'Escolha quem convidar.';
  end if;

  if exists (select 1 from liga_membros where liga_id = p_liga and usuario_id = v_alvo) then
    return case when p_usuario is null then 'enviado' else 'ja_na_liga' end;
  end if;
  insert into liga_convites (liga_id, usuario_id, convidado_por) values (p_liga, v_alvo, auth.uid())
  on conflict do nothing;
  return 'enviado';
end;
$$;
grant execute on function convidar_para_liga(int, uuid, text) to authenticated;
