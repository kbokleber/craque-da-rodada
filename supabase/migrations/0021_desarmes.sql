-- Desarme volta a contar: vem da API-Football (a ESPN não informa), com o valor do Cartola.
insert into regras_pontuacao (sigla, descricao, pontos) values ('DS', 'Desarme', 1.5)
on conflict (sigla) do update set pontos = excluded.pontos, descricao = excluded.descricao;

update configuracao set regras_texto = replace(
  regras_texto,
  'Bola na trave e desarme, por exemplo, não contam.',
  'Desarmes vêm de uma segunda fonte (API-Football). Bola na trave não conta: chute na trave entra como finalização para fora.'
)
where id = 1;

notify pgrst, 'reload schema';
