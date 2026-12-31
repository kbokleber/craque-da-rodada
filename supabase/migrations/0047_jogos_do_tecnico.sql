-- Técnico aparecia com "0 jogos" no mercado: a contagem vem do elenco da ESPN, que não traz técnico.
-- A importação de elencos passa a gravar no técnico os jogos encerrados do time na temporada. Aqui só preenche
-- os que já existem, sem esperar a próxima importação.

-- campeonatos em dia: o calendário tem a temporada inteira
update jogadores j set jogos = x.n
from (
  select t.id, count(*)::int n
  from jogadores t
  join campeonatos c on c.id = t.campeonato_id and not c.modo_teste
  join partidas p on p.campeonato_id = t.campeonato_id and p.status = 'FINISHED'
    and t.clube_id in (p.mandante_id, p.visitante_id)
  where t.posicao = 'TEC'
  group by t.id
) x
where j.id = x.id and j.jogos = 0;

-- Brasileirão 2026 está em modo de teste e só tem no calendário as rodadas da reprise. A temporada real
-- acabou com 38 jogos por time (conferido na ESPN).
update jogadores j set jogos = 38
from campeonatos c
where c.id = j.campeonato_id and c.espn_liga = 'bra.1' and c.modo_teste and coalesce(c.temporada_teste, c.temporada) = 2026
  and j.posicao = 'TEC' and j.ativo and j.jogos = 0;
