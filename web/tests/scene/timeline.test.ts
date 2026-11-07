import { describe, expect, it } from "vitest";
import { seatBuddyTop, SEATS, SELF_SEAT } from "@/lib/scene/layout";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "@/lib/scene/sprites";
import {
  completionSceneFrame,
  COMPLETION_TOTAL_MS,
  fireStateAt,
  phaseAt,
  type CompletionAnimation,
} from "@/lib/scene/timeline";

const animation: CompletionAnimation = {
  key: "a",
  previousFireState: "weak",
  nextFireState: "normal",
  relit: false,
};

const buddyOf = (elapsed: number) => {
  const { sprites } = completionSceneFrame(animation, elapsed, 0, [SELF_SEAT]);
  return sprites.find((s) => s.assetId.startsWith("visual.buddy"))!;
};
const hasWood = (elapsed: number) =>
  completionSceneFrame(animation, elapsed, 0, [SELF_SEAT]).sprites.some((s) => s.assetId === VISUAL_ASSET_IDS.woodMedium);

describe("薪をくべる演出", () => {
  it("3秒以内に終わる", () => {
    expect(COMPLETION_TOTAL_MS).toBeLessThanOrEqual(3000);
  });

  it("持ち上げる→歩く→くべる→火が変わる→喜ぶ の順に進む", () => {
    expect([0, 500, 1300, 1900, 2400].map(phaseAt)).toEqual(["pickup", "walk", "feed", "fire", "celebrate"]);
    expect(buddyOf(0).assetId).toBe(VISUAL_ASSET_IDS.buddyCarryMedium);
    expect(buddyOf(500).assetId).toBe(VISUAL_ASSET_IDS.buddyWalk);
    expect(buddyOf(1300).assetId).toBe(VISUAL_ASSET_IDS.buddyFeed);
    expect(buddyOf(2400).assetId).toBe(VISUAL_ASSET_IDS.buddyCelebrate);
  });

  it("歩くにつれて焚き火へ近づく", () => {
    expect(buddyOf(400).x).toBeGreaterThan(buddyOf(800).x);
    expect(buddyOf(800).x).toBeGreaterThan(buddyOf(1190).x);
  });

  it("薪は火に入るまで見え、その後は消える", () => {
    expect(hasWood(500)).toBe(true);
    expect(hasWood(1250)).toBe(true);
    expect(hasWood(1800)).toBe(false);
    expect(hasWood(2400)).toBe(false);
  });

  it("火の状態は薪をくべた後に変わる", () => {
    expect(fireStateAt(animation, 1300)).toBe("weak");
    expect(fireStateAt(animation, 1900)).toBe("normal");
  });

  it("最後は自分の席に戻る", () => {
    const buddy = buddyOf(COMPLETION_TOTAL_MS - 1);
    expect(buddy.x).toBe(SEATS[SELF_SEAT].x);
    expect(buddy.y).toBe(seatBuddyTop(SEATS[SELF_SEAT]));
  });

  it("作業中なら、立ち上がっている間も自分の椅子は残る", () => {
    const chairs = (seats: number[]) =>
      completionSceneFrame(animation, 500, 0, seats).sprites.filter((s) => s.assetId === VISUAL_ASSET_IDS.chair);
    expect(chairs([SELF_SEAT])).toHaveLength(1);
    expect(chairs([])).toHaveLength(0);
  });

  it("他の人は演出の間も席に残る", () => {
    const { sprites } = completionSceneFrame(animation, 500, 0, [SELF_SEAT, 1]);
    const buddies = sprites.filter((s) => s.assetId.startsWith("visual.buddy"));
    expect(buddies).toHaveLength(2);
    expect(buddies.some((s) => s.x === SEATS[1].x && s.flip === SEATS[1].flip)).toBe(true);
  });

  it("相棒の絵はどの場面でもデータが存在する", () => {
    for (const elapsed of [0, 500, 650, 1300, 1900, 2400, 2550]) {
      expect(PIXEL_SPRITES[buddyOf(elapsed).assetId]).toBeDefined();
    }
  });
  it("火が育つ間に席へ戻り、席で喜ぶ", () => {
    expect(buddyOf(1900).assetId).toBe(VISUAL_ASSET_IDS.buddyWalk);
    expect(buddyOf(2250).x).toBeGreaterThan(buddyOf(1900).x);
    expect(buddyOf(2300).x).toBe(SEATS[SELF_SEAT].x);
  });

  it("44人いても輪の内側を通り、他の人の足元を横切らず、描画順を保つ", () => {
    for (let elapsed = 0; elapsed < COMPLETION_TOTAL_MS; elapsed += 30) {
      const sprites = completionSceneFrame(animation, elapsed, 0, SEATS.map((_, index) => index)).sprites;
      const buddy = sprites.find((sprite) => sprite.seatIndex === SELF_SEAT)!;
      for (const other of SEATS.slice(1)) {
        const distance = Math.hypot(buddy.x + 42 - other.x - 14 * other.pixelSize, buddy.groundY! - other.groundY);
        expect(distance).toBeGreaterThan(35);
      }
      const depths = sprites.map((sprite) => sprite.groundY ?? 246);
      expect(depths).toEqual([...depths].sort((a, b) => a - b));
    }
  });

});
