-- Pagamentos por PIX com confirmação manual do admin (PRO e patrocínio), sem integração por enquanto:
--   1. a pessoa paga o PIX na chave do site e toca em "Já paguei"
--   2. o admin vê o aviso "fulano pagou", confere no banco e confirma
--   3. confirmado: o PRO é liberado por 1 mês, ou a logo do patrocinador entra na lista pelo prazo
-- Pode rodar de novo sem problema.

alter table configuracao add column if not exists pro_valor numeric(10, 2) not null default 0 check (pro_valor >= 0);
alter table configuracao add column if not exists patrocinio_valor numeric(10, 2) not null default 0
  check (patrocinio_valor >= 0);
alter table configuracao add column if not exists patrocinio_dias int not null default 365
  check (patrocinio_dias between 1 and 3650);

create table if not exists pagamentos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('pro', 'patrocinio')),
  -- PRO: quem pediu. Patrocínio: a empresa (criada inativa até o pagamento ser confirmado)
  usuario_id uuid references perfis (id) on delete cascade,
  patrocinador_id int references patrocinadores (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  telefone text not null default '',
  valor numeric(10, 2) not null,
  dias int,
  -- aguardando: ainda não disse que pagou; informado: disse que pagou (aviso para o admin)
  status text not null default 'aguardando' check (status in ('aguardando', 'informado', 'confirmado', 'recusado')),
  criado_em timestamptz not null default now(),
  informado_em timestamptz,
  resolvido_em timestamptz
);
create index if not exists pagamentos_status_idx on pagamentos (status);
create index if not exists pagamentos_usuario_idx on pagamentos (usuario_id);

alter table pagamentos enable row level security;
drop policy if exists "admin pagamentos" on pagamentos;
create policy "admin pagamentos" on pagamentos for all using (eh_admin()) with check (eh_admin());
drop policy if exists "vejo meus pagamentos" on pagamentos;
create policy "vejo meus pagamentos" on pagamentos for select using (usuario_id = (select auth.uid()));
grant select, insert, update, delete on pagamentos to authenticated;
grant all on pagamentos to service_role;

-- "Já paguei o PRO": cria (ou reaproveita) o pedido da pessoa e avisa o admin.
create or replace function informar_pagamento_pro() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_valor numeric;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  select pro_valor into v_valor from configuracao where id = 1;
  if coalesce(v_valor, 0) <= 0 then raise exception 'O PRO ainda não está à venda.'; end if;
  if exists (select 1 from pagamentos where usuario_id = auth.uid() and tipo = 'pro' and status = 'informado') then
    return;
  end if;
  insert into pagamentos (tipo, usuario_id, nome, email, valor, status, informado_em)
  select 'pro', p.id, coalesce(nullif(p.nome, ''), p.nome_time), coalesce(p.email, ''), v_valor, 'informado', now()
  from perfis p where p.id = auth.uid();
end;
$$;
grant execute on function informar_pagamento_pro() to authenticated;

-- Admin confirma: libera o PRO por 1 mês (somando ao que falta) ou a logo pelo prazo do pedido.
create or replace function confirmar_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v pagamentos%rowtype;
begin
  if not eh_admin() then raise exception 'Só o admin confirma pagamentos.'; end if;
  update pagamentos set status = 'confirmado', resolvido_em = now()
   where id = p_pagamento and status in ('aguardando', 'informado')
  returning * into v;
  if not found then return; end if;

  if v.tipo = 'pro' then
    update perfis
       set pro = true,
           pro_ate = (case when pro_ate is not null and pro_ate > now() then pro_ate else now() end) + interval '1 month'
     where id = v.usuario_id;
  else
    update patrocinadores
       set ativo = true,
           valido_ate = (case when valido_ate is not null and valido_ate > now() then valido_ate else now() end)
                        + make_interval(days => coalesce(v.dias, 365))
     where id = v.patrocinador_id;
  end if;
end;
$$;
grant execute on function confirmar_pagamento(uuid) to authenticated;
