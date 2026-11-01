import {
  BUDDY_CANVAS,
  getFireVisualAssetId,
  SCENE_PIXEL_SIZE,
  VISUAL_ASSET_IDS,
  type VisualAssetId,
} from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

const PX = SCENE_PIXEL_SIZE;

export const SCENE_SIZE = { width: 390, height: 300 } as const;

const CENTER_X = SCENE_SIZE.width / 2;
// 地面の高さ（シーン上端からの距離）。焚き火台・椅子・相棒の足元をここに揃える
const GROUND_Y = 240;
export const PX_GROUND_Y = GROUND_Y;

const FIRE_LEFT = CENTER_X - 21 * PX;
const FIRE_CENTER_X = FIRE_LEFT + 5 * PX;
export const fireCenterX = () => FIRE_CENTER_X;
const STAND_TOP = GROUND_Y - 7 * PX;
const BUDDY_LEFT = CENTER_X - 7 * PX;

export const STARS = [
  { x: 62, y: 38 },
  { x: SCENE_SIZE.width - 75, y: 78 },
  { x: 118, y: 118 },
] as const;

export const GROUND_SHADOW = { x: CENTER_X, y: GROUND_Y + 6, radiusX: 150, radiusY: 21 } as const;

const GLOW: Record<FireState, { radius: number; opacity: number }> = {
  ember: { radius: 55, opacity: 0.32 },
  weak: { radius: 70, opacity: 0.4 },
  normal: { radius: 85, opacity: 0.48 },
  strong: { radius: 100, opacity: 0.56 },
};

export interface SpriteDraw {
  assetId: VisualAssetId;
  frameIndex: number;
  x: number;
  y: number;
  opacity?: number;
}

export interface SceneFrame {
  glow: { x: number; y: number; radius: number; opacity: number };
  sprites: SpriteDraw[];
}

// 待機中の相棒は火の状態でポーズを変える。作業7で演出のポーズを足す
export function idleBuddyAsset(fireState: FireState): VisualAssetId {
  if (fireState === "ember") return VISUAL_ASSET_IDS.buddySleep;
  if (fireState === "weak") return VISUAL_ASSET_IDS.buddyWatch;
  return VISUAL_ASSET_IDS.buddyIdle;
}

export interface IdleState {
  fireState: FireState;
  // 待機アニメーションの進行。炎の揺れと、寝息の切り替えに使う
  tick: number;
  blinking: boolean;
}

export function idleSceneFrame({ fireState, tick, blinking }: IdleState): SceneFrame {
  const buddyAsset = idleBuddyAsset(fireState);
  const buddyFrame = buddyAsset === VISUAL_ASSET_IDS.buddySleep ? tick % 2 : Number(blinking);

  return {
    glow: { x: FIRE_CENTER_X, y: STAND_TOP - 4 * PX, ...GLOW[fireState] },
    // 配列の順が描画の順。椅子は相棒の後ろ
    sprites: [
      { assetId: VISUAL_ASSET_IDS.fireStand, frameIndex: 0, x: FIRE_LEFT, y: STAND_TOP },
      // 炎スプライトは9段で下揃えのため、台の上端に乗る
      { assetId: getFireVisualAssetId(fireState), frameIndex: tick % 2, x: FIRE_LEFT, y: STAND_TOP - 9 * PX },
      { assetId: VISUAL_ASSET_IDS.chair, frameIndex: 0, x: BUDDY_LEFT + 15 * PX, y: GROUND_Y - 14 * PX },
      {
        assetId: buddyAsset,
        frameIndex: buddyFrame,
        x: BUDDY_LEFT,
        // キャンバス最下段は空行なので1ドット下げて足元を地面に合わせる
        y: GROUND_Y - (BUDDY_CANVAS.height - 1) * PX,
      },
    ],
  };
}
