-- PRO por vários meses num PIX só: a pessoa escolhe 1, 3, 6 ou 12 meses, ou o campeonato inteiro
-- (os meses até a última rodada, com o desconto do admin), e paga o total de uma vez.
-- O pedido guarda os meses, e a liberação soma esse tanto ao PRO (pedidos antigos valem 1 mês).
-- liberar_pagamento é a mesma da 0042 (patrocínio por campeonato), só o PRO passa a usar os meses.
-- Pode rodar de novo sem problema.

alter table pagamentos add column if not exists meses int not null default 1 check (meses between 1 and 12);
-- desconto (%) do PRO pelo campeonato inteiro, em Admin › Pagamentos
alter table configuracao add column if not exists pro_desconto_campeonato int not null default 0
  check (pro_desconto_campeonato between 0 and 90);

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
           pro_ate = (case when pro_ate is not null and pro_ate > now() then pro_ate else now() end) + make_interval(months => coalesce(v.meses, 1))
     where id = v.usuario_id;
  elsif v.campeonato_id is not null then
    update patrocinadores
       set ativo = true, campeonato_id = v.campeonato_id, temporada = v.temporada, valido_ate = null
     where id = v.patrocinador_id;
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

notify pgrst, 'reload schema';
