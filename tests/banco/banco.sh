#!/usr/bin/env bash
# Postgres descartável com todas as migrações, para testar as regras do banco sem tocar no Supabase de verdade.
# Uso: bash tests/banco/banco.sh testar | subir | parar     (precisa do Postgres 15+ instalado)
set -euo pipefail
cd "$(dirname "$0")/../.."
# os testes usam porta e pasta próprias, para não derrubar o banco do site de teste (54329)
[ "${1:-}" = testar ] && export PORTA_BANCO_TESTE="${PORTA_BANCO_TESTE:-54328}"
export PGHOST=127.0.0.1 PGPORT="${PORTA_BANCO_TESTE:-54329}" PGUSER=postgres
PASTA="/tmp/craque-banco-$PGPORT"
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
BIN=${BIN:-$(dirname "$(command -v initdb)")}
# o Postgres não roda como root
como() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

parar() {
  [ -d "$PASTA/dados" ] && (cd /tmp && como "$BIN/pg_ctl" -D "$PASTA/dados" -m immediate stop >/dev/null 2>&1) || true
  rm -rf "$PASTA"
}

subir() {
  parar
  mkdir -p "$PASTA"
  [ "$(id -u)" = 0 ] && chown postgres "$PASTA"
  (cd /tmp
   como "$BIN/initdb" -D "$PASTA/dados" -U postgres -A trust -E UTF8 --no-sync >/dev/null
   como "$BIN/pg_ctl" -D "$PASTA/dados" -l "$PASTA/log" -w \
     -o "-p $PGPORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=$PASTA -c fsync=off" start >/dev/null)
  sql -d postgres -c 'create database craque'
  sql -d craque -f tests/banco/supabase-falso.sql
  for m in supabase/migrations/*.sql; do
    sql -1 -d craque -f "$m" >/dev/null 2>"$PASTA/erro" || { echo "Falhou: $m"; cat "$PASTA/erro"; exit 1; }
  done
  sql -d craque -f tests/banco/dados.sql >/dev/null
}

case "${1:-}" in
  subir) subir ;;
  parar) parar ;;
  testar) trap parar EXIT; subir; node --test tests/banco/*.test.mjs ;;
  *) echo "uso: $0 testar|subir|parar"; exit 1 ;;
esac
