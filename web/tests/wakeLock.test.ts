import { afterEach, expect, it, vi } from "vitest";
import { holdWakeLock } from "@/lib/wakeLock";

type Listener = () => void;

function setup(options: { supported?: boolean; reject?: boolean } = {}) {
  const docListeners = new Map<string, Listener>();
  const doc = {
    visibilityState: "visible",
    addEventListener: (name: string, fn: Listener) => docListeners.set(name, fn),
    removeEventListener: (name: string) => docListeners.delete(name),
  };
  const sentinels: { released: boolean; release: () => Promise<void>; fire: () => void }[] = [];
  const request = vi.fn(async () => {
    if (options.reject) throw new Error("NotAllowedError");
    let onRelease: Listener = () => {};
    const sentinel = {
      released: false,
      release: async () => { sentinel.released = true; onRelease(); },
      addEventListener: (_: string, fn: Listener) => { onRelease = fn; },
      // ブラウザが裏に回ったときに自動で解除するのをまねる
      fire: () => { sentinel.released = true; onRelease(); },
    };
    sentinels.push(sentinel);
    return sentinel;
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", options.supported === false ? {} : { wakeLock: { request } });
  return { doc, docListeners, request, sentinels };
}

afterEach(() => vi.unstubAllGlobals());

it("作業を始めると画面を消さないよう頼み、やめると解除する", async () => {
  const { request, sentinels, docListeners } = setup();
  const release = holdWakeLock();
  await vi.waitFor(() => expect(sentinels).toHaveLength(1));
  expect(request).toHaveBeenCalledWith("screen");
  release();
  expect(sentinels[0].released).toBe(true);
  expect(docListeners.size).toBe(0);
});

it("裏に回って解除されたら、戻ってきたときに頼み直す", async () => {
  const { doc, docListeners, sentinels } = setup();
  const release = holdWakeLock();
  await vi.waitFor(() => expect(sentinels).toHaveLength(1));
  doc.visibilityState = "hidden";
  sentinels[0].fire();
  docListeners.get("visibilitychange")?.();
  expect(sentinels).toHaveLength(1);
  doc.visibilityState = "visible";
  docListeners.get("visibilitychange")?.();
  await vi.waitFor(() => expect(sentinels).toHaveLength(2));
  release();
  expect(sentinels[1].released).toBe(true);
});

it("頼んでいる途中でやめても、画面がつきっぱなしにならない", async () => {
  const { sentinels } = setup();
  const release = holdWakeLock();
  release();
  await vi.waitFor(() => expect(sentinels).toHaveLength(1));
  await vi.waitFor(() => expect(sentinels[0].released).toBe(true));
});

it("対応していない端末や、断られたときも作業は続けられる", async () => {
  setup({ supported: false });
  expect(() => holdWakeLock()()).not.toThrow();
  const { request } = setup({ reject: true });
  const release = holdWakeLock();
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  expect(() => release()).not.toThrow();
});
