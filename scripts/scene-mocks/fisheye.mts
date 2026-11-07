import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "../../web/lib/scene/sprites.ts";

// 超広角（魚眼）風の森のイメージ（実装ではない）。ドットは崩さず、配置と大きさだけで丸く見せる
const W = 640, H = 440, SCALE = 2;
const DATA = JSON.parse(readFileSync(new URL("../buddy-prototype/index.html", import.meta.url), "utf8").match(/const DATA=(.*?);\n/)![1]);
type Pal = Record<string, string>;
const NIGHT = {
  sky: "#141620", skyLow: "#1d2230", canopy: "#121712", far: "#1b221f", mid: "#151b17", near: "#100d0c",
  floor: "#2a221c", floorDark: "#211a15", moss: "#1f2a1c", tent: "#4e3d2c", tentDark: "#1c1510",
};
const DAY = {
  sky: "#9cb6cc", skyLow: "#cfdcd0", canopy: "#3f5a3a", far: "#71806f", mid: "#4f5c45", near: "#3b3027",
  floor: "#6e5838", floorDark: "#5c4930", moss: "#6f8a4a", tent: "#a07f4f", tentDark: "#4a3a28",
};
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");

function render(name: "day" | "night") {
  const pal = name === "night" ? NIGHT : DAY;
  const buf = new Float32Array(W * H * 3);
  const put = (x: number, y: number, c: string, a = 1) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const v = rgb(c), i = (y * W + x) * 3;
    for (let k = 0; k < 3; k++) buf[i + k] = buf[i + k] * (1 - a) + v[k] * a;
  };
  const B = 3;
  const block = (bx: number, by: number, c: string, a = 1) => { for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(bx * B + x, by * B + y, c, a); };
  const cx = 320, cy = 680; // 地面の丸い「星」の中心（画面の下の外）
  const R = 610;            // 地面の丸の半径。地平線が左右で下がって見える
  const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

  for (let by = 0; by < H / B; by++) for (let bx = 0; bx < W / B; bx++) {
    const x = bx * B, y = by * B, d = Math.hypot(x - cx, y - cy);
    let c = mix(pal.sky, pal.skyLow, Math.min(1, Math.floor((y / 260) * 5) / 5));
    if (d < R) c = hash(bx, by) < 0.08 ? pal.floorDark : pal.floor;
    else if (d < R + 3) c = pal.moss;
    block(bx, by, c);
  }
  // 木は地面の丸の外側に、中心から外向きに放射状に生やす（魚眼で木が外へ倒れて見える形）
  const tree = (angle: number, len: number, w: number, c: string) => {
    for (let t = 0; t < len; t += 2) {
      const r = R + t, x = cx + Math.sin(angle) * r, y = cy - Math.cos(angle) * r;
      for (let k = -w; k <= w; k++) block(Math.floor((x + Math.cos(angle) * k * B) / B), Math.floor((y + Math.sin(angle) * k * B) / B), c);
    }
    // 梢
    for (let i = 0; i < 26; i++) {
      const r = R + len - 30 + hash(angle * 99, i) * 40, s = (hash(i, angle * 7) - 0.5) * 0.08;
      const x = cx + Math.sin(angle + s) * r, y = cy - Math.cos(angle + s) * r;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) block(Math.floor(x / B) + a, Math.floor(y / B) + b, pal.canopy);
    }
  };
  for (let i = -22; i <= 22; i++) tree(i * 0.05 + 0.01, 110 + hash(i, 3) * 40, 0, pal.far);
  for (let i = -11; i <= 11; i++) tree(i * 0.1 + 0.03, 130 + hash(i, 4) * 40, 1, pal.mid);
  if (name === "night") [[60, 20], [200, 40], [470, 25], [590, 60]].forEach(([x, y]) => block(x / B, y / B, "#f1e5b5"));

  // 焚き火の明かり
  const fx = 320, fy = 250;
  for (let y = fy - 130; y < fy + 130; y++) for (let x = fx - 170; x < fx + 170; x++) {
    const d = Math.hypot((x - fx) / 170, (y - fy) / 130);
    if (d < 1) put(x, y, "#ffaa50", (name === "night" ? 0.45 : 0.15) * (1 - d));
  }
  const sprite = (rows: string[], palette: Pal, ox: number, oy: number, px: number, flip = false, shade = 0) =>
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      const c = palette[ch]; if (!c || c === "transparent") return;
      const xx = flip ? r.length - 1 - x : x;
      const cc = shade ? mix(c, pal.mid, shade) : c;
      for (let a = 0; a < px; a++) for (let b = 0; b < px; b++) put(ox + xx * px + b, oy + y * px + a, cc);
    }));
  const asset = (id: string) => PIXEL_SPRITES[id as keyof typeof PIXEL_SPRITES];
  const chair = asset(VISUAL_ASSET_IDS.chair), stand = asset(VISUAL_ASSET_IDS.fireStand), fire = asset(VISUAL_ASSET_IDS.fireNormal);
  const kinds = ["fox-1", "bear-1", "owl-1"];
  // 焚き火を円形に囲む輪。超広角らしく、焚き火に近い輪ほど大きく、外側の輪ほど小さく薄い。
  // 手前の真ん中は火が見えるよう空ける
  type P = { x: number; y: number; px: number; flip: boolean; kind: string; shade: number };
  const people: P[] = [];
  const ring = (count: number, rx: number, ry: number, gap: number, px: number, shade: number, offset: number) => {
    for (let i = 0; i < count; i++) {
      const t = gap + (Math.PI * 2 - gap * 2) * i / (count - 1); // 0 = 手前、π = 奥
      const x = fx + Math.sin(t) * rx, y = fy + Math.cos(t) * ry;
      people.push({ x, y, px, flip: x < fx, kind: kinds[(i + offset) % 3], shade: shade * (name === "night" ? 1.2 : 1) });
    }
  };
  ring(8, 115, 48, 0.75, 3, 0, 0);
  ring(14, 210, 95, 0.5, 2, 0.25, 1);
  ring(22, 295, 140, 0.35, 1, 0.45, 2);
  people.sort((a, b) => a.y - b.y);
  let fireDrawn = false;
  for (const p of people) {
    if (!fireDrawn && p.y > fy - 4) {
      sprite([...stand.frames[0]], stand.palette, fx - 15, fy - 21, 3);
      sprite([...fire.frames[0]], fire.palette, fx - 15, fy - 48, 3);
      fireDrawn = true;
    }
    const w = 28 * p.px, top = p.y - 25 * p.px;
    sprite([...chair.frames[0]], chair.palette, p.flip ? p.x - w / 2 + w - 15 * p.px - 9 * p.px : p.x - w / 2 + 15 * p.px, top + 11 * p.px, p.px, p.flip, p.shade);
    sprite(DATA[p.kind][0].rows, DATA[p.kind][0].palette, p.x - w / 2, top, p.px, p.flip, p.shade);
  }

  const OW = W * SCALE, OH = H * SCALE, raw = Buffer.alloc((OW * 3 + 1) * OH);
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
    const i = (Math.floor(y / SCALE) * W + Math.floor(x / SCALE)) * 3, o = y * (OW * 3 + 1) + 1 + x * 3;
    raw[o] = buf[i]; raw[o + 1] = buf[i + 1]; raw[o + 2] = buf[i + 2];
  }
  const t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (ty: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cr]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(new URL(`./fisheye-${name}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
render("day");
render("night");
console.log("ok");
