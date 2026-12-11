-- Mercado só com profissionais: quem ainda não jogou na temporada fica fora,
-- a não ser que o admin marque "mostrar no mercado" (contratação que ainda não estreou).
alter table jogadores add column if not exists forcar_mercado boolean not null default false;
