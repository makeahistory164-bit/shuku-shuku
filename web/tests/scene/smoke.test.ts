import { describe, expect, it } from "vitest";
import { SCENE_PIXEL_SIZE as PX } from "@/lib/scene/sprites";
import { smokePuffs } from "@/lib/scene/smoke";

const origin = { x: 320, y: 255 };

describe("smokePuffs", () => {
  it("火が大きいほど煙の玉が多く、高く上がる", () => {
    const highest = (state: Parameters<typeof smokePuffs>[0]) =>
      Math.min(...Array.from({ length: 60 }, (_, i) => smokePuffs(state, i * 100, origin)).flat().map((puff) => puff.y));
    expect(smokePuffs("ember", 0, origin)).toHaveLength(4);
    expect(smokePuffs("strong", 0, origin)).toHaveLength(16);
    expect(highest("strong")).toBeLessThan(highest("normal"));
    expect(highest("normal")).toBeLessThan(highest("weak"));
    expect(highest("weak")).toBeLessThan(highest("ember"));
  });

  it("ドットの粒に揃い、炎より上にある", () => {
    for (let time = 0; time < 6000; time += 100) {
      for (const puff of smokePuffs("normal", time, origin)) {
        expect(puff.x % PX).toBe(0);
        expect(puff.y % PX).toBe(0);
        expect(puff.y).toBeLessThanOrEqual(origin.y);
        expect(puff.opacity).toBeGreaterThanOrEqual(0);
        expect(puff.opacity).toBeLessThanOrEqual(1);
      }
    }
  });

  it("6秒で同じ形に戻る", () => {
    const round = (puffs: ReturnType<typeof smokePuffs>) =>
      puffs.map((puff) => ({ ...puff, opacity: Math.round(puff.opacity * 1000) }));
    expect(round(smokePuffs("weak", 1234, origin))).toEqual(round(smokePuffs("weak", 7234, origin)));
  });
});
