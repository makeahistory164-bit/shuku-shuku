import type { TimeOfDay } from "../timeOfDay";
import { SCENE_SIZE, scenePlacement, type SceneFrame } from "@/lib/scene/layout";
import { SCENE_PIXEL_SIZE, type VisualAssetId } from "@/lib/scene/sprites";
import type { SmokePuff } from "@/lib/scene/smoke";

import { buddySprite } from "./buddy";
import { buddyKind } from "../buddy";

import { forestPalette, forestImage } from "./forest";

// スプライトは1ドット1ピクセルの画像にしておき、描画時に拡大する
const spriteCache = new Map<string, HTMLCanvasElement>();

function spriteImage(assetId: VisualAssetId, frameIndex: number, kind?: string, shade = 0, forest = "rgb(20,26,22)"): HTMLCanvasElement {
  const asset = buddySprite(assetId, kind);
  const index = frameIndex % asset.frames.length;
  const key = `${buddyKind(kind)}:${assetId}:${index}:${shade}:${shade ? forest : ""}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const frame = asset.frames[index];
  const image = document.createElement("canvas");
  image.width = Math.max(...frame.map((row) => row.length));
  image.height = frame.length;
  const context = image.getContext("2d")!;
  const target = forest.match(/\d+/g)!.map(Number);
  frame.forEach((row, y) => {
    [...row].forEach((token, x) => {
      const color = asset.palette[token];
      if (!color || color === "transparent") return;
      context.fillStyle = shade ? `rgb(${[1, 3, 5].map((offset, i) => Math.round(parseInt(color.slice(offset, offset + 2), 16) * (1 - shade) + target[i] * shade)).join(",")})` : color;
      context.fillRect(x, y, 1, 1);
    });
  });
  if (spriteCache.size > 400) spriteCache.clear();
  spriteCache.set(key, image);
  return image;
}

export function renderScene(canvas: HTMLCanvasElement, scene: SceneFrame, viewport?: { width: number; height: number; availableWidth: number }, kinds: Readonly<Record<number, string>> = {}, time?: TimeOfDay, smoke: readonly SmokePuff[] = []) {
  const view = viewport ?? { ...SCENE_SIZE, availableWidth: SCENE_SIZE.width };
  if (view.width <= 0 || view.height <= 0 || view.availableWidth <= 0) return;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(view.width * ratio);
  const height = Math.round(view.height * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, view.width, view.height);
  context.imageSmoothingEnabled = false;
  context.drawImage(forestImage(canvas, view, ratio, time, !!viewport), 0, 0, view.width, view.height);
  if (viewport) {
    const placement = scenePlacement(view.width, view.height, view.availableWidth);
    context.translate(placement.x, placement.y);
    context.scale(placement.scale, placement.scale);
  }
  context.imageSmoothingEnabled = false;

  const { glow } = scene;
  const gradient = context.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.radius);
  gradient.addColorStop(0, `rgba(255, 170, 80, ${glow.opacity * (time?.glow ?? 1)})`);
  gradient.addColorStop(1, "rgba(255, 170, 80, 0)");
  context.fillStyle = gradient;
  context.fillRect(glow.x - glow.radius, glow.y - glow.radius, glow.radius * 2, glow.radius * 2);

  // 煙は炎と相棒の後ろに描く。玉が重なるので1つずつは薄くし、空が明るいと少し濃くする
  const smokeAlpha = 0.16 + 0.14 * (1 - (time?.stars ?? 1));
  const blob = (x: number, y: number, dots: number) => {
    const size = dots * SCENE_PIXEL_SIZE;
    // 大きな玉ほど角を多く欠いて丸く見せる
    const corner = Math.min(2, Math.floor(dots / 3)) * SCENE_PIXEL_SIZE;
    context.fillRect(x + corner, y, size - corner * 2, size);
    if (corner === 0) return;
    context.fillRect(x, y + corner, size, size - corner * 2);
    if (corner > SCENE_PIXEL_SIZE) {
      context.fillRect(x + SCENE_PIXEL_SIZE, y + SCENE_PIXEL_SIZE, size - SCENE_PIXEL_SIZE * 2, size - SCENE_PIXEL_SIZE * 2);
    }
  };
  smoke.forEach((puff) => {
    context.fillStyle = `rgba(214, 208, 200, ${puff.opacity * smokeAlpha})`;
    blob(puff.x, puff.y, puff.dots);
    // 両脇に小さな玉を添えて、もくもくとした形にする
    const side = Math.max(2, Math.round(puff.dots * 0.6));
    const offset = Math.round(puff.dots * 0.45) * SCENE_PIXEL_SIZE;
    const lift = Math.round(puff.dots * 0.3) * SCENE_PIXEL_SIZE;
    blob(puff.x - offset, puff.y + lift, side);
    blob(puff.x + puff.dots * SCENE_PIXEL_SIZE - side * SCENE_PIXEL_SIZE + offset, puff.y + lift, side);
  });

  const forestColor = time ? forestPalette(time).mid : undefined;
  const shadeStrength = 1 + 0.2 * (time?.stars ?? 1);
  scene.sprites.forEach((sprite) => {
    const image = spriteImage(sprite.assetId, sprite.frameIndex, kinds[sprite.seatIndex ?? 0], (sprite.shade ?? 0) * shadeStrength, forestColor);
    const width = image.width * (sprite.pixelSize ?? SCENE_PIXEL_SIZE);
    const height = image.height * (sprite.pixelSize ?? SCENE_PIXEL_SIZE);
    context.globalAlpha = sprite.opacity ?? 1;
    if (sprite.flip) {
      context.save();
      context.translate(sprite.x + width, sprite.y);
      context.scale(-1, 1);
      context.drawImage(image, 0, 0, width, height);
      context.restore();
    } else {
      context.drawImage(image, sprite.x, sprite.y, width, height);
    }
  });
  context.globalAlpha = 1;
}
