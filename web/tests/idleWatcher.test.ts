import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createIdleWatcher } from "@/lib/idleWatcher";

const MIN = 60 * 1000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function watch() {
  const calls: string[] = [];
  const watcher = createIdleWatcher({
    idleMs: 60 * MIN,
    graceMs: 5 * MIN,
    onConfirm: () => calls.push("confirm"),
    onActive: () => calls.push("active"),
    onIdle: () => calls.push("idle"),
  });
  return { calls, watcher };
}

it("60分操作がなければ確認を出し、さらに5分反応がなければ休憩にする", () => {
  const { calls } = watch();
  vi.advanceTimersByTime(60 * MIN - 1);
  expect(calls).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(calls).toEqual(["confirm"]);
  vi.advanceTimersByTime(5 * MIN - 1);
  expect(calls).toEqual(["confirm"]);
  vi.advanceTimersByTime(1);
  expect(calls).toEqual(["confirm", "idle"]);
});

it("操作があれば数え直し、確認が出ていれば閉じる", () => {
  const { calls, watcher } = watch();
  vi.advanceTimersByTime(59 * MIN);
  watcher.activity();
  vi.advanceTimersByTime(59 * MIN);
  expect(calls).toEqual([]);
  vi.advanceTimersByTime(1 * MIN);
  expect(calls).toEqual(["confirm"]);
  watcher.activity();
  expect(calls).toEqual(["confirm", "active"]);
  vi.advanceTimersByTime(10 * MIN);
  expect(calls).toEqual(["confirm", "active"]);
});

it("やめたあとは何も起きない", () => {
  const { calls, watcher } = watch();
  vi.advanceTimersByTime(60 * MIN);
  watcher.dispose();
  vi.advanceTimersByTime(10 * MIN);
  expect(calls).toEqual(["confirm"]);
});
