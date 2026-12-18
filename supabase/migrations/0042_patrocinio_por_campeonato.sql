-- Patrocínio vale o campeonato inteiro (todas as rodadas da temporada), não mais um número de dias.
-- A empresa escolhe o campeonato; o patrocínio fica na temporada atual dele ou, se ela já acabou
-- (todas as rodadas pontuadas), na próxima. A logo aparece nas ligas daquele campeonato até a temporada virar.
-- Patrocinadores sem campeonato (como a KBO ou os cadastrados pelo admin) continuam valendo em todos.
-- Pode rodar de novo sem problema.

alter table patrocinadores add column if not exists campeonato_id int references campeonatos (id) on delete set null;
alter table patrocinadores add column if not exists temporada int;
alter table pagamentos add column if not exists campeonato_id int references campeonatos (id) on delete set null;
alter table pagamentos add column if not exists temporada int;

-- Temporada que um patrocínio comprado agora cobre: a atual, ou a próxima se a atual já terminou.
-- Terminou = tem rodadas e nenhuma ainda por jogar: nenhuma aberta ou fechada, e nenhuma planejada sem prazo
-- ou com prazo no futuro. (Rodadas antigas de um campeonato que entrou no meio ficam planejadas com prazo
-- vencido para sempre; elas não seguram a temporada.)
create or replace function temporada_do_patrocinio(p_campeonato int) returns int
language sql stable security definer set search_path = public as $$
  select c.temporada + case
           when exists (select 1 from rodadas r where r.campeonato_id = c.id)
            and not exists (
              select 1 from rodadas r
              where r.campeonato_id = c.id
                and (r.status in ('aberta', 'fechada')
                     or (r.status = 'planejada' and (r.fecha_em is null or r.fecha_em > now()))))
           then 1 else 0 end
  from campeonatos c where c.id = p_campeonato;
$$;

-- Campeonatos que dá para patrocinar, com a temporada que o patrocínio cobre (a página é pública).
create or replace function campeonatos_patrocinaveis()
returns table (id int, nome text, temporada int, virada_ano boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.nome, temporada_do_patrocinio(c.id), c.virada_ano
  from campeonatos c where c.ativo order by c.id;
$$;
grant execute on function temporada_do_patrocinio(int) to authenticated, service_role;
grant execute on function campeonatos_patrocinaveis() to anon, authenticated, service_role;

-- Lista da liga: patrocinador de campeonato só aparece nas ligas daquele campeonato e até a temporada virar.
create or replace function patrocinadores_da_liga(p_liga int)
returns setof patrocinadores
language sql stable security definer set search_path = public as $$
  select p.* from patrocinadores p
  left join ligas l on l.id = p_liga
  left join campeonatos c on c.id = l.campeonato_id
  where p.padrao
     or (p.ativo
         and (p.valido_ate is null or p.valido_ate > now())
         and (p.liga_id is null or p.liga_id = p_liga)
         and (p.campeonato_id is null or (p.campeonato_id = l.campeonato_id and p.temporada >= c.temporada)))
  order by p.padrao desc, p.nome;
$$;
grant execute on function patrocinadores_da_liga(int) to authenticated;

-- Libera o que foi pago: PRO por 1 mês; patrocínio pela temporada do campeonato (ou pelos dias, nos pedidos antigos).
-- Usada pela confirmação do admin e pela confirmação automática (Mercado Pago), quando existir.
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

-- Admin confirma na mão (PIX direto na chave).
create or replace function confirmar_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Só o admin confirma pagamentos.'; end if;
  perform liberar_pagamento(p_pagamento);
end;
$$;
grant execute on function confirmar_pagamento(uuid) to authenticated;

notify pgrst, 'reload schema';
