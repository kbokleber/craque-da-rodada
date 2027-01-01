---
name: testar-no-navegador
description: Testar um fluxo do site no navegador como um usuário (entrar, escalar, liga, PRO, admin) ou tirar tela de página logada, com banco descartável.
---

# Testar no navegador

Adaptado de `e2e-testing` do ECC (MIT, ver `../LICENCA-ECC.txt`).

Use quando a mudança mexe em tela com interação ou num fluxo inteiro. Para regra pura, `testar-regra` é mais barato.

## Rodar

```bash
node tests/navegador/site-teste.mjs > /tmp/site.log 2>&1 &   # http://localhost:3100
node tests/navegador/fluxo.mjs                               # modelo: entra e salva um time
pkill -f "[s]ite-teste.mjs"                                   # encerra site e banco
```

- Espere `/login` responder antes de testar. Precisa de `npm ci`, Postgres e Playwright na máquina.
- Contas `admin@`, `ana@` (dona da liga), `beto@` (membro) e `caio@teste.local` (sem liga). Senha `teste1234`.
- Banco do site de teste: `psql -h 127.0.0.1 -p 54329 -U postgres craque`. Use para montar o cenário, como rodada fechada ou PRO ativo.
- Nunca teste gravando no site ou no Supabase de verdade.

## Como testar

- Comece por uma cópia de `fluxo.mjs` em `tests/navegador/`. Apague a cópia no fim se o fluxo não valer repetir.
- Um fluxo por vez, só Chromium, em tela de celular (390x844). Teste o computador só se o layout mudou.
- Ache os elementos pelo que a pessoa vê: `getByRole`, `getByLabel`, `getByText`.
- Espere por algo na tela, nunca por tempo fixo nem por `networkidle`.
- Confira o resultado depois de recarregar a página, e não só a mensagem de sucesso.
- Prefira ler texto a abrir imagem. Tire uma tela só quando o visual importa.

## O que não existe no site de teste

E-mail, envio de imagem (storage), Mercado Pago, ESPN e Gemini. Se o fluxo depende deles, diga o que ficou sem testar.
