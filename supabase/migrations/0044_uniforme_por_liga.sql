-- Camisa e escudo por liga, como o patrocínio: cada inscrição numa liga tem o seu uniforme.
-- Vazio = usa a camisa e o escudo do perfil (o padrão de "Meu time", que vale para as ligas novas).
-- Pode rodar de novo sem problema.

alter table liga_membros add column if not exists camisa jsonb;
alter table liga_membros add column if not exists escudo jsonb;

-- A pessoa salva o uniforme da sua inscrição na liga.
create or replace function salvar_uniforme_liga(p_liga int, p_camisa jsonb, p_escudo jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_camisa) is distinct from 'object' then raise exception 'Camisa inválida.'; end if;
  if p_escudo is not null and jsonb_typeof(p_escudo) <> 'object' then raise exception 'Escudo inválido.'; end if;
  update liga_membros set camisa = p_camisa, escudo = p_escudo
   where liga_id = p_liga and usuario_id = auth.uid();
  if not found then raise exception 'Você não está nessa liga.'; end if;
end;
$$;
grant execute on function salvar_uniforme_liga(int, jsonb, jsonb) to authenticated;

-- Classificação mostra a camisa e o escudo de cada um naquela liga.
drop view if exists ranking_liga;
create view ranking_liga with (security_invoker = true) as
select
  m.liga_id,
  p.id as usuario_id,
  p.nome,
  p.nome_time,
  coalesce(m.camisa, p.camisa) as camisa,
  patrimonio_de(p.id, l.campeonato_id) as patrimonio,
  coalesce(sum(e.pontos), 0) as pontos,
  count(e.pontos) as rodadas_jogadas,
  m.entrou_em,
  coalesce(m.escudo, p.escudo) as escudo
from liga_membros m
join ligas l on l.id = m.liga_id
join perfis p on p.id = m.usuario_id
left join (
  escalacoes e
  join rodadas r on r.campeonato_id = e.campeonato_id and r.numero = e.rodada
) on e.usuario_id = p.id and e.campeonato_id = l.campeonato_id and e.pontos is not null
     and conta_na_liga(m.entrou_em, r.fechada_em)
where m.inscricao_paga or l.taxa_inscricao = 0
group by m.liga_id, p.id, l.campeonato_id, m.entrou_em, m.camisa, m.escudo;
grant select on ranking_liga to authenticated;

notify pgrst, 'reload schema';
