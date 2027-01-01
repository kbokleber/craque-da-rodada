-- Dados inventados: 2 clubes, a rodada 1 aberta e 4 pessoas. Os ids dos jogadores são fixos para os testes.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@teste.local', '{"tem_senha": true}'),
  ('00000000-0000-0000-0000-00000000000b', 'ana@teste.local', '{"tem_senha": true}'),
  ('00000000-0000-0000-0000-00000000000c', 'beto@teste.local', '{"tem_senha": true}'),
  ('00000000-0000-0000-0000-00000000000d', 'caio@teste.local', '{"tem_senha": true}');
insert into perfis (id, email, nome, nome_time, is_admin)
select id, email, initcap(split_part(email, '@', 1)), 'Time ' || initcap(split_part(email, '@', 1)), email like 'admin@%'
from auth.users;

insert into clubes (id, nome, sigla, campeonato_id) values (1, 'Azul FC', 'AZU', 1), (2, 'Verde FC', 'VER', 1);
-- clube 1: ids 101-115; clube 2: ids 201-215. Todos custam 8, e os últimos (reservas) custam 5
insert into jogadores (id, nome, clube_id, posicao, preco)
select c * 100 + n, p || ' ' || n || ' ' || case c when 1 then 'Azul' else 'Verde' end, c, p::posicao, case when n > 12 then 5 else 8 end
from generate_series(1, 2) c,
  unnest(array['GOL','LAT','LAT','ZAG','ZAG','MEI','MEI','MEI','ATA','ATA','ATA','TEC','GOL','MEI','ATA']) with ordinality t(p, n);

insert into rodadas (campeonato_id, numero, status, fecha_em) values
  (1, 1, 'aberta', now() + interval '2 days'), (1, 2, 'planejada', now() + interval '9 days');
insert into partidas (id, campeonato_id, rodada, mandante_id, visitante_id, data_hora, status) values
  (1, 1, 1, 1, 2, now() + interval '2 days 1 hour', 'TIMED'), (2, 1, 2, 2, 1, now() + interval '9 days 1 hour', 'TIMED');

-- Ana é dona da liga e Beto participa; Caio está de fora
delete from ligas; -- a liga que as migrações criam
insert into ligas (id, nome, campeonato_id, dono_id, codigo_convite) values
  (1, 'Liga da Ana', 1, '00000000-0000-0000-0000-00000000000b', 'convite-ana');
-- uniforme já escolhido: sem isso o site manda os dois para a tela do uniforme
insert into patrocinadores (id, nome, logo_url) values (900, 'Patrocinador de teste', '/icon.svg');
insert into liga_membros (liga_id, usuario_id, patrocinador_id) values
  (1, '00000000-0000-0000-0000-00000000000b', 900), (1, '00000000-0000-0000-0000-00000000000c', 900);
select setval('ligas_id_seq', 100), setval('clubes_id_seq', 100), setval('jogadores_id_seq', 1000);
