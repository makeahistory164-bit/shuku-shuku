import type { FireState } from "@/lib/tasks";
import { SCENE_PIXEL_SIZE as PX } from "@/lib/scene/sprites";

export interface SmokePuff {
  x: number;
  y: number;
  /** 一辺のドット数 */
  dots: number;
  opacity: number;
}

// 火が大きいほど、煙は高く濃く上がる（狼煙）
const SMOKE: Record<FireState, { count: number; rise: number; opacity: number }> = {
  ember: { count: 4, rise: 70, opacity: 0.5 },
  weak: { count: 8, rise: 150, opacity: 0.7 },
  normal: { count: 12, rise: 220, opacity: 0.85 },
  strong: { count: 16, rise: 320, opacity: 1 },
};
const CYCLE_MS = 6000;
const FADE_IN = 0.15;
export const SMOKE_FRAME_MS = 100;

function snap(value: number) {
  return Math.round(value / PX) * PX;
}

/** 炎の上端の中央を起点に、その時刻の煙の玉を返す */
export function smokePuffs(fireState: FireState, elapsedMs: number, origin: { x: number; y: number }): SmokePuff[] {
  const { count, rise, opacity } = SMOKE[fireState];
  return Array.from({ length: count }, (_, index) => {
    const progress = (elapsedMs / CYCLE_MS + index / count) % 1;
    // 玉を重ねて、上るほどふくらませる
    const dots = Math.round(4 + 10 * progress);
    const drift = Math.sin(progress * Math.PI * 2 + index * 1.7) * 3 * PX + progress * 10 * PX;
    const fade = progress < FADE_IN ? progress / FADE_IN : (1 - progress) / (1 - FADE_IN);
    return {
      x: snap(origin.x + drift - (dots * PX) / 2),
      y: snap(origin.y - progress * rise - (dots * PX) / 2),
      dots,
      opacity: opacity * fade,
    };
  });
}
