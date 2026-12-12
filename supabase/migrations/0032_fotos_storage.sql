-- Fotos dos atletas guardadas no nosso Storage. O servidor de imagens da API-Football (media.api-sports.io)
-- limita quantas fotos cada navegador pode carregar; acima disso elas falham e a tela mostra o escudo.
-- Por isso a foto é baixada uma vez e servida daqui (bucket público, só leitura para todos).
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do update set public = true;
