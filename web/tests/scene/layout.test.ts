import { describe, expect, it } from "vitest";
import { FIRE_GROUND_Y, idleSceneFrame, MAX_SEATS, SCENE_SIZE, SEAT_ORDER, scenePlacement, sceneNamePosition, visibleSceneNames, SEATS, SELF_SEAT } from "@/lib/scene/layout";
import { assignSeats } from "@/lib/scene/seating";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "@/lib/scene/sprites";

const ALL_SEATS = SEATS.map((_, index) => index);

describe("決定した円形の席", () => {
  it("8・14・22席を広げた輪に、輪ごとの大きさと色で置く", () => {
    expect(MAX_SEATS).toBe(44);
    let start = 0;
    for (const [ring, count, rx, ry, gap, pixelSize, shade] of [[0, 8, 175, 72, 0.6, 3, 0], [1, 14, 252, 118, 0.42, 2, 0.25], [2, 22, 304, 168, 0.3, 1, 0.45]]) {
      for (let i = 0; i < count; i++) {
        const angle = gap + (Math.PI * 2 - gap * 2) * i / (count - 1);
        expect(SEATS[start + i]).toEqual({ ring, x: Math.round(320 + Math.sin(angle) * rx - 14 * pixelSize), groundY: Math.round(250 + Math.cos(angle) * ry), flip: Math.sin(angle) < 0, pixelSize, shade });
      }
      start += count;
    }
    expect(SEATS).toHaveLength(44);
    expect(SEATS[SELF_SEAT].x).toBeGreaterThan(320);
    expect(SEATS[SELF_SEAT].groundY).toBeGreaterThan(250);
  });

  it("全員と火を足元の高さで描き、相棒を椅子の上に描く", () => {
    const sprites = idleSceneFrame({ fireState: "normal", tick: 0, blinking: false, occupiedSeats: ALL_SEATS }).sprites;
    const depths = sprites.map((s) => s.groundY!);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    const fireIndex = sprites.findIndex((s) => s.assetId === VISUAL_ASSET_IDS.fireStand);
    expect(depths[fireIndex]).toBe(FIRE_GROUND_Y - 4);
    for (let i = 0; i < sprites.length; i++) {
      if (sprites[i].assetId === VISUAL_ASSET_IDS.buddyIdle) expect(sprites[i - 1].assetId).toBe(VISUAL_ASSET_IDS.chair);
    }
  });

  it("誰もいなければ火だけを描く", () => {
    expect(idleSceneFrame({ fireState: "ember", tick: 0, blinking: false, occupiedSeats: [] }).sprites.map((s) => s.assetId)).toEqual([VISUAL_ASSET_IDS.fireStand, VISUAL_ASSET_IDS.fireEmber]);
  });
});

describe("席を埋める順番", () => {
  it("自分を固定し、ID順に内側の手前の左右から交互に埋め、余った人を数える", () => {
    const users = Array.from({ length: 50 }, (_, i) => `user-${String(i).padStart(2, "0")}`);
    const result = assignSeats(["me", ...users], "me");
    expect(result.seated).toHaveLength(44);
    expect(result.seated[0]).toEqual({ userId: "me", seat: 0 });
    expect(result.seated.slice(1).map((p) => p.seat)).toEqual(SEAT_ORDER.slice(1));
    // 内側の輪は右手前（自分）→ 左手前 → 右 → 左…の順
    expect(SEAT_ORDER.slice(0, 8)).toEqual([0, 7, 1, 6, 2, 5, 3, 4]);
    expect(result.overflowCount).toBe(7);
    expect(assignSeats([...users].reverse().concat("me"), "me")).toEqual(result);
  });
  it("自分が休んでも予約席に他人を入れず、末尾の退席で他の席を変えない", () => {
    expect(assignSeats(["b", "a"], "me").seated).toEqual([{ userId: "a", seat: 7 }, { userId: "b", seat: 1 }]);
    expect(assignSeats(["a"], "me").seated).toEqual([{ userId: "a", seat: 7 }]);
  });
});

it.each([[1280, 800, 832], [375, 812, 375], [375, 340, 375], [768, 1024, 768], [768, 460, 768], [320, 260, 320], [2400, 400, 1952]])("%i×%iで場面と足元の名前が収まる", (width, height, availableWidth) => {
  const p = scenePlacement(width, height, availableWidth);
  const sprites = idleSceneFrame({ fireState: "strong", tick: 0, blinking: false, occupiedSeats: ALL_SEATS }).sprites;
  for (const sprite of sprites) {
    const rows = PIXEL_SPRITES[sprite.assetId].frames[0];
    const px = sprite.pixelSize ?? 3;
    expect(p.x + sprite.x * p.scale).toBeGreaterThanOrEqual(0);
    expect(p.x + (sprite.x + rows[0].length * px) * p.scale).toBeLessThanOrEqual(width);
    expect(p.y + sprite.y * p.scale).toBeGreaterThanOrEqual(0);
    expect(p.y + (sprite.y + rows.length * px) * p.scale).toBeLessThanOrEqual(height);
  }
  const visible = visibleSceneNames([0, 1, 2, 3, 4, 5, 6, 7], p, SELF_SEAT);
  expect(visible).toContain(SELF_SEAT);
  const names = visible.map((index) => sceneNamePosition(SEATS[index], p));
  names.forEach((name, i) => {
    expect(name.left - name.width / 2).toBeGreaterThanOrEqual(0);
    expect(name.left + name.width / 2).toBeLessThanOrEqual(availableWidth);
    expect(name.top + name.height).toBeLessThanOrEqual(height);
    expect(name.top).toBeCloseTo(p.y + (SEATS[visible[i]].groundY + 2) * p.scale);
    names.slice(i + 1).forEach((other) => expect(Math.abs(name.left - other.left) >= (name.width + other.width) / 2 + 2 || Math.abs(name.top - other.top) >= name.height + 2).toBe(true));
  });
  expect(p.x + SCENE_SIZE.width * p.scale).toBeLessThanOrEqual(width);
});

it("狭い窓では奥から隠し、自分を残す", () => {
  const p = scenePlacement(180, 200);
  const visible = visibleSceneNames([0, 1, 2, 3, 4, 5, 6, 7], p, SELF_SEAT);
  expect(visible[0]).toBe(SELF_SEAT);
  expect(visible.length).toBeLessThan(8);
  for (const index of ALL_SEATS.slice(0, 8).filter((seat) => !visible.includes(seat))) {
    const name = sceneNamePosition(SEATS[index], p);
    expect(visible.some((other) => {
      const box = sceneNamePosition(SEATS[other], p);
      return (other === SELF_SEAT || SEATS[other].groundY >= SEATS[index].groundY) && Math.abs(name.left - box.left) < (name.width + box.width) / 2 + 2 && Math.abs(name.top - box.top) < 22;
    })).toBe(true);
  }
});

it("PCでは外側まで広く使い、内側の輪と火は板の手前に収める", () => {
  const p = scenePlacement(1280, 800, 832);
  expect(p.scale).toBeGreaterThan(1.4);
  for (const seat of SEATS.slice(0, 8)) {
    expect(p.x + (seat.x + 28 * seat.pixelSize) * p.scale).toBeLessThan(832);
  }
});
