#!/bin/bash
# 本番データベースの中身を暗号化して、この Mac に書き出す。週1回、手で実行する
# 手順は docs/backup-runbook.md を参照
set -euo pipefail
umask 077

BACKUP_DIR="${SHUKU_BACKUP_DIR:-$HOME/shuku-shuku-backups}"
# プライバシーポリシーの保持期間（最長35日）の根拠。変えるときはポリシーも直す
RETENTION_DAYS=28
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
POOLER_URL_FILE="$ROOT/supabase/.temp/pooler-url"
# 新しいテーブルは自動で含まれる。ここは書き出しの確認に使う一覧
REQUIRED_TABLES="auth.users auth.identities public.profiles public.tasks public.daily_logs public.camps public.camp_members public.camp_daily_stats public.camp_daily_visits public.nickname_reports public.invites"

export PATH="/opt/homebrew/opt/libpq/bin:$PATH"

command -v pg_dump >/dev/null || { echo "pg_dump がありません。brew install libpq を実行してください" >&2; exit 1; }
[ -s "$POOLER_URL_FILE" ] || { echo "$POOLER_URL_FILE がありません。supabase link を実行してください" >&2; exit 1; }

read -rsp "データベースのパスワード: " PGPASSWORD; echo
read -rsp "暗号化のパスフレーズ: " BACKUP_PASSPHRASE; echo
read -rsp "暗号化のパスフレーズ（もう一度）: " PASSPHRASE_CONFIRM; echo
[ "$BACKUP_PASSPHRASE" = "$PASSPHRASE_CONFIRM" ] || { echo "パスフレーズが一致しません" >&2; exit 1; }
[ "${#BACKUP_PASSPHRASE}" -ge 12 ] || { echo "パスフレーズは12文字以上にしてください" >&2; exit 1; }
unset PASSPHRASE_CONFIRM
export PGPASSWORD BACKUP_PASSPHRASE
export PGSSLMODE=require

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
# Time Machine に残ると、保持期間を過ぎても消せなくなる
tmutil addexclusion "$BACKUP_DIR" 2>/dev/null || echo "注意：Time Machine の対象から外せませんでした" >&2

OUTPUT="$BACKUP_DIR/shuku-shuku-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
TEMP="$OUTPUT.tmp"
trap 'rm -f "$TEMP"' EXIT

# --table と --schema を併用すると --schema は無視されるので、全て --table で指定する
# 構造は migrations にあるので中身だけを書き出す。ログイン中の情報（セッションなど）は含めない
pg_dump "$(cat "$POOLER_URL_FILE")" \
  --data-only --no-owner --no-privileges \
  --table='public.*' --table=auth.users --table=auth.identities \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$TEMP"

# 途中で切れていないこと、復号できることを確かめてから保存する
TABLE_COUNT="$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$TEMP" \
  | gunzip \
  | awk -v required="$REQUIRED_TABLES" '
      /^COPY / { tables++; seen[$2] = 1 }
      /^-- PostgreSQL database dump complete/ { complete = 1 }
      END {
        if (!complete) exit 1
        n = split(required, names, " ")
        for (i = 1; i <= n; i++) if (!(names[i] in seen)) exit 1
        print tables
      }')" \
  || { echo "書き出しが途中で切れている、必要なテーブルが足りない、または復号できません" >&2; exit 1; }
mv "$TEMP" "$OUTPUT"

# 新しい書き出しに成功したときだけ、古いものを消す
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'shuku-shuku-*.sql.gz.enc' -mtime +"$RETENTION_DAYS" -print -delete

echo "完了：${OUTPUT}（${TABLE_COUNT} テーブル、$(du -h "$OUTPUT" | cut -f1 | tr -d ' ')）"
echo "保管中：$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'shuku-shuku-*.sql.gz.enc' | wc -l | tr -d ' ') 件"
