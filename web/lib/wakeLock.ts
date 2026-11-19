// 作業中に画面が消えないよう、ブラウザに頼む（Wake Lock）。
// 画面を裏に回すとブラウザが自動で解除するので、戻ってきたら頼み直す。
// 対応していない端末や、低電力モードなどで断られたときは、何もせず今まで通りにする。
// 返す関数を呼ぶと解除する
export function holdWakeLock(): () => void {
  const wakeLock = (globalThis.navigator as Navigator | undefined)?.wakeLock;
  if (!wakeLock) return () => {};

  let sentinel: WakeLockSentinel | null = null;
  let released = false;

  const request = async () => {
    if (released || sentinel || document.visibilityState !== "visible") return;
    try {
      const next = await wakeLock.request("screen");
      if (released) {
        void next.release();
        return;
      }
      sentinel = next;
      next.addEventListener("release", () => {
        if (sentinel === next) sentinel = null;
      });
    } catch {
      // 断られても作業は続けられる
    }
  };

  const onVisibilityChange = () => void request();
  document.addEventListener("visibilitychange", onVisibilityChange);
  void request();

  return () => {
    released = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}
