import { GROUND_SHADOW, SCENE_SIZE, STARS, scenePlacement, type SceneFrame } from "@/lib/scene/layout";
import { SCENE_PIXEL_SIZE, type VisualAssetId } from "@/lib/scene/sprites";

import { buddySprite } from "./buddy";
import { buddyKind } from "../buddy";

const STAR_SIZE = 3;

// スプライトは1ドット1ピクセルの画像にしておき、描画時に拡大する
const spriteCache = new Map<string, HTMLCanvasElement>();

function spriteImage(assetId: VisualAssetId, frameIndex: number, kind?: string): HTMLCanvasElement {
  const asset = buddySprite(assetId, kind);
  const index = frameIndex % asset.frames.length;
  const key = `${buddyKind(kind)}:${assetId}:${index}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const frame = asset.frames[index];
  const image = document.createElement("canvas");
  image.width = Math.max(...frame.map((row) => row.length));
  image.height = frame.length;
  const context = image.getContext("2d")!;
  frame.forEach((row, y) => {
    [...row].forEach((token, x) => {
      const color = asset.palette[token];
      if (!color || color === "transparent") return;
      context.fillStyle = color;
      context.fillRect(x, y, 1, 1);
    });
  });
  spriteCache.set(key, image);
  return image;
}

export function renderScene(canvas: HTMLCanvasElement, scene: SceneFrame, viewport?: { width: number; height: number; availableWidth: number }, kinds: Readonly<Record<number, string>> = {}) {
  const view = viewport ?? { ...SCENE_SIZE, availableWidth: SCENE_SIZE.width };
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
  if (viewport) {
    const placement = scenePlacement(view.width, view.height, view.availableWidth);
    context.translate(placement.x, placement.y);
    context.scale(placement.scale, placement.scale);
  }
  context.imageSmoothingEnabled = false;

  context.fillStyle = "rgba(241, 229, 181, 0.7)";
  STARS.forEach((star) => context.fillRect(star.x, star.y, STAR_SIZE, STAR_SIZE));

  context.fillStyle = "rgba(0, 0, 0, 0.22)";
  context.beginPath();
  context.ellipse(
    GROUND_SHADOW.x,
    GROUND_SHADOW.y,
    GROUND_SHADOW.radiusX,
    GROUND_SHADOW.radiusY,
    0,
    0,
    Math.PI * 2,
  );
  context.fill();

  const { glow } = scene;
  const gradient = context.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.radius);
  gradient.addColorStop(0, `rgba(255, 170, 80, ${glow.opacity})`);
  gradient.addColorStop(1, "rgba(255, 170, 80, 0)");
  context.fillStyle = gradient;
  context.fillRect(glow.x - glow.radius, glow.y - glow.radius, glow.radius * 2, glow.radius * 2);

  scene.sprites.forEach((sprite) => {
    const image = spriteImage(sprite.assetId, sprite.frameIndex, kinds[sprite.seatIndex ?? 0]);
    const width = image.width * SCENE_PIXEL_SIZE;
    const height = image.height * SCENE_PIXEL_SIZE;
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
