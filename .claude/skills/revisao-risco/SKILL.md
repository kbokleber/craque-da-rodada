---
name: revisao-risco
description: Checklist curto de segurança e de falhas silenciosas para mudança em login, convite, pagamento PIX, PRO, admin, upload, rota de API ou sincronização.
---

# Revisão de risco

Adaptado de `security-review` e `silent-failure-hunter` do ECC (MIT, ver `../LICENCA-ECC.txt`).

Leia só o diff e o que ele chama. Não abra subagentes. Relate apenas problema real, com arquivo:linha, o que acontece e a correção. Se não achar nada, diga em uma linha.

## Segurança

- **Server Action é rota pública.** Cada uma começa com a checagem certa de `src/lib/sessao.ts` (`exigirAdmin`, `exigirGerenciarLiga`, `exigirMembro`...). Esconder o botão ou proteger só a página não basta.
- **Id vindo do cliente** (liga, pagamento, jogador): confira que pertence a quem chama.
- **`createAdminClient()`** ignora RLS: só depois da checagem de acesso e nunca com filtro vindo direto do cliente.
- **Pagamento:** valor, meses e dono saem do banco, nunca do formulário. Webhook confere assinatura e consulta o pedido na API. Aviso repetido não pode liberar duas vezes.
- **Regra de PRO ou de prazo do mercado** vale no servidor ou no banco, não só na tela.
- **Upload:** tamanho e tipo conferidos no servidor, imagem refeita com `sharp`, nome do arquivo gerado por nós.
- **Redirecionamento** com destino vindo da URL: só caminho interno.
- **Segredo:** nada com `NEXT_PUBLIC_`, em log ou em mensagem de erro. Variável nova entra no `.env.example` sem valor.

## Falhas silenciosas

- Toda chamada do Supabase devolve `error` em vez de lançar exceção: confira antes de usar `data`.
- `update` bloqueado por RLS não dá erro, só altera zero linhas. Onde importa, use `.select()` e confira o retorno.
- `catch {}` ou `?? []` que faz falha parecer "não há dados": registre ou mostre o erro.
- `fetch` externo (ESPN, API-Football, Gemini, Mercado Pago) com tempo limite e checagem de `res.ok`.
- Sincronização: resposta vazia da fonte não pode apagar nem zerar o que já está no banco.
- Gravações em sequência que não podem ficar pela metade vão juntas numa função do banco.

## Fechar

Bug corrigido em regra pura de `src/lib` ganha um teste em `tests/`.
