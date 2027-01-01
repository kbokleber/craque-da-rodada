---
name: testar-regra
description: Escrever teste junto com mudança ou correção em regra de escalação, pontuação, preço, liga, PRO ou PIX, no banco ou em src/lib.
---

# Testar regra

Adaptado de `tdd-workflow` do ECC (MIT, ver `../LICENCA-ECC.txt`).

## Onde testar

- **Regra no banco** (escalação, pontuação, preço, ligas, PRO, pagamento): `tests/banco/*.test.mjs`. Roda com `npm run test:banco`, que sobe um Postgres descartável com todas as migrações. Leva segundos e não toca no Supabase.
- **Cálculo em `src/lib`** (PIX, técnicos, fotos): `tests/*.test.mjs`, com `npm test`. O teste só importa arquivo sem `server-only` e sem `@/`. Se a regra estiver num arquivo desses, passe a função pura para um `...Util.ts`.

## Como

1. Escreva o teste primeiro e veja falhar pelo motivo certo. Em bug, o teste repete o caso relatado.
2. Faça a menor mudança que passa.
3. Enquanto ajusta, rode só o arquivo ou teste afetado. A suíte inteira roda uma vez, no fim.

Faça um teste por regra que mudou: o caso normal, o limite (prazo, saldo, quantidade) e quem não pode. Não busque meta de cobertura, não teste texto de tela e não gere relatório.

## No banco

- `bancoNovo(t)` dá uma cópia limpa a cada teste. Pessoas, clubes e jogadores estão em `tests/banco/dados.sql`.
- `b.como(BETO, sql)` roda como a pessoa logada, com RLS. `b.sistema(sql)` ignora RLS: use só para preparar e conferir.
- Regra de acesso se testa com `b.como`, também com quem está de fora (`CAIO`).
- Dinheiro: o mesmo aviso de pagamento duas vezes libera uma vez só.
- Calcule o resultado esperado à mão pela regra e mostre a conta num comentário. Não copie o que o código devolveu.
- `supabase-falso.sql` imita só o básico do Supabase. Se uma migração usar algo novo de lá, acrescente ali.

Nunca apague, pule ou afrouxe um teste para passar. Se a regra mudou de propósito, atualize o teste e diga isso no PR.
