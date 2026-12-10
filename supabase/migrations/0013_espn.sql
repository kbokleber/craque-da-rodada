-- ESPN como fonte principal de elencos e scouts (grátis). A API-Football fica de reserva.
alter table clubes add column if not exists espn_id int unique;
alter table jogadores add column if not exists espn_id int unique;

-- Desarme não vem da ESPN: sai da tabela (a pontuação só usa o que a fonte informa).
delete from regras_pontuacao where sigla = 'DS';

update configuracao set regras_texto = $$Como funciona
- Cada rodada do Brasileirão o mercado abre e você escala 11 jogadores e 1 técnico, dentro do seu patrimônio.
- Escolha um capitão: ele pontua em dobro.
- O mercado fecha sozinho antes do primeiro jogo da rodada. Depois disso ninguém mexe no time.
- A pontuação é automática: os números de cada jogador vêm das estatísticas públicas da partida, depois dos jogos.
  Só contam os scouts dessa fonte (veja a tabela abaixo). Bola na trave e desarme, por exemplo, não contam.
- Técnico pontua pelo resultado do time: vitória, empate ou derrota.
- Jogador que pontua bem valoriza; quem vai mal desvaloriza. Seu patrimônio sobe ou desce junto.
- Ganha quem somar mais pontos no campeonato.$$
where id = 1;

notify pgrst, 'reload schema';
