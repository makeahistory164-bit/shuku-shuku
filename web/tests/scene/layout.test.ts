import { describe, expect, it } from "vitest";
import { idleBuddyAsset, idleSceneFrame, SCENE_SIZE } from "@/lib/scene/layout";
import { PIXEL_SPRITES, SCENE_PIXEL_SIZE, VISUAL_ASSET_IDS } from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

const STATES: FireState[] = ["ember", "weak", "normal", "strong"];

function spriteHeight(assetId: keyof typeof PIXEL_SPRITES) {
  return PIXEL_SPRITES[assetId].frames[0].length * SCENE_PIXEL_SIZE;
}

describe("待機中のシーン", () => {
  it("火の状態ごとに相棒のポーズを変える", () => {
    expect(idleBuddyAsset("ember")).toBe(VISUAL_ASSET_IDS.buddySleep);
    expect(idleBuddyAsset("weak")).toBe(VISUAL_ASSET_IDS.buddyWatch);
    expect(idleBuddyAsset("normal")).toBe(VISUAL_ASSET_IDS.buddyIdle);
    expect(idleBuddyAsset("strong")).toBe(VISUAL_ASSET_IDS.buddyIdle);
  });

  it("相棒は寝ていなければ、まばたきの間だけ目を閉じる", () => {
    const buddy = (blinking: boolean) =>
      idleSceneFrame({ fireState: "normal", tick: 1, blinking }).sprites.at(-1)!;
    expect(buddy(false).frameIndex).toBe(0);
    expect(buddy(true).frameIndex).toBe(1);
  });

  it("どの状態でも全スプライトがシーン内に収まり、ドットが整数位置に乗る", () => {
    for (const fireState of STATES) {
      for (const sprite of idleSceneFrame({ fireState, tick: 0, blinking: false }).sprites) {
        const frame = PIXEL_SPRITES[sprite.assetId].frames[0];
        const width = Math.max(...frame.map((row) => row.length)) * SCENE_PIXEL_SIZE;
        expect(sprite.x).toBeGreaterThanOrEqual(0);
        expect(sprite.y).toBeGreaterThanOrEqual(0);
        expect(sprite.x + width).toBeLessThanOrEqual(SCENE_SIZE.width);
        expect(sprite.y + spriteHeight(sprite.assetId)).toBeLessThanOrEqual(SCENE_SIZE.height);
        expect(Number.isInteger(sprite.x * 2)).toBe(true);
      }
    }
  });

  it("描画順は椅子の上に相棒", () => {
    const ids = idleSceneFrame({ fireState: "normal", tick: 0, blinking: false }).sprites.map((s) => s.assetId);
    expect(ids.indexOf(VISUAL_ASSET_IDS.chair)).toBeLessThan(ids.indexOf(VISUAL_ASSET_IDS.buddyIdle));
  });
});
