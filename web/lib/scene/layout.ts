import {
  BUDDY_CANVAS,
  getFireVisualAssetId,
  SCENE_PIXEL_SIZE as PX,
  VISUAL_ASSET_IDS,
  type VisualAssetId,
} from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

export const SCENE_SIZE = { width: 640, height: 330 } as const;
// 板を避けた範囲に、縦横比を保って火と相棒を配置する。
export function scenePlacement(width: number, height: number, availableWidth = width) {
  const scale = Math.min(availableWidth / SCENE_SIZE.width, height * 0.76 / SCENE_SIZE.height);
  // 足元の名前ボタン（44px）と、狭い窓でずらす前列の名前も下端に収める。
  const nameBottom = Math.max((FIRE_GROUND_Y + 2) * scale, (BACK_ROW_Y + 2) * scale + 48) + 44;
  return {
    scale,
    x: (availableWidth - SCENE_SIZE.width * scale) / 2,
    y: Math.min(height * 0.88 - SCENE_SIZE.height * scale, height - nameBottom),
  };
}

export const MAX_SEATS = 8;

const CENTER_X = SCENE_SIZE.width / 2;
// 手前の列と焚き火の地面の高さ（シーン上端からの距離）
export const FIRE_GROUND_Y = 300;
const BACK_ROW_Y = 235;

export const FIRE_LEFT = CENTER_X - 5 * PX;
const FIRE_CENTER_X = CENTER_X;
const STAND_TOP = FIRE_GROUND_Y - 7 * PX;
/** 煙が生まれる位置（炎の上端の中央） */
export const SMOKE_ORIGIN = { x: FIRE_LEFT + 5 * PX, y: STAND_TOP - 6 * PX } as const;
const BUDDY_WIDTH = BUDDY_CANVAS.width * PX;
// 椅子は相棒の座り位置（キャンバス上の 15, 11 ドット）に合わせて置く
const CHAIR_OFFSET_X = 15 * PX;
const CHAIR_WIDTH = 9 * PX;

export const STARS = [
  { x: 62, y: 38 },
  { x: 180, y: 90 },
  { x: 420, y: 28 },
  { x: SCENE_SIZE.width - 75, y: 78 },
] as const;

export const GROUND_SHADOW = { x: CENTER_X, y: FIRE_GROUND_Y + 6, radiusX: 300, radiusY: 22 } as const;

const GLOW: Record<FireState, { radius: number; opacity: number }> = {
  ember: { radius: 60, opacity: 0.32 },
  weak: { radius: 85, opacity: 0.4 },
  normal: { radius: 115, opacity: 0.48 },
  strong: { radius: 150, opacity: 0.56 },
};

export interface Seat {
  x: number;
  groundY: number;
  // 左側の席は、焚き火の方を向くよう左右反転する
  flip: boolean;
}

const RIGHT_SIDE = [
  { x: FIRE_LEFT + 14 * PX, groundY: FIRE_GROUND_Y },
  { x: FIRE_LEFT + 48 * PX, groundY: FIRE_GROUND_Y },
  { x: FIRE_LEFT + 22 * PX, groundY: BACK_ROW_Y },
  { x: FIRE_LEFT + 56 * PX, groundY: BACK_ROW_Y },
];

function mirrorX(x: number) {
  return 2 * CENTER_X - x - BUDDY_WIDTH;
}

// 配列の順に席を埋める。先頭は自分の席で、薪をくべる演出の起点になる
export const SEATS: readonly Seat[] = RIGHT_SIDE.flatMap((seat) => [
  { ...seat, flip: false },
  { x: mirrorX(seat.x), groundY: seat.groundY, flip: true },
]);

export const SELF_SEAT = 0;

export function seatBuddyTop(seat: Seat) {
  // キャンバス最下段は空行なので1ドット下げて足元を地面に合わせる
  return seat.groundY - (BUDDY_CANVAS.height - 1) * PX;
}

// 名前の表示位置。Canvas の外の HTML で重ねるため、シーンに対する割合で返す
export function seatNamePosition(seat: Seat) {
  return {
    left: ((seat.x + BUDDY_WIDTH / 2) / SCENE_SIZE.width) * 100,
    top: ((seat.groundY + 2) / SCENE_SIZE.height) * 100,
  };
}

// 狭い窓でも前後の列の44pxの名前ボタンが重ならないようにする。
export function sceneNamePosition(seat: Seat, placement: ReturnType<typeof scenePlacement>) {
  const position = seatNamePosition(seat);
  const backNameY = placement.y + (BACK_ROW_Y + 2) * placement.scale;
  return {
    left: placement.x + position.left / 100 * SCENE_SIZE.width * placement.scale,
    top: seat.groundY === FIRE_GROUND_Y
      ? Math.max(placement.y + position.top / 100 * SCENE_SIZE.height * placement.scale, backNameY + 48)
      : backNameY,
    width: Math.max(44, SCENE_SIZE.width * placement.scale * 0.15),
  };
}

export interface SpriteDraw {
  assetId: VisualAssetId;
  seatIndex?: number;
  frameIndex: number;
  x: number;
  y: number;
  opacity?: number;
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
    x: seat.flip ? seat.x + BUDDY_WIDTH - CHAIR_OFFSET_X - CHAIR_WIDTH : seat.x + CHAIR_OFFSET_X,
    y: seat.groundY - 14 * PX,
    flip: seat.flip,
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
    },
  ];
}

export function fireSprites(fireState: FireState, tick: number): SpriteDraw[] {
  return [
    { assetId: VISUAL_ASSET_IDS.fireStand, frameIndex: 0, x: FIRE_LEFT, y: STAND_TOP },
    // 炎スプライトは9段で下揃えのため、台の上端に乗る
    { assetId: getFireVisualAssetId(fireState), frameIndex: tick % 2, x: FIRE_LEFT, y: STAND_TOP - 9 * PX },
  ];
}

export function fireGlow(fireState: FireState) {
  return { x: FIRE_CENTER_X, y: STAND_TOP - 4 * PX, ...GLOW[fireState] };
}

// 奥の列 → 焚き火 → 手前の列 の順に描く。席の番号順に左右を交互に埋める
export function idleSceneFrame({ fireState, tick, blinking, occupiedSeats }: IdleState): SceneFrame {
  const seatsIn = (row: number) =>
    occupiedSeats
      .filter((index) => SEATS[index].groundY === row)
      .flatMap((index) => seatSprites(index, tick, blinking));

  return {
    glow: fireGlow(fireState),
    sprites: [...seatsIn(BACK_ROW_Y), ...fireSprites(fireState, tick), ...seatsIn(FIRE_GROUND_Y)],
  };
}
