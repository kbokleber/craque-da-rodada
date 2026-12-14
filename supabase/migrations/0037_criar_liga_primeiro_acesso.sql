-- Primeiro acesso sem convite: a pessoa pode criar a própria liga.
-- Antes, criar_liga exigia o perfil, e o perfil só nascia ao entrar por convite (entrar_com_convite).
-- Agora criar_liga cria o perfil quando ainda não existe (mesmo jeito do convite, sem virar admin).
-- O limite de ligas sem PRO continua no gatilho limitar_ligas_por_usuario (0033).
-- Pode rodar de novo sem problema.

create or replace function criar_liga(
  p_nome text, p_campeonato int, p_taxa numeric, p_chave_pix text, p_instrucoes text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_id int;
  v_email text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para criar uma liga.'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome para a liga.'; end if;
  if coalesce(p_taxa, 0) < 0 then raise exception 'Confira a taxa.'; end if;
  if not exists (select 1 from campeonatos where id = p_campeonato and ativo) then
    raise exception 'Escolha um campeonato.';
  end if;
  if (select count(*) from ligas where dono_id = auth.uid()) >= 10 then
    raise exception 'Você já tem 10 ligas. Exclua uma para criar outra.';
  end if;

  -- primeiro acesso: cria o perfil (o nome do time vem depois, na tela de cadastro)
  if not exists (select 1 from perfis where id = auth.uid()) then
    select lower(email) into v_email from auth.users where id = auth.uid();
    insert into perfis (id, email, nome, is_admin, inscricao_paga, patrimonio)
    values (
      auth.uid(), v_email, split_part(v_email, '@', 1), false, false,
      (select patrimonio_inicial from configuracao where id = 1)
    )
    on conflict (id) do nothing;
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

notify pgrst, 'reload schema';
