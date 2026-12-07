# SHUKU SHUKU — エージェント向けルール

共通ルール: `../harness/AGENTS.shared.md`（Codex）／ `../CLAUDE.md`（Claude）。セキュリティ基準: `../harness/SECURITY.md`。

## 最初に読むもの
- `docs/HANDOFF.md` — 進み具合と決定事項。着手前に必ず読む。
- `docs/requirements-web-community.md` — 要件と決定事項（W-xx）。最優先で参照する。
- Web 版は `web/`（Next.js 16）。`web/AGENTS.md` は Next.js が自動生成するもので、**この版の Next.js は学習データと違う。`web/node_modules/next/dist/docs/` を読んでから書く。**
- 指示書は `docs/spec/NNN-*.md`、完了メモは `docs/handoff/NNN-*.md`、監査結果は `docs/review/`。

## コマンド
- 検証: `../harness/check.sh .`（Expo と web の tsc、web の lint）／ `../harness/check.sh . --full`（＋ web の vitest）
- 起動: `npm --prefix web run dev`（ポート 3100）
- テスト: `web/tests/*.test.ts`（vitest）。ロジックを足したら、ここにテストも足す。

## 方針
- Expo 版（`app/`、`src/`）は今は触らない。
- データベースの変更は `supabase/migrations/` に新しいマイグレーションファイルを足す。既存のマイグレーションは書き換えない。
- **本番への反映（`supabase db push`、Vercel の本番デプロイ、`git push`）は人間が行う。**AI は実行しない。

## セキュリティ上の注意
- 新しいテーブルには必ず RLS とポリシーをつける。本人、メンバーの判定はサーバー側（RLS / RPC / トリガー）で行う。
- `security definer` の関数では `auth.uid()` を確かめ、`search_path` を固定する。既存の例: `20261104000000_security_hardening.sql`。
- 他人に見えるもの（ニックネーム、作業中の表示、Broadcast）は、なりすましと荒らしを想定する。通報で隠したものを本人が戻せないようにする設計（`private.hidden_nicknames`）を崩さない。
- クライアントに置けるのは `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` だけ。service role キーをコードに書かない。`web/.env.local` は読まない。
- 規約とプライバシーポリシー（`web/content/legal/`）は下書き。収集するデータを増やすときは、そこに書かれている内容と食い違わないようにし、人間に確認する。
