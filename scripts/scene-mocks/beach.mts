import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "../../web/lib/scene/sprites.ts";

// 海の場面のイメージ（実装ではない）。場面の座標 640×330、1ドット3px
const W = 640, H = 330, PX = 3, SCALE = 2;
const html = readFileSync(new URL("../buddy-prototype/index.html", import.meta.url), "utf8");
const DATA = JSON.parse(html.match(/const DATA=(.*?);\n/)![1]);

type Pal = Record<string, string>;
const PALETTES: Record<string, Pal> = {
  day: {
    skyTop: "#9cb6cc", skyBottom: "#dfe6e6", seaFar: "#6c96a4", seaNear: "#93b8b2", foam: "#f6f1e6",
    wet: "#c4a06c", sand: "#e0c38e", sandShade: "#d3b27c", dune: "#d6b67f", grass: "#9aa55a", grassDark: "#7b8744",
    star: "#00000000", glow: "rgba(255,170,80,0.18)",
  },
  dusk: {
    skyTop: "#5b4a66", skyBottom: "#e0936a", seaFar: "#5a5f78", seaNear: "#8a7c86", foam: "#efd9c6",
    wet: "#8f6a52", sand: "#b98d68", sandShade: "#a87f5e", dune: "#a9805e", grass: "#6f7446", grassDark: "#565a36",
    star: "#00000000", glow: "rgba(255,170,80,0.3)",
  },
  night: {
    skyTop: "#17141d", skyBottom: "#232742", seaFar: "#1a2436", seaNear: "#22324a", foam: "#8f9cad",
    wet: "#2f2a2c", sand: "#3d342f", sandShade: "#352d29", dune: "#332b27", grass: "#2b3528", grassDark: "#222b20",
    star: "#f1e5b5", glow: "rgba(255,170,80,0.5)",
  },
};

const rgba = (c: string): [number, number, number, number] => {
  const m = c.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  if (m) return [+m[1], +m[2], +m[3], +m[4]];
  const a = c.length === 9 ? parseInt(c.slice(7, 9), 16) / 255 : 1;
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), a];
};
const mixHex = (a: string, b: string, t: number) => {
  const x = rgba(a), y = rgba(b);
  return "#" + [0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, "0")).join("");
};

function render(name: string, pal: Pal) {
  const buf = new Float32Array(W * H * 3);
  const put = (x: number, y: number, c: string) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const [r, g, b, a] = rgba(c);
    const i = (y * W + x) * 3;
    buf[i] = buf[i] * (1 - a) + r * a; buf[i + 1] = buf[i + 1] * (1 - a) + g * a; buf[i + 2] = buf[i + 2] * (1 - a) + b * a;
  };
  const block = (bx: number, by: number, c: string) => { for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) put(bx * PX + x, by * PX + y, c); };

  const horizon = (process.argv[2] === "front") ? 34 : 36; // ブロック単位（y=108px）
  const LAYOUT = process.argv[2] ?? "diag";
  // 波打ち際の x（ブロック）。front は横向きの波打ち際なので使わない
  const shore = (by: number) => LAYOUT === "curve"
    ? 162 - 2.6 * (by - horizon) + 40 * Math.sin(Math.PI * Math.min(1, (by - horizon) / 70)) - Math.sin(by / 3) * 1.5
    : 150 - (by - horizon) * 1.9 - Math.sin(by / 3) * 1.5;
  const shoreY = (bx: number) => horizon + 12 + Math.round(Math.sin(bx / 9) * 1.5 + Math.sin(bx / 4));
  const duneHeight = LAYOUT === "curve" ? 13 : 8;
  const duneStart = LAYOUT === "curve" ? 120 : 105;
  const duneTop = (bx: number) => LAYOUT === "front" ? 999
    : horizon + 1 - Math.round(Math.max(0, Math.min(duneHeight, (bx - duneStart) / 5)) + Math.max(0, Math.sin(bx / 6)) * 1.2);
  // 海からの距離（負なら海、0〜3 は泡、3〜9 は濡れた砂）
  const fromSea = (bx: number, by: number) => LAYOUT === "front" ? by - shoreY(bx) + 3 : bx - shore(by) + 3;

  for (let by = 0; by < H / PX; by++) for (let bx = 0; bx < W / PX; bx++) {
    let c: string;
    if (by < horizon) {
      // 空は帯にして、ドット絵らしく段をつける
      c = mixHex(pal.skyTop, pal.skyBottom, Math.floor((by / horizon) * 6) / 6);
      if (bx > duneStart && by >= duneTop(bx)) c = by <= duneTop(bx) + 1 ? ((bx + by) % 3 ? pal.grass : pal.grassDark) : pal.dune;
      if (bx > duneStart + 3 && by >= duneTop(bx) - 2 && by < duneTop(bx) && (bx * 7 + by) % 4 === 0) c = pal.grassDark;
    } else {
      const d = fromSea(bx, by);
      if (d < 0) c = mixHex(pal.seaFar, pal.seaNear, Math.min(1, (by - horizon) / 50));
      else if (d < 3) c = (bx + by) % 4 === 0 ? pal.seaNear : pal.foam;
      else if (d < 9) c = pal.wet;
      else c = ((bx * 13 + by * 7) % 23 === 0) ? pal.sandShade : pal.sand;
    }
    block(bx, by, c);
  }
  // 沖の白波
  for (let i = 0; i < 18; i++) {
    const by = horizon + 2 + ((i * 7) % (LAYOUT === "front" ? 12 : 30)), bx = 10 + ((i * 37) % (LAYOUT === "front" ? 200 : 110));
    if (fromSea(bx, by) < -6 && fromSea(bx + 1, by) < -6) { block(bx, by, pal.foam); block(bx + 1, by, pal.foam); }
  }
  if (pal.star !== "#00000000") [[20, 12], [60, 30], [140, 9], [188, 26], [100, 18]].forEach(([x, y]) => block(x, y, pal.star));
  if (name === "night") { // 月と海に映る光
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) block(34 + x, 6 + y, "#efe6c8");
    for (let by = horizon + 1; by < horizon + (LAYOUT === "front" ? 12 : 20); by += 2) block(35 + ((by * 5) % 3) - 1, by, "#c9c3a8");
  }
  // 焚き火の明かり
  const gx = 320, gy = 290, gr = name === "night" ? 140 : 110;
  for (let y = gy - gr; y < gy + gr; y++) for (let x = gx - gr; x < gx + gr; x++) {
    const d = Math.hypot(x - gx, (y - gy) * 1.4) / gr;
    if (d < 1) { const [r, g, b, a] = rgba(pal.glow); put(x, y, `rgba(${r},${g},${b},${(a * (1 - d)).toFixed(3)})`); }
  }
  // 煙（今の煙と同じ式）
  const smoke = (state: number) => {
    const count = 12, rise = 220;
    for (let i = 0; i < count; i++) {
      const p = (0.37 + i / count) % 1, dots = Math.round(4 + 10 * p);
      const drift = Math.sin(p * Math.PI * 2 + i * 1.7) * 3 * PX + p * 10 * PX;
      const fade = p < 0.15 ? p / 0.15 : (1 - p) / 0.85;
      const x0 = Math.round((320 + drift - dots * PX / 2) / PX) * PX, y0 = Math.round((255 - p * rise - dots * PX / 2) / PX) * PX;
      const alpha = 0.85 * fade * (name === "night" ? 0.16 : 0.3) * state;
      for (let y = 0; y < dots * PX; y++) for (let x = 0; x < dots * PX; x++) put(x0 + x, y0 + y, `rgba(214,208,200,${alpha.toFixed(3)})`);
    }
  };
  smoke(1);

  const sprite = (rows: string[], palette: Pal, ox: number, oy: number, flip = false) =>
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      const c = palette[ch]; if (!c || c === "transparent") return;
      const xx = flip ? r.length - 1 - x : x;
      for (let a = 0; a < PX; a++) for (let b = 0; b < PX; b++) put(ox + xx * PX + b, oy + y * PX + a, c);
    }));
  const asset = (id: string) => PIXEL_SPRITES[id as keyof typeof PIXEL_SPRITES];
  const chair = asset(VISUAL_ASSET_IDS.chair), stand = asset(VISUAL_ASSET_IDS.fireStand), fire = asset(VISUAL_ASSET_IDS.fireNormal);
  const seat = (kind: string, x: number, groundY: number, flip: boolean) => {
    const top = groundY - 25 * PX;
    sprite([...chair.frames[0]], chair.palette, flip ? x + 84 - 15 * PX - 9 * PX : x + 15 * PX, top + 11 * PX, flip);
    const d = DATA[kind][0];
    sprite(d.rows, d.palette, x, top, flip);
  };
  const mirror = (x: number) => 640 - x - 84;
  if (process.argv[3] === "full") {
    // 8席すべて。奥の列から描く
    const kinds = ["fox-1", "bear-1", "owl-1"];
    const right = [[14, 300], [48, 300], [22, 235], [56, 235]];
    const all = right.flatMap(([dx, gy], i) => [[305 + dx * PX, gy, false, i], [mirror(305 + dx * PX), gy, true, i + 1]] as const);
    all.filter(([, gy]) => gy === 235).forEach(([x, gy, f, i]) => seat(kinds[i % 3], x, gy, f));
    sprite([...stand.frames[0]], stand.palette, 305, 300 - 7 * PX);
    sprite([...fire.frames[0]], fire.palette, 305, 300 - 16 * PX);
    all.filter(([, gy]) => gy === 300).forEach(([x, gy, f, i]) => seat(kinds[i % 3], x, gy, f));
  } else {
  seat("owl-1", 305 + 22 * PX, 235, false);
  seat("bear-1", mirror(305 + 14 * PX), 300, true);
  sprite([...stand.frames[0]], stand.palette, 305, 300 - 7 * PX);
  sprite([...fire.frames[0]], fire.palette, 305, 300 - 16 * PX);
  seat("fox-1", 305 + 14 * PX, 300, false);
  }

  // PNG に書き出す（2倍に拡大）
  const OW = W * SCALE, OH = H * SCALE;
  const raw = Buffer.alloc((OW * 3 + 1) * OH);
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
    const i = (Math.floor(y / SCALE) * W + Math.floor(x / SCALE)) * 3, o = y * (OW * 3 + 1) + 1 + x * 3;
    raw[o] = buf[i]; raw[o + 1] = buf[i + 1]; raw[o + 2] = buf[i + 2];
  }
  const t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (ty: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cr]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(new URL(`./beach-${LAYOUT}${process.argv[3] === "full" ? "-full" : ""}-${name}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
for (const [name, pal] of Object.entries(PALETTES)) render(name, pal);
console.log("ok");
