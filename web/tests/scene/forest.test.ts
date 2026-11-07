import { expect, it, vi } from "vitest";
import { forestBounds, forestImage, forestPalette } from "@/lib/scene/forest";
import { scenePlacement } from "@/lib/scene/layout";
import { timeOfDay } from "@/lib/timeOfDay";

it("試作の昼・夕方・夜の地面色", () => {
  expect(forestPalette(timeOfDay(12, 0)).floor).toBe("rgb(110,88,56)");
  expect(forestPalette(timeOfDay(18, 0)).floor).toBe("rgb(90,66,50)");
  expect(forestPalette(timeOfDay(0, 0)).floor).toBe("rgb(42,34,28)");
});
it.each([[1280, 800, 832], [375, 424, 375], [320, 900, 320], [2400, 400, 1952]])("%i×%i の外周", (width, height, availableWidth) => {
  const p = scenePlacement(width, height, availableWidth);
  const b = forestBounds({ width, height }, p);
  expect(p.x + b.left * 3 * p.scale).toBeLessThanOrEqual(0);
  expect(p.y + b.top * 3 * p.scale).toBeLessThanOrEqual(0);
  expect(p.x + b.right * 3 * p.scale).toBeGreaterThanOrEqual(width);
  expect(p.y + b.bottom * 3 * p.scale).toBeGreaterThanOrEqual(height);

});
it("同じ背景を使い回し、大きさ・倍率・時刻が変われば作り直す", () => {
  const context = { translate: vi.fn(), drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "", imageSmoothingEnabled: true };
  const createElement = vi.fn(() => ({ getContext: () => context }));
  vi.stubGlobal("document", { createElement });
  try {
    const canvas = {} as HTMLCanvasElement;
    const view = { width: 640, height: 330, availableWidth: 640 };
    const first = forestImage(canvas, view, 1, timeOfDay(12, 0));
    expect(forestImage(canvas, view, 1, timeOfDay(12, 0))).toBe(first);
    expect(createElement).toHaveBeenCalledTimes(2);
    expect(forestImage(canvas, view, 2, timeOfDay(12, 0))).not.toBe(first);
    forestImage(canvas, { ...view, width: 800 }, 2, timeOfDay(12, 0));
    forestImage(canvas, view, 2, timeOfDay(18, 0));
    expect(createElement).toHaveBeenCalledTimes(8);
  } finally { vi.unstubAllGlobals(); }
});
