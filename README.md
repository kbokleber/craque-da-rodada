# Craque da Rodada ⚽

Fantasy game de futebol do Brasileirão para uma liga fechada de amigos. Funciona no celular pelo navegador (pode ser
instalado na tela inicial) e vai ganhar um APK Android que abre o site.

## Como funciona

- **Várias ligas:** cada liga tem seu link de convite, sua taxa e sua liberação de Pix. Cada pessoa tem um time só,
  que pontua em todas as ligas em que ela está. Admins veem e administram todas as ligas.
- **Entrada por convite:** o admin manda o link de convite da liga no grupo do WhatsApp. A pessoa entra com o e-mail (link
  mágico, sem senha), monta o time (nome, camisa e time do coração) e cai na tela do Pix.
- **Inscrição paga (Pix manual):** o admin define, por liga, o valor e a chave Pix. Quem não pagou não acessa o app. O admin
  confere o Pix e clica em **Confirmar pagamento e liberar**.
- **Rodadas automáticas:** o calendário do Brasileirão vem do [football-data.org](https://www.football-data.org)
  (plano gratuito). O mercado fecha sozinho X minutos antes do primeiro jogo, e a próxima rodada abre quando a anterior
  é pontuada.
- **Escalação:** 11 jogadores e 1 técnico em 7 formações, dentro do patrimônio. O capitão pontua em dobro.
- **Pontuação automática:** os scouts por jogador vêm da [API-Football](https://www.api-football.com) (plano grátis,
  100 consultas por dia, com limite configurável no app) depois dos jogos. Só contam os scouts que a API fornece. Quando
  o último jogo da rodada termina, a rodada é pontuada sozinha e a próxima abre. O admin pode corrigir à mão se quiser
  (a correção manual vence a API). O técnico pontua sozinho pelo placar. Os
  jogadores valorizam ou desvalorizam, e o patrimônio de cada um acompanha.
- **Admin:** configurações da liga, regras do jogo, tabela de pontuação, membros (liberar, tornar admin, remover), link
  de convite, rodadas, importação de jogadores e lançamento de scouts.

Os e-mails de `ADMIN_EMAILS` entram como admin sem convite. Se não houver nenhum, a primeira pessoa que entrar pelo
link de convite vira admin.

### Modo de teste

Em **Admin → Testes** dá para reprisar as últimas rodadas do Brasileirão (clubes, jogos e placares reais) ou criar uma
temporada fictícia, jogar uma rodada por clique e, no fim, apagar tudo antes do campeonato de verdade.

## Tecnologia

- [Next.js 16](https://nextjs.org) (App Router) + Tailwind CSS
- [Supabase](https://supabase.com) (Postgres, login por e-mail e regras de acesso no banco)

## Configurar

1. Crie um projeto no Supabase.
2. No **SQL Editor**, rode em ordem os arquivos de `supabase/migrations/`.
3. Em **Authentication > URL Configuration**, coloque a URL do site em *Site URL* e `https://SEU-DOMINIO/auth/callback`
   em *Redirect URLs*.
4. Copie `.env.example` para `.env.local` e preencha:
   - `SITE_URL` (endereço público, ex.: `https://craquerodada.kbosolucoes.com.br`)
   - `SUPABASE_URL` e `SUPABASE_ANON_KEY` (Project Settings > API)
   - `SUPABASE_SERVICE_ROLE_KEY` (só no servidor)
   - `FOOTBALL_DATA_TOKEN` (cadastro gratuito em football-data.org)
   - `API_FOOTBALL_KEY` (cadastro gratuito em dashboard.api-football.com)
   - `CRON_SECRET` (qualquer texto longo e aleatório)
   - `GEMINI_API_KEY` (grátis em aistudio.google.com, sem cartão; usada para os prováveis da rodada)
5. `npm install` e `npm run dev`.
   Testes: `npm test` (cálculos) e `npm run test:banco` (regras do banco, num Postgres descartável).
6. Coloque seu e-mail em `ADMIN_EMAILS` para entrar direto como admin, e pegue os links de convite em
   **Admin → Ligas**.

### Publicar no Coolify (Docker)

1. **DNS:** crie um registro `A` para `craquerodada.kbosolucoes.com.br` apontando para o IP da VPS.
2. **Coolify:** *New Resource > Public Repository* (ou GitHub App) com `https://github.com/kbokleber/craque-da-rodada`,
   branch `main`, build pack **Dockerfile**, porta **3000**.
3. **Domínio:** em *Domains*, `https://craquerodada.kbosolucoes.com.br` (o Coolify gera o HTTPS).
4. **Variáveis de ambiente:** as do `.env.example`. Nenhuma precisa estar disponível no build.
5. **Scheduled Tasks:**
   - `node scripts/sincronizar.mjs` em `*/5 * * * *` (calendário e placares; usa só o football-data, grátis)
   - `node scripts/sincronizar.mjs scouts` em `*/15 * * * *` (scouts da rodada na ESPN com parciais ao vivo e pontuação automática quando todos os jogos terminam; só trabalha quando tem jogo começando, rolando ou recém-terminado, ou quando a rodada acabou e falta pontuar)
   - `node scripts/sincronizar.mjs elencos` em `0 6 * * *` (relê os elencos da ESPN: reforços entram com preço pela fórmula, transferidos mudam de clube e quem saiu da Série A deixa o mercado; no máximo 1 vez por dia)
   - `node scripts/sincronizar.mjs provaveis` em `0 9,15,21 * * *` (prováveis da próxima rodada: suspensos pelos cartões, notícias lidas pelo Gemini e titulares do último jogo; no máximo a cada 6 horas, 20 pedidos grátis ao Gemini)
6. Ative o *auto deploy*: cada envio para a `main` publica sozinho.

**E-mail do login:** o envio padrão do Supabase tem limite bem baixo de e-mails por hora. Para o grupo todo entrar sem
travar, configure um SMTP próprio em *Authentication > Emails > SMTP Settings* (por exemplo, o e-mail do domínio
kbosolucoes ou um serviço como o Resend).

### Atualização automática do calendário

Fora do Coolify, agende uma chamada a `GET /api/sincronizar` com o cabeçalho `Authorization: Bearer <CRON_SECRET>` (uma vez por dia
basta, e a cada poucos minutos em dia de jogo se quiser placar ao vivo). O admin também tem o botão **Sincronizar
calendário agora**.

### Consumo da API-Football (plano grátis)

| Uso | Consultas |
| --- | --- |
| Importar elencos e técnicos (uma vez por temporada) | ~41 |
| Scouts de uma rodada inteira | 2 |

O app conta as consultas por dia e para antes do limite (padrão 90, ajustável em **Admin > Liga**).

### Importar jogadores

Em **Admin > Jogadores**, cole uma linha por jogador:

```
Nome;Clube;SIGLA;POSICAO;PRECO
```

Posições: `GOL`, `LAT`, `ZAG`, `MEI`, `ATA`, `TEC`. Use o mesmo nome de clube que aparece depois da sincronização do
calendário para os jogos e os jogadores ficarem ligados.

### Monitoramento de erros (GlitchTip)

Erros inesperados do servidor são enviados ao GlitchTip (`logs.kbosolucoes.com.br`, projeto `craque-da-rodada`).

- **Liga só com `GLITCHTIP_DSN`.** Sem a variável, ou durante os testes (`NODE_ENV=test`), nada é carregado nem enviado.
  Cadastre a variável no Coolify; nunca grave a DSN em arquivo do repositório. `GLITCHTIP_AMBIENTE` é opcional
  (padrão `production`). A versão do relatório vem de `SOURCE_COMMIT` (o Coolify já define).
- **Privacidade por lista permitida.** Só saem: id do evento, hora, nível, plataforma, ambiente, versão, tipo do erro
  (de uma lista fechada), módulo, arquivo, função e linha. Não saem URL, parâmetros, cabeçalhos, corpo, IP, usuário,
  e-mail, variáveis locais nem o texto do erro. A rota vai só como padrão conhecido (ex.: `/convite/[codigo]`).
- **Sem dependência nova.** O envio é feito por `fetch` no formato de envelope do Sentry (`src/lib/monitoramento.ts`,
  gancho em `src/instrumentation.ts`). Limite de 30 relatórios por minuto e o mesmo erro só uma vez por minuto.
- **Testes:** `npm test` (usa o executor de testes do Node, sem instalar nada).
