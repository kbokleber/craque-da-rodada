-- O Atlético-MG ficou duplicado: um clube veio do calendário (football-data, "Mineiro")
-- e outro da API-Football ("Atletico-MG"), que ficou com os jogadores e o vínculo com a ESPN.
-- Junta tudo no clube do calendário. Pode rodar de novo sem problema.
do $$
declare
  v_orig int;
  v_dup int;
  v_af int;
  v_espn int;
begin
  select id into v_orig from clubes where externo_id = 1766;
  select id, af_id, espn_id into v_dup, v_af, v_espn from clubes
  where id <> coalesce(v_orig, 0) and (espn_id = 7632 or af_id = 1062)
  limit 1;
  if v_orig is null or v_dup is null then return; end if;

  update clubes set espn_id = null, af_id = null where id = v_dup;
  update clubes set espn_id = coalesce(espn_id, v_espn), af_id = coalesce(af_id, v_af), nome = 'Atlético-MG'
  where id = v_orig;

  update partidas set mandante_id = v_orig where mandante_id = v_dup;
  update partidas set visitante_id = v_orig where visitante_id = v_dup;

  -- jogadores do duplicado vão para o clube do calendário (nome repetido fica inativo no antigo)
  update jogadores j set clube_id = v_orig
  where j.clube_id = v_dup
    and not exists (select 1 from jogadores o where o.clube_id = v_orig and o.nome = j.nome);
  update jogadores set ativo = false, espn_id = null, af_id = null where clube_id = v_dup;

  -- elenco fictício do teste que tinha sido gerado para o clube do calendário sai do mercado
  update jogadores set ativo = false
  where clube_id = v_orig and teste and exists (select 1 from jogadores r where r.clube_id = v_orig and not r.teste and r.posicao <> 'TEC');

  delete from clubes c where c.id = v_dup and not exists (select 1 from jogadores j where j.clube_id = c.id);
end;
$$;

notify pgrst, 'reload schema';
