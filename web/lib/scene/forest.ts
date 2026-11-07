import { timeOfDay, type TimeOfDay } from "../timeOfDay";
import { scenePlacement } from "./layout";

export const FOREST_PALETTES = {
  day: {
    skyTop: "#9cb6cc", skyBottom: "#cfdcd0", canopy: "#3f5a3a", canopyLight: "#5a7548",
    far: "#71806f", mid: "#4f5c45", near: "#3b3027", nearLight: "#54432f",
    floor: "#6e5838", floorDark: "#5c4930", moss: "#6f8a4a", mossDark: "#55703a",
    tent: "#a07f4f", tentShade: "#7e6340", tentDark: "#4a3a28",
  },
  dusk: {
    skyTop: "#5b4a66", skyBottom: "#d88a62", canopy: "#2f3329", canopyLight: "#45452f",
    far: "#5e4c52", mid: "#3e3438", near: "#2a2120", nearLight: "#3d2f28",
    floor: "#5a4232", floorDark: "#4a3629", moss: "#4f5a35", mossDark: "#3d472a",
    tent: "#8a6448", tentShade: "#6c4d37", tentDark: "#3a2a20",
  },
  night: {
    skyTop: "#0f1016", skyBottom: "#181c26", canopy: "#121712", canopyLight: "#18201a",
    far: "#1b221f", mid: "#141a16", near: "#100d0c", nearLight: "#1d1714",
    floor: "#2a221c", floorDark: "#211a15", moss: "#1f2a1c", mossDark: "#182116",
    tent: "#4e3d2c", tentShade: "#3a2d21", tentDark: "#1c1510",
  },
};

export function forestPalette(time: TimeOfDay) {
  const { day, dusk, night } = FOREST_PALETTES;
  const result: Record<string, string> = {};
  for (const key of Object.keys(night) as (keyof typeof night)[]) {
    const rgb = [1, 3, 5].map((offset) => {
      const channel = (color: string) => parseInt(color.slice(offset, offset + 2), 16);
      return Math.round(channel(night[key]) * (1 - time.forestDay - time.forestDusk)
        + channel(day[key]) * time.forestDay + channel(dusk[key]) * time.forestDusk);
    });
    result[key] = `rgb(${rgb.join(",")})`;
  }
  return result;
}

export function forestBounds(view: { width: number; height: number }, placement: ReturnType<typeof scenePlacement>) {
  return {
    left: Math.floor(-placement.x / placement.scale / 3),
    right: Math.ceil((view.width - placement.x) / placement.scale / 3),
    top: Math.floor(-placement.y / placement.scale / 3),
    bottom: Math.ceil((view.height - placement.y) / placement.scale / 3),
  };
}

// 1ブロック = 1ピクセルで描く。拡大は forestImage でまとめて行い、ブロックのすき間を出さない
export function drawForest(context: CanvasRenderingContext2D, bounds: ReturnType<typeof forestBounds>, time: TimeOfDay) {
  const pal = forestPalette(time);
  const PX = 1;
  const { left, right, top, bottom } = bounds;
  const block = (x: number, y: number, color: string) => {
    context.fillStyle = color;
    context.fillRect(x * PX, y * PX, PX, PX);
  };
  const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const cx = 320 / 3, cy = 680 / 3, radius = 610 / 3;
  const high = pal.skyTop.match(/\d+/g)!.map(Number);
  const low = pal.skyBottom.match(/\d+/g)!.map(Number);
  for (let by = top; by < bottom; by++) {
    const fraction = Math.max(0, Math.min(1, Math.floor(by * 3 / 260 * 5) / 5));
    context.fillStyle = `rgb(${high.map((v, i) => Math.round(v + (low[i] - v) * fraction)).join(",")})`;
    context.fillRect(left, by, right - left, 1);
    for (let bx = left; bx < right; bx++) {
      const distance = Math.hypot(bx - cx, by - cy);
      if (distance < radius) block(bx, by, hash(bx, by) < 0.08 ? pal.floorDark : pal.floor);
      else if (distance < radius + 1) block(bx, by, pal.moss);
    }
  }
  const tree = (angle: number, length: number, width: number, color: string) => {
    for (let t = 0; t < length; t += 2 / 3) {
      const r = radius + t;
      for (let k = -width; k <= width; k++) {
        block(Math.floor(cx + Math.sin(angle) * r + Math.cos(angle) * k), Math.floor(cy - Math.cos(angle) * r + Math.sin(angle) * k), color);
      }
    }
    for (let i = 0; i < 26; i++) {
      const r = radius + length - 10 + hash(angle * 99, i) * 40 / 3;
      const spread = (hash(i, angle * 7) - 0.5) * 0.08;
      const x = Math.floor(cx + Math.sin(angle + spread) * r);
      const y = Math.floor(cy - Math.cos(angle + spread) * r);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) block(x + a, y + b, pal.canopy);
    }
  };
  // 視界が広い窓でも外側へ木を延ばす。
  for (let i = -63; i <= 63; i++) tree(i * 0.05 + 0.01, (110 + hash(i, 3) * 40) / 3, 1, pal.far);
  for (let i = -31; i <= 31; i++) tree(i * 0.1 + 0.03, (130 + hash(i, 4) * 40) / 3, 2, pal.mid);
  context.fillStyle = `rgba(241,229,181,${0.7 * time.stars})`;
  [[60, 20], [200, 40], [470, 25], [590, 60]].forEach(([x, y]) => context.fillRect(Math.floor(x / 3), Math.floor(y / 3), 1, 1));

}

// 表示中のキャンバスごとに最後の1枚だけを保持する。
const backgrounds = new WeakMap<HTMLCanvasElement, { key: string; image: HTMLCanvasElement }>();
export function forestImage(canvas: HTMLCanvasElement, view: { width: number; height: number; availableWidth: number }, ratio: number, time = timeOfDay(0, 0), placed = true) {
  const placement = placed ? scenePlacement(view.width, view.height, view.availableWidth) : { x: 0, y: 0, scale: 1, availableWidth: view.availableWidth };
  const key = JSON.stringify([view.width, view.height, view.availableWidth, ratio, time, placed]);
  const cached = backgrounds.get(canvas);
  if (cached?.key === key) return cached.image;
  const bounds = forestBounds(view, placement);
  const blocks = document.createElement("canvas");
  blocks.width = bounds.right - bounds.left;
  blocks.height = bounds.bottom - bounds.top;
  const blockContext = blocks.getContext("2d")!;
  blockContext.translate(-bounds.left, -bounds.top);
  drawForest(blockContext, bounds, time);

  const image = document.createElement("canvas");
  image.width = Math.round(view.width * ratio);
  image.height = Math.round(view.height * ratio);
  const context = image.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  const size = 3 * placement.scale * ratio;
  context.drawImage(
    blocks,
    ratio * placement.x + bounds.left * size,
    ratio * placement.y + bounds.top * size,
    blocks.width * size,
    blocks.height * size,
  );
  backgrounds.set(canvas, { key, image });
  return image;
}
