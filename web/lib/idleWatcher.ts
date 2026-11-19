// 作業中の無操作を見張る。
// 一定時間操作がなければまず確認を出し（onConfirm）、そのあとも反応がなければ休憩にする（onIdle）。
// 操作があれば、確認を閉じて数え直す（onActive）
export interface IdleWatcherOptions {
  idleMs: number;
  graceMs: number;
  onConfirm: () => void;
  onActive: () => void;
  onIdle: () => void;
}

export function createIdleWatcher({ idleMs, graceMs, onConfirm, onActive, onIdle }: IdleWatcherOptions) {
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let confirming = false;

  const clear = () => {
    clearTimeout(idleTimer);
    clearTimeout(graceTimer);
  };

  const activity = () => {
    clear();
    if (confirming) {
      confirming = false;
      onActive();
    }
    idleTimer = setTimeout(() => {
      confirming = true;
      onConfirm();
      graceTimer = setTimeout(() => {
        confirming = false;
        onIdle();
      }, graceMs);
    }, idleMs);
  };

  activity();
  return { activity, dispose: clear };
}
