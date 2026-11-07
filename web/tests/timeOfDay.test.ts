import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DAY_POINTS, timeOfDay } from "@/lib/timeOfDay";
const values = (time: ReturnType<typeof timeOfDay>) => [...time.sky, time.stars, time.glow, time.forestDay, time.forestDusk];
it("表の基準点", () => {
  for (const { minute, ...expected } of DAY_POINTS) expect(timeOfDay(0, minute)).toEqual(expected);
});
it("境目の左右と0時をまたいで連続する", () => {
  for (const { minute } of DAY_POINTS) {
    const before = values(timeOfDay(0, minute - 0.001));
    values(timeOfDay(0, minute + 0.001)).forEach((value, i) => expect(Math.abs(value - before[i])).toBeLessThan(0.001));
  }
  expect(timeOfDay(24, 0)).toEqual(timeOfDay(0, 0));
  expect(timeOfDay(-1, 59)).toEqual(timeOfDay(23, 59));
});
function luminance(hex: string) {
  const c = hex.match(/\w\w/g)!.map((part) => parseInt(part, 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
it("場面の文字と不透明な下地のコントラストは4.5:1以上", () => {
  for (const color of ["c9bba6", "f4ead8"]) expect((luminance(color) + 0.05) / (luminance("17141d") + 0.05)).toBeGreaterThanOrEqual(4.5);
});

it("場面の文字は検証した不透明な下地と文字色を使う", () => {
  const css = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  const names = css("../components/CampCanvas.module.css");
  const panel = css("../components/TodayPanel.module.css");
  const globals = css("../app/globals.css");
  expect(names).toMatch(/\.name\s*\{[^}]*background: #17141d;[^}]*color: #c9bba6;/);
  expect(names).toMatch(/\.self\s*\{[^}]*color: #f4ead8;/);
  expect(panel).toMatch(/\.campInfo\s*\{[^}]*background: #17141d;/);
  expect(globals).toContain("--text: #f4ead8;");
});
