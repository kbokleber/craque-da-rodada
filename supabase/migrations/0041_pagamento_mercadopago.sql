-- Pagamento automático pelo Mercado Pago (API de Orders, PIX com QR code), para PRO e patrocínio:
--   1. o site gera o PIX no Mercado Pago com o valor certo (QR code + copia e cola)
--   2. quando a pessoa paga, o Mercado Pago avisa o site (/api/mercadopago)
--   3. o site confere o pagamento na API do Mercado Pago e libera na hora, sem o admin
-- Sem MERCADOPAGO_ACCESS_TOKEN no servidor tudo continua como antes (chave PIX + confirmação manual).
-- Pode rodar de novo sem problema.

alter table pagamentos add column if not exists mp_id text; -- número do pedido no Mercado Pago (ORD...)
alter table pagamentos add column if not exists pix_copia_cola text;
alter table pagamentos add column if not exists pix_qr text; -- imagem do QR code em base64 (PNG)
alter table pagamentos add column if not exists pix_expira timestamptz;
create unique index if not exists pagamentos_mp_id_idx on pagamentos (mp_id) where mp_id is not null;

-- O que acontece quando um pagamento é aprovado (pelo admin ou pelo Mercado Pago).
-- Só funções do banco chamam: não tem grant para o app.
create or replace function liberar_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v pagamentos%rowtype;
begin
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
revoke all on function liberar_pagamento(uuid) from public, anon, authenticated;

-- Admin confirma na mão (PIX direto na chave, sem Mercado Pago).
create or replace function confirmar_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Só o admin confirma pagamentos.'; end if;
  perform liberar_pagamento(p_pagamento);
end;
$$;
grant execute on function confirmar_pagamento(uuid) to authenticated;

-- O servidor confirma depois de conferir na API do Mercado Pago que o PIX foi aprovado.
-- Só a chave de serviço chama (o webhook e a página de pagamento, no servidor).
create or replace function confirmar_pagamento_mercadopago(p_pagamento uuid, p_mp_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pagamentos where id = p_pagamento and mp_id = p_mp_id) then
    raise exception 'Pagamento não encontrado.';
  end if;
  -- o dinheiro caiu: vale mesmo que o pedido tenha sido recusado antes (ex.: aviso atrasado)
  update pagamentos set status = 'aguardando', resolvido_em = null where id = p_pagamento and status = 'recusado';
  perform liberar_pagamento(p_pagamento);
end;
$$;
revoke all on function confirmar_pagamento_mercadopago(uuid, text) from public, anon, authenticated;
grant execute on function confirmar_pagamento_mercadopago(uuid, text) to service_role;
