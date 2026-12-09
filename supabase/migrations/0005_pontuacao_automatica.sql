-- Pontuação 100% automática: só contam os scouts que a API-Football fornece.

-- Bola na trave não vem da API: sai da tabela.
delete from regras_pontuacao where sigla = 'FT';
update regras_pontuacao set descricao = 'Defesa (goleiro)', pontos = 1 where sigla = 'DE';
update regras_pontuacao set descricao = 'Finalização no gol (sem ser gol)' where sigla = 'FD';
update regras_pontuacao set descricao = 'Finalização para fora ou bloqueada' where sigla = 'FF';
update regras_pontuacao set descricao = 'Jogo sem sofrer gol (GOL, ZAG, LAT com 60+ minutos)' where sigla = 'SG';

-- Pontuação separada da checagem de admin, para o agendador (sistema) poder pontuar sozinho.
create or replace function pontuar_rodada_sistema(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status status_rodada;
begin
  select status into v_status from rodadas where numero = p_numero;
  if v_status is null then raise exception 'Rodada não existe.'; end if;
  if v_status = 'pontuada' then raise exception 'Rodada já foi pontuada.'; end if;
  if v_status = 'aberta' then raise exception 'Feche o mercado antes de pontuar.'; end if;

  perform lancar_tecnicos(p_numero);

  update scouts set pontos = calcular_pontos(valores) where rodada = p_numero;

  update escalacoes e set pontos = coalesce((
    select sum(coalesce(s.pontos, 0) * case when ej.jogador_id = e.capitao_id then 2 else 1 end)
    from escalacao_jogadores ej
    left join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where ej.escalacao_id = e.id
  ), 0)
  where e.rodada = p_numero;

  update scouts s set variacao = round(greatest(j.preco + (s.pontos - 3) * 0.25, 1) - j.preco, 2)
  from jogadores j
  where j.id = s.jogador_id and s.rodada = p_numero;

  update jogadores j set preco = j.preco + s.variacao
  from scouts s
  where s.jogador_id = j.id and s.rodada = p_numero;

  update perfis p set patrimonio = greatest(p.patrimonio + coalesce((
    select sum(s.variacao)
    from escalacoes e
    join escalacao_jogadores ej on ej.escalacao_id = e.id
    join scouts s on s.jogador_id = ej.jogador_id and s.rodada = p_numero
    where e.usuario_id = p.id and e.rodada = p_numero
  ), 0), 0);

  update rodadas set status = 'pontuada' where numero = p_numero;
  perform atualizar_rodadas();
end;
$$;
revoke all on function pontuar_rodada_sistema(int) from public, anon, authenticated;
grant execute on function pontuar_rodada_sistema(int) to service_role;

create or replace function pontuar_rodada(p_numero int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente admin.'; end if;
  perform pontuar_rodada_sistema(p_numero);
end;
$$;

update configuracao set regras_texto = $$Como funciona
- Cada rodada do Brasileirão o mercado abre e você escala 11 jogadores e 1 técnico, dentro do seu patrimônio.
- Escolha um capitão: ele pontua em dobro.
- O mercado fecha sozinho antes do primeiro jogo da rodada. Depois disso ninguém mexe no time.
- A pontuação é automática: os números de cada jogador vêm de um serviço de estatísticas depois dos jogos.
  Só contam os scouts que esse serviço informa (veja a tabela abaixo). Bola na trave, por exemplo, não conta.
- Técnico pontua pelo resultado do time: vitória, empate ou derrota.
- Jogador que pontua bem valoriza; quem vai mal desvaloriza. Seu patrimônio sobe ou desce junto.
- Ganha quem somar mais pontos no campeonato.$$
where id = 1;
