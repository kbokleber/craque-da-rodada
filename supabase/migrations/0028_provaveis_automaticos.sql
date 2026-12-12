-- Prováveis automáticos por campeonato: marca de quando rodaram por último (a sincronização reserva a vez
-- gravando esta marca, para duas chamadas seguidas não pedirem tudo de novo ao Gemini).
alter table campeonatos add column if not exists ultima_provaveis timestamptz;

notify pgrst, 'reload schema';
