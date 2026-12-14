-- Classificação da liga conta só as rodadas a partir da entrada na liga.
-- Cada pessoa tem um time por rodada no campeonato, que pontua em todas as ligas dela.
-- Quem entra numa liga com o campeonato em andamento começa do zero nessa liga:
-- uma rodada só conta se a pessoa já estava na liga quando o mercado dela fechou.
--
-- rodadas.fechada_em guarda quando o mercado fechou de fato (gatilho abaixo, vale para
-- fechamento automático e manual). Rodadas fechadas antes desta migração ficam com
-- fechada_em vazio e continuam contando para todos, como antes.
-- Pode rodar de novo sem problema.

alter table rodadas add column if not exists fechada_em timestamptz;

create or replace function marcar_fechamento_rodada() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status in ('fechada', 'pontuada') then
    if tg_op = 'INSERT' or old.status not in ('fechada', 'pontuada') then
      new.fechada_em := now();
    end if;
  else
    -- rodada reaberta: o próximo fechamento vale
    new.fechada_em := null;
  end if;
  return new;
end;
$$;

drop trigger if exists marcar_fechamento_rodada on rodadas;
create trigger marcar_fechamento_rodada before insert or update of status on rodadas
for each row execute function marcar_fechamento_rodada();

-- a rodada conta para quem já estava na liga quando o mercado fechou
create or replace function conta_na_liga(p_entrou_em timestamptz, p_fechada_em timestamptz) returns boolean
language sql immutable as $$
  select p_fechada_em is null or p_entrou_em <= p_fechada_em;
$$;
grant execute on function conta_na_liga(timestamptz, timestamptz) to authenticated, service_role;

drop view if exists ranking_liga;
create view ranking_liga with (security_invoker = true) as
select
  m.liga_id,
  p.id as usuario_id,
  p.nome,
  p.nome_time,
  p.camisa,
  patrimonio_de(p.id, l.campeonato_id) as patrimonio,
  coalesce(sum(e.pontos), 0) as pontos,
  count(e.pontos) as rodadas_jogadas,
  m.entrou_em
from liga_membros m
join ligas l on l.id = m.liga_id
join perfis p on p.id = m.usuario_id
left join (
  escalacoes e
  join rodadas r on r.campeonato_id = e.campeonato_id and r.numero = e.rodada
) on e.usuario_id = p.id and e.campeonato_id = l.campeonato_id and e.pontos is not null
     and conta_na_liga(m.entrou_em, r.fechada_em)
where m.inscricao_paga or l.taxa_inscricao = 0
group by m.liga_id, p.id, l.campeonato_id, m.entrou_em;
grant select on ranking_liga to authenticated;

notify pgrst, 'reload schema';
