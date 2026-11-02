import { describe, expect, it } from "vitest";
import { idleSceneFrame, MAX_SEATS, SCENE_SIZE, scenePlacement, sceneNamePosition, seatBuddyTop, SEATS, SELF_SEAT } from "@/lib/scene/layout";
import { assignSeats } from "@/lib/scene/seating";
import { PIXEL_SPRITES, SCENE_PIXEL_SIZE, VISUAL_ASSET_IDS } from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

const STATES: FireState[] = ["ember", "weak", "normal", "strong"];
const ALL_SEATS = SEATS.map((_, index) => index);

describe("席の配置", () => {
  it("席は最大8人分ある", () => {
    expect(SEATS).toHaveLength(MAX_SEATS);
  });

  it("全員分のスプライトがシーン内に収まり、ドットが整数位置に乗る", () => {
    for (const fireState of STATES) {
      for (const sprite of idleSceneFrame({ fireState, tick: 0, blinking: false, occupiedSeats: ALL_SEATS }).sprites) {
        const frame = PIXEL_SPRITES[sprite.assetId].frames[0];
        const width = Math.max(...frame.map((row) => row.length)) * SCENE_PIXEL_SIZE;
        expect(sprite.x, sprite.assetId).toBeGreaterThanOrEqual(0);
        expect(sprite.y, sprite.assetId).toBeGreaterThanOrEqual(0);
        expect(sprite.x + width, sprite.assetId).toBeLessThanOrEqual(SCENE_SIZE.width);
        expect(sprite.y + frame.length * SCENE_PIXEL_SIZE, sprite.assetId).toBeLessThanOrEqual(SCENE_SIZE.height);
        expect(Number.isInteger(sprite.x)).toBe(true);
      }
    }
  });

  it("同じ列の相棒どうしは重ならない", () => {
    const buddyWidth = 28 * SCENE_PIXEL_SIZE;
    SEATS.forEach((a, i) => {
      SEATS.forEach((b, j) => {
        if (i >= j || a.groundY !== b.groundY) return;
        expect(Math.abs(a.x - b.x), `${i}-${j}`).toBeGreaterThanOrEqual(buddyWidth);
      });
    });
  });

  it("左側の席は焚き火の方を向くよう反転する", () => {
    const center = SCENE_SIZE.width / 2;
    for (const seat of SEATS) {
      expect(seat.flip).toBe(seat.x < center);
    }
  });

  it("奥の列は焚き火より先に、手前の列は後に描く", () => {
    const frame = idleSceneFrame({ fireState: "normal", tick: 0, blinking: false, occupiedSeats: ALL_SEATS });
    const ids = frame.sprites.map((s) => s.assetId);
    const standIndex = ids.indexOf(VISUAL_ASSET_IDS.fireStand);
    const backTop = seatBuddyTop(SEATS[4]);
    const frontTop = seatBuddyTop(SEATS[SELF_SEAT]);
    const buddies = frame.sprites.map((s, i) => ({ s, i })).filter(({ s }) => s.assetId === VISUAL_ASSET_IDS.buddyIdle);
    expect(buddies.filter(({ s }) => s.y === backTop).every(({ i }) => i < standIndex)).toBe(true);
    expect(buddies.filter(({ s }) => s.y === frontTop).every(({ i }) => i > standIndex)).toBe(true);
  });

  it("相棒は椅子の上に描く", () => {
    const ids = idleSceneFrame({ fireState: "normal", tick: 0, blinking: false, occupiedSeats: [SELF_SEAT] }).sprites.map((s) => s.assetId);
    expect(ids.indexOf(VISUAL_ASSET_IDS.chair)).toBeLessThan(ids.indexOf(VISUAL_ASSET_IDS.buddyIdle));
  });

  it("誰もいなければ焚き火だけ", () => {
    const ids = idleSceneFrame({ fireState: "ember", tick: 0, blinking: false, occupiedSeats: [] }).sprites.map((s) => s.assetId);
    expect(ids).toEqual([VISUAL_ASSET_IDS.fireStand, VISUAL_ASSET_IDS.fireEmber]);
  });
});

describe("席の割り当て", () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `user-${i}`);

  it("自分はいつも決まった席に座る", () => {
    const { seated } = assignSeats(["z", "me", "a"], "me");
    expect(seated.find((p) => p.userId === "me")?.seat).toBe(SELF_SEAT);
  });

  it("作業していなければ自分の席は空く", () => {
    const { seated } = assignSeats(["a"], "me");
    expect(seated.map((p) => p.userId)).toEqual(["a"]);
    expect(seated[0].seat).not.toBe(SELF_SEAT);
  });

  it("同じ席に2人座らない", () => {
    const { seated } = assignSeats(["me", ...ids(6)], "me");
    expect(new Set(seated.map((p) => p.seat)).size).toBe(seated.length);
  });

  it("受け取る順番が変わっても席は同じ", () => {
    const seatOf = (order: string[]) => assignSeats(order, "me").seated.find((p) => p.userId === "b")?.seat;
    expect(seatOf(["a", "b", "c"])).toBe(seatOf(["c", "b", "a"]));
  });

  it("8人を超えた分は「ほか○人」に回る。自分は必ず席に残る", () => {
    const result = assignSeats(["me", ...ids(10)], "me");
    expect(result.seated).toHaveLength(MAX_SEATS);
    expect(result.seated.some((p) => p.userId === "me")).toBe(true);
    expect(result.overflowCount).toBe(3);
  });
});


describe("窓に合わせた場面の配置", () => {
  it.each([
    { width: 1280, height: 800, availableWidth: 832 },
    { width: 375, height: 424, availableWidth: 375 },
    { width: 320, height: 340, availableWidth: 320 },
  ])("$width × $height で火と全員の相棒が板の手前に収まる", ({ width, height, availableWidth }) => {
    const placement = scenePlacement(width, height, availableWidth);
    for (const sprite of idleSceneFrame({ fireState: "strong", tick: 0, blinking: false, occupiedSeats: ALL_SEATS }).sprites) {
      const frame = PIXEL_SPRITES[sprite.assetId].frames[0];
      const spriteWidth = Math.max(...frame.map((row) => row.length)) * SCENE_PIXEL_SIZE;
      expect(placement.x + sprite.x * placement.scale).toBeGreaterThanOrEqual(0);
      expect(placement.x + (sprite.x + spriteWidth) * placement.scale).toBeLessThanOrEqual(availableWidth);
      expect(placement.y + sprite.y * placement.scale).toBeGreaterThanOrEqual(0);
      expect(placement.y + (sprite.y + frame.length * SCENE_PIXEL_SIZE) * placement.scale).toBeLessThanOrEqual(height);
    }
    const names = SEATS.map((seat) => sceneNamePosition(seat, placement));
    names.forEach((name, index) => {
      expect(name.left - name.width / 2).toBeGreaterThanOrEqual(0);
      expect(name.left + name.width / 2).toBeLessThanOrEqual(availableWidth);
      expect(name.top + 44).toBeLessThanOrEqual(height);
      // 名前の中心は相棒の足元の中心に合わせる。
      expect(name.left).toBeCloseTo(placement.x + (SEATS[index].x + 42) * placement.scale);
      names.slice(index + 1).forEach((other) => {
        const separateX = Math.abs(name.left - other.left) >= (name.width + other.width) / 2;
        const separateY = Math.abs(name.top - other.top) >= 44;
        expect(separateX || separateY).toBe(true);
      });
    });
  });
});
