import type { FireState } from "@/lib/tasks";

export const MAX_TASKS_PER_DAY = 20;
// 未完了がこの本数になったら、まず終わらせるよう静かに案内する
export const PENDING_NUDGE_COUNT = 3;
// 未完了がこの本数になったら、1本終えるまで追加できない
export const MAX_PENDING_TASKS = 5;
export const TASK_TITLE_MAX_LENGTH = 60;
export const NICKNAME_MAX_LENGTH = 12;

export const FIRE_STATE_LABEL: Record<FireState, string> = {
  ember: "種火",
  weak: "弱い火",
  normal: "通常の火",
  strong: "大きな火",
};

const ERROR_MESSAGE: Record<string, string> = {
  invalid_title: "薪の名前を1〜60文字に整えてください。",
  task_limit: "今日の薪は20本まで。",
  pending_limit: "いまの薪は5本です。1本終えると、次の薪を置けます。",
  invalid_buddy_kind: "相棒を選び直してください。",
  invalid_nickname: "ニックネームは1〜12文字で入力してください。",
  nickname_taken: "この名前はすでに使われています。別の名前をお試しください。",
  nickname_hidden: "この名前は通報により非表示になりました。別の名前をお試しください。",
  banned_nickname: "この名前は使えません。別の名前をお試しください。",
  invalid_report_target: "この人は通報できません。",
  leave_not_cancellable: "退会の取り消し期限を過ぎました。",
  invalid_invite: "この招待リンクは使えません。期限切れか、すでに使われた可能性があります。",
  terms_not_agreed: "規約への同意を確認できませんでした。ページを開き直してください。",
  already_left:"退会の手続き中です。焚き火へ戻るには、トップページから取り消してください。",
  task_not_found: "この薪は見つかりませんでした。表示を更新します。",
  not_authenticated: "ログインし直してください。",
  not_a_member: "このキャンプに入るには招待が必要です。",
};

export function errorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  return ERROR_MESSAGE[code] ?? "うまく保存できませんでした。通信を確認して、もう一度お試しください。";
}
