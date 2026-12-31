-- Técnico aparecia com "0 jogos" no mercado: a contagem vem do elenco da ESPN, que não traz técnico.
-- Agora guardamos desde quando ele comanda o time e contamos só os jogos dele; a média também é só desses jogos.
-- Sem a data confirmada, o mercado não mostra contagem nem média.

alter table jogadores add column if not exists tecnico_desde date;
alter table jogadores add column if not exists tecnico_ignorar text;
comment on column jogadores.tecnico_desde is
  'Técnico: dia do primeiro jogo dele no campeonato (ou início da temporada, se já estava no clube). Nulo = não confirmado.';
comment on column jogadores.tecnico_ignorar is
  'Técnico: nome errado ou antigo que a fonte ainda devolve; a sincronização não troca o nome atual por ele.';

-- jogos, rodadas pontuadas e média de cada técnico, só a partir de tecnico_desde
create or replace function numeros_tecnicos(p_campeonato int)
returns table (jogador_id int, jogos int, rodadas int, media numeric)
language sql stable security invoker set search_path = public as $$
  select t.id::int, t.jogos::int, count(s.pontos)::int, round(avg(s.pontos), 2)
  from jogadores t
  left join (
    scouts s
    join rodadas r on r.campeonato_id = s.campeonato_id and r.numero = s.rodada and r.status = 'pontuada'
  ) on s.jogador_id = t.id and s.campeonato_id = p_campeonato
    and exists (
      select 1 from partidas p
      where p.campeonato_id = p_campeonato and p.rodada = s.rodada
        and t.clube_id in (p.mandante_id, p.visitante_id)
        and (p.data_hora at time zone 'America/Sao_Paulo')::date >= t.tecnico_desde
    )
  where t.campeonato_id = p_campeonato and t.posicao = 'TEC' and t.ativo and t.tecnico_desde is not null
  group by t.id, t.jogos;
$$;
revoke execute on function numeros_tecnicos(int) from public, anon;
grant execute on function numeros_tecnicos(int) to authenticated, service_role;

-- Técnicos atuais, conferidos em 31/12/2026 (Wikipedia e notícias). `atual` é o nome que está no banco: se já
-- mudou, a linha é ignorada. No Brasileirão (reprise de 2026) vale quem terminou a temporada, e os jogos vêm da
-- ESPN, porque o calendário do banco só tem as rodadas da reprise.
with dados (camp, sigla, atual, nome, desde, jogos) as (values
  (1, 'BAH', 'Ceni Rogerio', 'Rogério Ceni', date '2026-01-01', 38),
  (1, 'BOT', 'Tite', 'Tite', '2026-09-19', 11),
  (1, 'CAM', 'E. Domínguez', 'E. Domínguez', '2026-03-01', 34),
  (1, 'CAP', 'Técnico do Paranaense', 'Odair Hellmann', '2026-01-01', 38),
  (1, 'CFC', 'Nascimento Reginaldo', 'Guilherme Bossle', '2026-10-31', 6),
  (1, 'CHA', 'Lacerda Rafael', 'Vinicius Bergantin', '2026-11-18', 4),
  (1, 'COR', 'C. Seedorf', 'C. Seedorf', '2026-10-19', 8),
  (1, 'CRU', 'Artur Jorge', 'Artur Jorge', '2026-04-01', 30),
  (1, 'FLA', 'Leonardo Jardim', 'Leonardo Jardim', '2026-03-11', 35),
  (1, 'FLU', 'Marcao', 'Marcão', '2026-08-15', 16),
  (1, 'GRE', 'Renato Gaúcho', 'Renato Gaúcho', '2026-09-20', 11),
  (1, 'INT', 'Eduardo Baptista', 'Eduardo Baptista', '2026-10-07', 10),
  (1, 'MIR', 'Rafael Guanaes', 'Rafael Guanaes', '2026-01-01', 38),
  (1, 'PAL', 'Abel Ferreira', 'Abel Ferreira', '2026-01-01', 38),
  (1, 'RBB', 'Vágner Mancini', 'Vágner Mancini', '2026-01-01', 38),
  (1, 'REM', 'Carpini Thiago', 'Thiago Carpini', '2026-09-19', 11),
  (1, 'SAN', 'Cuca', 'Cuca', '2026-03-22', 31),
  (1, 'SAO', 'Machado Roger', 'Dorival Júnior', '2026-05-23', 22),
  (1, 'VAS', 'Pedro Emanuel', 'Pedro Emanuel', '2026-07-16', 20),
  (1, 'VIT', 'Rafael Lacerda', 'Rafael Lacerda', '2026-11-19', 4),
  (2, 'ARS', 'Mikel Arteta', 'Mikel Arteta', '2026-08-01', 18),
  (2, 'AVL', 'Unai Emery', 'Unai Emery', '2026-08-01', 18),
  (2, 'BHA', 'F. Hürzeler', 'F. Hürzeler', '2026-08-01', 18),
  (2, 'BOU', 'Marco Rose', 'Marco Rose', '2026-08-01', 18),
  (2, 'BRE', 'Keith Andrews', 'Keith Andrews', '2026-08-01', 18),
  (2, 'CHE', 'Xabi Alonso', 'Xabi Alonso', '2026-08-01', 18),
  (2, 'COV', 'F. Lampard', 'F. Lampard', '2026-08-01', 18),
  (2, 'CRY', 'T. Frank', 'T. Frank', '2026-11-21', 8),
  (2, 'EVE', 'David Moyes', 'David Moyes', '2026-08-01', 18),
  (2, 'FUL', 'Alvaro Arbeloa', 'Alvaro Arbeloa', '2026-08-01', 18),
  (2, 'HUL', 'S. Jakirović', 'S. Jakirović', '2026-08-01', 18),
  (2, 'IPS', 'Gary O''Neil', 'Sone Aluko', '2026-12-21', 2),
  (2, 'LEE', 'Scott Gardner', 'Daniel Farke', '2026-08-01', 18),
  (2, 'LIV', 'Andoni Iraola', 'Andoni Iraola', '2026-08-01', 18),
  (2, 'MAN', 'Mauricio Pochettino', 'Mauricio Pochettino', '2026-11-22', 8),
  (2, 'MNC', 'E. Maresca', 'E. Maresca', '2026-08-01', 18),
  (2, 'NEW', 'M. Jaissle', 'M. Jaissle', '2026-08-01', 18),
  (2, 'NFO', 'O. Glasner', 'O. Glasner', '2026-08-01', 18),
  (2, 'SUN', 'R. Le Bris', 'R. Le Bris', '2026-08-01', 18),
  (2, 'TOT', 'Bruno Saltor', 'Roberto De Zerbi', '2026-08-01', 18)
)
update jogadores j set
  nome = d.nome,
  tecnico_desde = d.desde,
  jogos = d.jogos,
  -- só quando a pessoa é outra: a fonte ainda devolve o antigo, e a foto é dele
  tecnico_ignorar = case when d.sigla in ('CAP','CFC','CHA','SAO') and d.camp = 1 or d.sigla in ('IPS','LEE','TOT') and d.camp = 2
                         then d.atual else j.tecnico_ignorar end,
  foto_url = case when d.sigla in ('CAP','CFC','CHA','SAO') and d.camp = 1 or d.sigla in ('IPS','LEE','TOT') and d.camp = 2
                  then null else j.foto_url end
from dados d
join clubes c on c.campeonato_id = d.camp and c.sigla = d.sigla
join campeonatos k on k.id = d.camp and coalesce(k.temporada_teste, k.temporada) = 2026
where j.clube_id = c.id and j.posicao = 'TEC' and j.ativo and j.nome = d.atual;

notify pgrst, 'reload schema';
