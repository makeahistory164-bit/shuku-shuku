import {
  chairSprite,
  depthSort,
  FIRE_GROUND_Y,
  FIRE_LEFT,
  idleSceneFrame,
  SCENE_SIZE,
  seatBuddyTop,
  SEATS,
  SELF_SEAT,
  type SceneFrame,
  type SpriteDraw,
} from "@/lib/scene/layout";
import { SCENE_PIXEL_SIZE as PX, VISUAL_ASSET_IDS } from "@/lib/scene/sprites";
import type { FireState } from "@/lib/tasks";

// 要件の「3秒以内に完結」に収めつつ、歩く場面を長めに見せる
const PICKUP_MS = 300;
const WALK_MS = 900;
const FEED_MS = 600;
const FIRE_MS = 500;
const CELEBRATE_MS = 500;
const MOTION_FRAME_MS = 150;

export const WALK_AT = PICKUP_MS;
export const FEED_AT = WALK_AT + WALK_MS;
export const FIRE_AT = FEED_AT + FEED_MS;
const CELEBRATE_AT = FIRE_AT + FIRE_MS;
export const COMPLETION_TOTAL_MS = CELEBRATE_AT + CELEBRATE_MS;

// 自分の席から輪の内側を通り、焚き火台の右でかがむ
const BUDDY_PICKUP_X = 0;
const BUDDY_FEED_X = FIRE_LEFT + 8 * PX - SEATS[SELF_SEAT].x;
const WOOD_DROP_MS = 300;
const WOOD_DROP_X = -7 * PX;
const WOOD_DROP_Y = 3 * PX;
const CELEBRATE_HOP = 2 * PX;
const GLOW_BUMP = 1.5;
const BUDDY_CANVAS_HEIGHT = 26;

export interface CompletionAnimation {
  key: string;
  previousFireState: FireState;
  nextFireState: FireState;
  relit: boolean;
}

export type BuddyPhase = "pickup" | "walk" | "feed" | "fire" | "celebrate";

export function phaseAt(elapsed: number): BuddyPhase {
  if (elapsed < WALK_AT) return "pickup";
  if (elapsed < FEED_AT) return "walk";
  if (elapsed < FIRE_AT) return "feed";
  if (elapsed < CELEBRATE_AT) return "fire";
  return "celebrate";
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function lerp(from: number, to: number, progress: number) {
  return from + (to - from) * clamp01(progress);
}

// ドットの粒がずれないよう、基準位置からの差を1ドット単位に揃える
function snap(value: number) {
  return Math.round(value / PX) * PX;
}

export function fireStateAt(animation: CompletionAnimation, elapsed: number): FireState {
  return elapsed < FIRE_AT ? animation.previousFireState : animation.nextFireState;
}

export function completionSceneFrame(
  animation: CompletionAnimation,
  elapsed: number,
  tick: number,
  occupiedSeats: readonly number[],
): SceneFrame {
  const fireState = fireStateAt(animation, elapsed);
  // 自分の相棒は演出で動かすので、席からは外す。椅子は残すために別に描く
  const others = occupiedSeats.filter((index) => index !== SELF_SEAT);
  const idle = idleSceneFrame({ fireState, tick, blinking: false, occupiedSeats: others });
  const selfSeat = SEATS[SELF_SEAT];
  const seat = { x: selfSeat.x, y: seatBuddyTop(selfSeat) };
  const phase = phaseAt(elapsed);
  const motionFrame = Math.floor(elapsed / MOTION_FRAME_MS) % 2;

  const buddy: SpriteDraw = { seatIndex: SELF_SEAT, assetId: VISUAL_ASSET_IDS.buddyIdle, frameIndex: 0, x: seat.x, y: seat.y };
  let woodX: number | null = null;
  let woodY = 0;

  if (phase === "pickup" || phase === "walk") {
    buddy.assetId = phase === "walk" ? VISUAL_ASSET_IDS.buddyWalk : VISUAL_ASSET_IDS.buddyCarryMedium;
    buddy.frameIndex = phase === "walk" ? motionFrame : 0;
    const progress = clamp01((elapsed - WALK_AT) / WALK_MS);
    buddy.x = seat.x + snap(lerp(BUDDY_PICKUP_X, BUDDY_FEED_X, progress));
    buddy.y = seat.y + snap(lerp(0, FIRE_GROUND_Y - selfSeat.groundY, progress * progress));
    woodX = buddy.x;
    // 手の上に乗せる（キャンバス下端から10ドット）
    woodY = buddy.y + (BUDDY_CANVAS_HEIGHT - 10 - 5) * PX;
  } else if (phase === "feed") {
    buddy.assetId = VISUAL_ASSET_IDS.buddyFeed;
    buddy.x = seat.x + BUDDY_FEED_X;
    buddy.y = seat.y + FIRE_GROUND_Y - selfSeat.groundY;
    const dropElapsed = elapsed - FEED_AT;
    if (dropElapsed < WOOD_DROP_MS) {
      const progress = dropElapsed / WOOD_DROP_MS;
      woodX = buddy.x + PX + snap(lerp(0, WOOD_DROP_X, progress));
      woodY = buddy.y + (BUDDY_CANVAS_HEIGHT - 11 - 5) * PX + snap(lerp(0, WOOD_DROP_Y, progress));
    }
  } else if (phase === "fire") {
    const progress = 1 - clamp01((elapsed - FIRE_AT) / FIRE_MS);
    buddy.assetId = VISUAL_ASSET_IDS.buddyWalk;
    buddy.frameIndex = motionFrame;
    buddy.flip = true;
    buddy.x = seat.x + snap(lerp(0, BUDDY_FEED_X, progress));
    buddy.y = seat.y + snap(lerp(0, FIRE_GROUND_Y - selfSeat.groundY, progress * progress));
  } else {
    buddy.assetId = VISUAL_ASSET_IDS.buddyCelebrate;
    buddy.frameIndex = motionFrame;
    const progress = (elapsed - CELEBRATE_AT) / CELEBRATE_MS;
    buddy.y = seat.y - snap(CELEBRATE_HOP * Math.sin(clamp01(progress) * Math.PI));
  }

  const selfChair = occupiedSeats.includes(SELF_SEAT) ? [chairSprite(selfSeat)] : [];
  buddy.groundY = buddy.y + 25 * PX;
  const sprites = [...idle.sprites, ...selfChair, buddy];
  if (woodX !== null) {
    sprites.push({ assetId: VISUAL_ASSET_IDS.woodMedium, frameIndex: 0, x: woodX, y: woodY, groundY: selfSeat.groundY + (buddy.y - seat.y) + 0.1 });
  }

  // 薪が火に入ってから炎が変わるまで、火の粉を上げる
  const sparkElapsed = elapsed - (FEED_AT + WOOD_DROP_MS);
  const sparkDuration = CELEBRATE_AT - (FEED_AT + WOOD_DROP_MS);
  if (sparkElapsed >= 0 && sparkElapsed < sparkDuration) {
    sprites.push({
      assetId: VISUAL_ASSET_IDS.sparks,
      frameIndex: 0,
      x: SCENE_SIZE.width / 2 - Math.round((9 * PX) / 2),
      y: FIRE_GROUND_Y - 24 * PX - snap(lerp(0, 4 * PX, sparkElapsed / sparkDuration)),
      opacity: 1 - sparkElapsed / sparkDuration,
    });
  }

  // 炎が変わる瞬間に光を大きくして、徐々に戻す
  const glowProgress = clamp01((elapsed - FIRE_AT) / (FIRE_MS + CELEBRATE_MS));
  const bump = elapsed >= FIRE_AT ? lerp(GLOW_BUMP, 1, glowProgress) : 1;

  return {
    glow: { ...idle.glow, radius: Math.min(idle.glow.radius * bump, SCENE_SIZE.width / 2) },
    sprites: depthSort(sprites),
  };
}
