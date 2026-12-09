-- Tabela de pontuação padrão do Craque da Rodada. O admin pode mudar depois.
insert into regras_pontuacao (sigla, descricao, pontos) values
  ('G',   'Gol', 8),
  ('A',   'Assistência', 5),
  ('FT',  'Finalização na trave', 3),
  ('FD',  'Finalização defendida', 1.2),
  ('FF',  'Finalização para fora', 0.8),
  ('FS',  'Falta sofrida', 0.5),
  ('DS',  'Desarme', 1.2),
  ('SG',  'Jogo sem sofrer gol (GOL, ZAG, LAT)', 5),
  ('DE',  'Defesa difícil (goleiro)', 1.3),
  ('DP',  'Pênalti defendido', 7),
  ('GS',  'Gol sofrido (goleiro)', -1),
  ('FC',  'Falta cometida', -0.3),
  ('I',   'Impedimento', -0.1),
  ('PP',  'Pênalti perdido', -4),
  ('GC',  'Gol contra', -3),
  ('CA',  'Cartão amarelo', -1),
  ('CV',  'Cartão vermelho', -3),
  ('V',   'Vitória do time (técnico)', 5),
  ('E',   'Empate do time (técnico)', 1),
  ('D',   'Derrota do time (técnico)', -2)
on conflict (sigla) do nothing;

update configuracao set regras_texto = $$Como funciona
- Cada rodada do Brasileirão o mercado abre e você escala 11 jogadores e 1 técnico, dentro do seu patrimônio.
- Escolha um capitão: ele pontua em dobro.
- Quando o mercado fecha, ninguém mexe mais no time até a rodada acabar.
- Depois dos jogos, os scouts são lançados e todo mundo recebe os pontos.
- Jogador que pontua bem valoriza; quem vai mal desvaloriza. Seu patrimônio sobe ou desce junto.
- Ganha quem somar mais pontos no campeonato.$$
where id = 1;
