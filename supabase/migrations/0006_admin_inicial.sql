-- Permite que o sistema (chave de serviço, sem usuário logado) ajuste admin/pagamento,
-- usado para promover os e-mails de ADMIN_EMAILS.
create or replace function travar_campos_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin() then
    new.patrimonio := old.patrimonio;
    new.is_admin := old.is_admin;
    new.email := old.email;
    new.inscricao_paga := old.inscricao_paga;
    new.inscricao_paga_em := old.inscricao_paga_em;
  end if;
  return new;
end;
$$;
