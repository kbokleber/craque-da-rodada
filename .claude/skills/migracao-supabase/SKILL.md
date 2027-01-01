---
name: migracao-supabase
description: Regras para escrever e aplicar migração SQL no Supabase deste projeto (tabela, função, RLS, índice) ou investigar consulta lenta.
---

# Migração no Supabase

Adaptado de `postgres-patterns` e `database-migrations` do ECC (MIT, ver `../LICENCA-ECC.txt`).

## Arquivo

- Um arquivo novo em `supabase/migrations/NNNN_nome.sql`. Veja o último número na `main` atualizada: já houve número repetido por trabalho em paralelo.
- Nunca edite migração que já rodou no banco. Corrija com outra.
- Comece com um comentário curto em português: o que muda e por quê.
- Pode rodar de novo sem estragar: `if not exists`, `create or replace`, `on conflict`, `drop policy if exists` antes de `create policy`.
- Se mudou tabela, coluna ou função, termine com `notify pgrst, 'reload schema';`.

## Ordem com o deploy

A `main` publica sozinha e a migração só é aplicada depois do merge. Por alguns minutos o código novo roda no banco antigo:

- Coluna nova: aceita nulo ou tem `default`. `not null` sem `default` falha em tabela com dados.
- O código novo precisa aguentar a falta da coluna ou função até a migração rodar.
- Remover ou renomear leva dois PRs: primeiro o código para de usar, depois outra migração apaga.
- Mudou os parâmetros de uma função? `create or replace` cria uma segunda versão ao lado da antiga, e a chamada pode ficar ambígua. Apague a antiga com `drop function` quando o código já não a usar.

## Acesso

- Tabela nova: `enable row level security` e políticas na mesma migração.
- Na política, use `(select auth.uid()) = usuario_id`. Com o `select`, o banco calcula uma vez só, e não a cada linha.
- RLS limita linhas, não colunas. Se a pessoa pode alterar a própria linha, confira que ela não consegue mudar `is_admin`, `pro`, `pro_ate` ou valores de pagamento.
- Função `security definer` ignora RLS: sempre com `set search_path = public` e conferindo dentro dela quem chama.
- Função nasce liberada para todos. Feche e abra só o necessário:
  ```sql
  revoke execute on function f(int) from public, anon, authenticated;
  grant execute on function f(int) to authenticated; -- ou service_role, se for só do servidor
  ```

## Tipos e índices

- Dinheiro em `numeric`, data e hora em `timestamptz`, texto em `text`.
- Índice em chave estrangeira e nas colunas de `where` frequentes. Composto: igualdade primeiro, faixa depois.
- As tabelas são pequenas, então `create index` comum basta. `concurrently` não roda dentro de transação.
- Consulta lenta: rode `explain (analyze, buffers)` só em `select`, porque o `analyze` executa o comando de verdade.

## Aplicar

Antes do PR, `npm run test:banco` confirma que todas as migrações rodam em ordem. Depois do merge, aplique pelo conector do Supabase (`apply_migration`), confira o resultado com um `select` e rode `get_advisors` de segurança. Antes de `update` ou `delete` em massa, conte as linhas com o mesmo `where`.
