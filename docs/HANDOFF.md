# 引き継ぎ（2026-11-03時点）

新しいセッションは、まずこの文書を読み、必要に応じて下の関連文書を読む。

## プロジェクト

SHUKU SHUKU：タスク（薪）を終えると、みんなの焚き火が育つ作業コミュニティ。コンセプトは「ひとりで頑張る。でも、ひとりじゃない。」

- リポジトリ：`makeahistory164-bit/shuku-shuku`（非公開）。ブランチは `main`
- 公開サイト：https://shuku-shuku.vercel.app
- Supabase：東京リージョン。プロジェクト参照 `ipsdtrmlquywqnikofjm`
- `app/`、`src/`：Expo版（iOS。今は触らない）。`web/`：Web版（Next.js 16）。`supabase/migrations/`：データベース

## 関連文書

| 文書 | 内容 |
|---|---|
| `docs/requirements-web-community.md` | 要件と決定事項（W-01〜W-24）。最優先で参照 |
| `docs/design-web-community.md` | コミュニティ機能の設計と作業順（C1〜C9） |
| `docs/design-web-stage1.md` | 個人機能の設計と作業順（作業1〜11） |
| `docs/competitive-research.md` | 類似サービスの調査と差別化案 |
| `docs/backup-runbook.md` | データの書き出しと復元の手順 |
| `web/content/legal/`、`docs/legal/review-notes.md` | プライバシーポリシーと利用規約の下書き（`/privacy`、`/terms` に表示）、確認事項 |
| `docs/requirements.md` | iOS版の要件。Web版と衝突する部分は Web版を優先 |

## 進み具合

- 完了：作業1〜7（準備、公開、ログイン、データベース、薪のCRUD、焚き火の表示、薪をくべる演出）
- 完了：C1〜C7（Presence検証、メンバー制、ニックネーム、共通の火、作業中の表示、通報・退会・削除、招待リンク）
- **作業中：C8（規約、データの定期的な書き出し）**。書き出しは案B（週1回手動）に決定。スクリプト、手順、規約の下書きまで作成済み。残りは下の「C8の残り」
- その後：C9（数人に招待して2〜4週間試す）
- 完了：メイン画面の作り直し（W-26）
- 実装済み・本番未反映：相棒の種類（W-27。きつね・クマ・フクロウ）。`20261103080000_buddy_kind.sql` の反映が、コードのpushより先に必要。ログイン後の保存は公開サイトで要確認
- 未着手：作業8（音）、作業9の残り（履歴など）、作業10（スマホ調整）、作業11（ドメイン、Cloudflare、メールのリンク）

## C8の残り

1. 書き出しの初回実行は完了（2026-11-02、11テーブル）。毎週の実行は `docs/backup-runbook.md`
2. 復元の確認は完了（2026-11-02、行数が本番と一致）。ログインと画面の動作は未確認。試験用プロジェクトは削除済み
3. `docs/legal/review-notes.md` の確認。運営者が決める項目（再削除の手順、古い書き出しの削除、送る情報の範囲）が残っている。同意の流れは W-25 として実装済み（`20261103070000_terms_consent.sql` は本番に反映済み。ログイン後の流れは公開サイトで要確認）。`auth.audit_log_entries` は0件（2026-11-02）だが一時点の結果なので、招待の前にもう一度確かめる。Google から受け取る項目もポリシーに反映済み
4. 下書きの空欄を埋め、専門家の確認を受け、`web/content/legal/` の文面を確定する。`/terms` と `/privacy` は作成済みで、確定までは「下書き」と表示される

人が増える前に、書き出しを自動（案A：GitHub Actions。暗号化と保管場所の設計が必要）へ移す。

## 招待の前に決めること

- 集合の時間（W-24）、招待する人、問い合わせ先
- 音を招待前に入れるか（今の音源は仮で、公開前に差し替えが必要。`assets/audio/LICENSES.md`）
- タブのアイコンの差し替え（`web/app/favicon.ico` は初期のまま。新しいアイコンは `assets/generated/`）
- 公開サイトで招待リンクを使う通しの確認、ログインから招待に戻る流れの確認、定期実行が実際に動いたかの確認

## 未確認・既知の点

- コンソールに404が出ることがある（動作に影響なし、原因は未確認）
- 検証の初回に「焚き火を整えています」で止まったことが1度ある（再現せず）
- 薪を5本以上完了した後に取り消すと、個人の火力が実際より低くなることがある
- 演出はサーバーの応答後に始まる（設計の「押した瞬間」とは違う）
- Presence で他人のIDを名乗ることは防げない可能性がある。一般公開の前に見直す
- 通報の確認は管理画面がなく、SQL Editorで行う

## 作業の決まり

- 応答は日本語。専門用語を避け、結論から書く
- コミットとpushは、ユーザーの了承を得てから。実機の確認が済んでから行う
- gitに名前とメールが未設定なので、コミットは次の形で行う。末尾に `Co-Authored-By` を付ける

```bash
git -c user.name="yaritahiroshi" -c user.email="makeahistory164@gmail.com" commit
```

- データベースの変更は `supabase/migrations/` に新しいファイルを足す。反映はユーザーがターミナルで行う。**コードのpushより先に反映してもらう**

```bash
npx supabase@2.122.0 db push --linked
```

- `supabase config push` は実行しない（ローカルの設定で本番の認証設定を上書きする恐れ）
- SQL Editorでは新しいタブを使うよう案内する（古い文が一緒に実行された事故があった）
- トークン、パスワード、シークレットをチャットに貼らないよう案内する。公開用キー（`sb_publishable_`）は公開してよい

## 開発と検証

- ローカル：`.claude/launch.json` の `web`（ポート3100）。環境変数は `web/.env.local`（コミットしない）
- 検証：`web/` で `npm test`（PGliteでDBも検証）、`npm run lint`、`npx tsc --noEmit`、`npm run build`
- 新しい権限のテストは、守りをわざと外して失敗することも確かめている
- Next.js 16 は作法が変わっている。書く前に `web/node_modules/next/dist/docs/` を確認する
- ログイン後の画面は手元で開けない。`TaskApi` に偽の実装を渡す一時ページ（`/dev-preview`）を作り、`proxy.ts` の `PUBLIC_PATHS` に一時的に足して確認する。**確認後は必ず削除し、`proxy.ts` を戻す**
- ブラウザのパネルが非表示だと `requestAnimationFrame` が止まる。演出は各時点の絵を並べて確認する

## 運営の手順

招待の発行（SQL Editor）：

```sql
select private.create_invite(1, 7); -- 使用回数、有効日数
```

新規登録は開けたまま（招待のない人は案内画面のみで、7日後に自動削除）。定期実行 `purge-expired-data` は日本時間の午前4時。
