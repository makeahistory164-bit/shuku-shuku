import {
  BUDDY_CANVAS,
  getFireVisualAssetId,
  SCENE_PIXEL_SIZE as PX,
  VISUAL_ASSET_IDS,
  type VisualAssetId,
} from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

export const SCENE_SIZE = { width: 640, height: 440 } as const;
export const MAX_SEATS = 44;
export const INNER_SEATS = 8;

// 板の下に外側の森と席を広げても、内側の輪と火は板の左に収める。
export function scenePlacement(width: number, height: number, availableWidth = width) {
  const scale = Math.max(0.01, Math.min(width / 640, availableWidth / 560, Math.max(1, height - 32) / 440));
  return { scale, x: Math.max(0, (availableWidth - 640 * scale) / 2), y: Math.max(0, (height - 440 * scale) / 2), availableWidth };
}

const CENTER_X = 320;
export const FIRE_GROUND_Y = 250;
export const FIRE_LEFT = CENTER_X - 5 * PX;
const FIRE_CENTER_X = CENTER_X;
const STAND_TOP = FIRE_GROUND_Y - 7 * PX;
export const SMOKE_ORIGIN = { x: CENTER_X, y: STAND_TOP - 6 * PX } as const;

const GLOW: Record<FireState, { radius: number; opacity: number }> = {
  ember: { radius: 60, opacity: 0.32 },
  weak: { radius: 85, opacity: 0.4 },
  normal: { radius: 115, opacity: 0.48 },
  strong: { radius: 150, opacity: 0.56 },
};

export interface Seat {
  x: number;
  groundY: number;
  flip: boolean;
  pixelSize: number;
  shade: number;
  ring: number;
}

// 試作と同じ並べ方。相棒どうしが重なりすぎないよう、輪は試作より広げている。先頭は内側の右手前。
const RINGS = [
  [8, 175, 72, 0.6, 3, 0],
  [14, 252, 118, 0.42, 2, 0.25],
  [22, 304, 168, 0.3, 1, 0.45],
] as const;
export const SEATS: readonly Seat[] = RINGS.flatMap(([count, rx, ry, gap, pixelSize, shade], ring) =>
  Array.from({ length: count }, (_, i) => {
    const angle = gap + (Math.PI * 2 - gap * 2) * i / (count - 1);
    const center = CENTER_X + Math.sin(angle) * rx;
    return { x: Math.round(center - 14 * pixelSize), groundY: Math.round(FIRE_GROUND_Y + Math.cos(angle) * ry), flip: center < CENTER_X, pixelSize, shade, ring };
  }),
);
export const SELF_SEAT = 0;

// 席を埋める順番。内側の輪から、手前の左右を交互に埋めて奥へ進む（片側にかたよらないように）
export const SEAT_ORDER: readonly number[] = RINGS.flatMap(([count], ring) => {
  const start = RINGS.slice(0, ring).reduce((sum, [n]) => sum + n, 0);
  return Array.from({ length: count }, (_, i) => start + (i % 2 === 0 ? i / 2 : count - 1 - (i - 1) / 2));
});

export function seatBuddyTop(seat: Seat) {
  return seat.groundY - (BUDDY_CANVAS.height - 1) * seat.pixelSize;
}

// 名前は足元に固定し、文字の大きさは窓幅によらず保つ。
export function sceneNamePosition(seat: Seat, placement: ReturnType<typeof scenePlacement>) {
  return {
    left: placement.x + (seat.x + 14 * seat.pixelSize) * placement.scale,
    top: placement.y + (seat.groundY + 2) * placement.scale,
    width: Math.min(96, Math.max(72, 84 * placement.scale)),
    height: 20,
  };
}

// 自分、手前の順に場所を確保し、ぶつかる奥の名前を隠す。
export function visibleSceneNames(seats: readonly number[], placement: ReturnType<typeof scenePlacement>, selfSeat?: number) {
  const visible: number[] = [];
  const ordered = [...seats].sort((a, b) =>
    a === selfSeat ? -1 : b === selfSeat ? 1 : SEATS[b].groundY - SEATS[a].groundY);
  for (const index of ordered) {
    const name = sceneNamePosition(SEATS[index], placement);
    const fits = name.left - name.width / 2 >= 0 && name.left + name.width / 2 <= placement.availableWidth && name.top >= 0 && name.top + name.height <= placement.y + SCENE_SIZE.height * placement.scale + 16;
    if ((fits || index === selfSeat) && !visible.some((other) => {
      const box = sceneNamePosition(SEATS[other], placement);
      return Math.abs(name.left - box.left) < (name.width + box.width) / 2 + 2 && Math.abs(name.top - box.top) < name.height + 2;
    })) visible.push(index);
  }
  return visible;
}

export interface SpriteDraw {
  assetId: VisualAssetId;
  seatIndex?: number;
  frameIndex: number;
  x: number;
  y: number;
  opacity?: number;
  pixelSize?: number;
  shade?: number;
  groundY?: number;
  flip?: boolean;
}

export interface SceneFrame {
  glow: { x: number; y: number; radius: number; opacity: number };
  sprites: SpriteDraw[];
}

export interface IdleState {
  fireState: FireState;
  // 待機アニメーションの進行。炎の揺れと、まばたきの順番に使う
  tick: number;
  blinking: boolean;
  // 埋まっている席の番号
  occupiedSeats: readonly number[];
}

export function chairSprite(seat: Seat): SpriteDraw {
  return {
    assetId: VISUAL_ASSET_IDS.chair,
    frameIndex: 0,
    x: seat.flip ? seat.x + (28 - 15 - 9) * seat.pixelSize : seat.x + 15 * seat.pixelSize,
    y: seat.groundY - 14 * seat.pixelSize,
    flip: seat.flip,
    pixelSize: seat.pixelSize,
    shade: seat.shade,
    groundY: seat.groundY,
  };
}

function seatSprites(seatIndex: number, tick: number, blinking: boolean): SpriteDraw[] {
  const seat = SEATS[seatIndex];
  return [
    chairSprite(seat),
    {
      assetId: VISUAL_ASSET_IDS.buddyIdle,
      seatIndex,
      // 全員が同時にまばたきしないよう、順番をずらす
      frameIndex: blinking && (tick + seatIndex) % 3 === 0 ? 1 : 0,
      x: seat.x,
      y: seatBuddyTop(seat),
      flip: seat.flip,
      pixelSize: seat.pixelSize,
      shade: seat.shade,
      groundY: seat.groundY,
    },
  ];
}

export function fireSprites(fireState: FireState, tick: number): SpriteDraw[] {
  return [
    { assetId: VISUAL_ASSET_IDS.fireStand, frameIndex: 0, x: FIRE_LEFT, y: STAND_TOP, groundY: FIRE_GROUND_Y - 4 },
    // 炎スプライトは9段で下揃えのため、台の上端に乗る
    { assetId: getFireVisualAssetId(fireState), frameIndex: tick % 2, x: FIRE_LEFT, y: STAND_TOP - 9 * PX, groundY: FIRE_GROUND_Y - 4 },
  ];
}

export function fireGlow(fireState: FireState) {
  return { x: FIRE_CENTER_X, y: STAND_TOP - 4 * PX, ...GLOW[fireState] };
}

// 椅子と相棒を同じ足元で並べ、火もその順番に含める。
export function depthSort(sprites: SpriteDraw[]) {
  return sprites.sort((a, b) => (a.groundY ?? FIRE_GROUND_Y - 4) - (b.groundY ?? FIRE_GROUND_Y - 4));
}

export function idleSceneFrame({ fireState, tick, blinking, occupiedSeats }: IdleState): SceneFrame {
  return {
    glow: fireGlow(fireState),
    sprites: depthSort([...occupiedSeats.flatMap((index) => seatSprites(index, tick, blinking)), ...fireSprites(fireState, tick)]),
  };
}
