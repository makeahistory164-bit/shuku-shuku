import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "../../web/lib/scene/sprites.ts";

// 森の場面のイメージ（実装ではない）。場面の座標 640×330、1ドット3px
const W = 640, H = 330, PX = 3, SCALE = 2;
const html = readFileSync(new URL("../buddy-prototype/index.html", import.meta.url), "utf8");
const DATA = JSON.parse(html.match(/const DATA=(.*?);\n/)![1]);

type Pal = Record<string, string>;
const PALETTES: Record<string, Pal> = {
  day: {
    skyTop: "#9cb6cc", skyBottom: "#cfdcd0", canopy: "#3f5a3a", canopyLight: "#5a7548",
    far: "#71806f", mid: "#4f5c45", near: "#3b3027", nearLight: "#54432f",
    floor: "#6e5838", floorDark: "#5c4930", moss: "#6f8a4a", mossDark: "#55703a",
    tent: "#a07f4f", tentShade: "#7e6340", tentDark: "#4a3a28", star: "#00000000", glow: "rgba(255,170,80,0.18)",
  },
  dusk: {
    skyTop: "#5b4a66", skyBottom: "#d88a62", canopy: "#2f3329", canopyLight: "#45452f",
    far: "#5e4c52", mid: "#3e3438", near: "#2a2120", nearLight: "#3d2f28",
    floor: "#5a4232", floorDark: "#4a3629", moss: "#4f5a35", mossDark: "#3d472a",
    tent: "#8a6448", tentShade: "#6c4d37", tentDark: "#3a2a20", star: "#00000000", glow: "rgba(255,170,80,0.3)",
  },
  night: {
    skyTop: "#0f1016", skyBottom: "#181c26", canopy: "#121712", canopyLight: "#18201a",
    far: "#1b221f", mid: "#141a16", near: "#100d0c", nearLight: "#1d1714",
    floor: "#2a221c", floorDark: "#211a15", moss: "#1f2a1c", mossDark: "#182116",
    tent: "#4e3d2c", tentShade: "#3a2d21", tentDark: "#1c1510", star: "#f1e5b5", glow: "rgba(255,170,80,0.5)",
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

  const BW = W / PX, BH = H / PX;
  const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const ground = (bx: number) => 64 + Math.round(Math.sin(bx / 11) * 1.5);
  // 空と、梢のすき間
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    let c = mixHex(pal.skyTop, pal.skyBottom, Math.floor((by / 60) * 5) / 5);
    if (by >= ground(bx)) c = hash(bx, by) < 0.08 ? pal.floorDark : pal.floor;
    block(bx, by, c);
  }
  if (pal.star !== "#00000000") [[40, 4], [96, 2], [150, 6], [120, 9]].forEach(([x, y]) => block(x, y, pal.star));
  // 奥の細い幹（かすんだ色）と、中ほどの幹
  const trunk = (x: number, w: number, top: number, bottom: number, c: string, light?: string) => {
    for (let by = top; by < bottom; by++) for (let i = 0; i < w; i++) block(x + i, by, light && i === 0 ? light : c);
  };
  for (let x = 3; x < BW; x += 9) trunk(x + Math.floor(hash(x, 1) * 4), 2, 0, ground(x) - 2, pal.far);
  for (let x = 10; x < BW; x += 19) trunk(x + Math.floor(hash(x, 2) * 6), 3 + Math.floor(hash(x, 3) * 2), 0, ground(x), pal.mid);
  // 梢：上の帯に葉のかたまり
  for (let by = 0; by < 16; by++) for (let bx = 0; bx < BW; bx++) {
    const v = hash(Math.floor(bx / 3), Math.floor(by / 2));
    if (v < 0.75 - by / 24) block(bx, by, v < 0.25 ? pal.canopyLight : pal.canopy);
  }
  // 地面の下草
  for (let bx = 0; bx < BW; bx++) {
    const g = ground(bx);
    if (hash(bx, 9) < 0.55) block(bx, g, hash(bx, 8) < 0.5 ? pal.moss : pal.mossDark);
    if (hash(bx, 7) < 0.25) block(bx, g - 1, pal.moss);
    if (hash(bx, 6) < 0.12) block(bx, g + 1 + Math.floor(hash(bx, 5) * 4), pal.mossDark);
  }
  // 手前の太い幹（左右の端）と根元
  const bigTrunk = (x: number, w: number) => {
    trunk(x, w, 0, ground(x) + 3, pal.near, pal.nearLight);
    for (let i = -2; i < w + 2; i++) block(x + i, ground(x) + 3, pal.near);
    block(x - 1, ground(x) + 2, pal.near); block(x + w, ground(x) + 2, pal.near);
  };
  bigTrunk(6, 7);
  // テント（右奥の席より外側、地面の線の上）。前の三角に入口の暗い三角、右へ流れる屋根
  const apexX = 197, apexY = 47, baseY = 66;
  for (let by = apexY; by <= baseY; by++) {
    const half = Math.round((by - apexY) * 0.5);
    for (let bx = apexX + 1; bx <= apexX + half + 9; bx++) block(bx, by, pal.tentShade);
    for (let bx = apexX - half; bx <= apexX + half; bx++) {
      const door = by > apexY + 8 && Math.abs(bx - apexX) <= Math.round((by - apexY - 8) * 0.4);
      block(bx, by, door ? pal.tentDark : (bx === apexX - half || bx === apexX + half ? pal.tentDark : pal.tent));
    }
  }
  for (let bx = apexX - 11; bx <= apexX + 19; bx++) block(bx, baseY + 1, pal.tentDark);

  // 将来：分けた他のキャンプの焚き火が森の奥に見える（W-03）
  if (process.argv[4] === "crowd") {
    [[30, 62], [92, 63], [150, 62]].forEach(([bx, by]) => {
      const x = bx * PX, y = by * PX;
      for (let yy = -18; yy < 18; yy++) for (let xx = -24; xx < 24; xx++) {
        const d = Math.hypot(xx / 24, yy / 18);
        if (d < 1) put(x + xx, y + yy, `rgba(255,170,80,${((name === "night" ? 0.35 : 0.12) * (1 - d)).toFixed(3)})`);
      }
      put(x, y, "#f2a43a"); put(x + 1, y, "#e8732e"); put(x, y - 1, "#f2a43a"); put(x - 1, y + 1, "#c8392a"); put(x + 1, y + 1, "#c8392a");
      // 遠くの細い煙（狼煙）
      for (let i = 0; i < 14; i++) {
        const yy = y - 4 - i * 6, xx = x + Math.round(Math.sin(i / 2) * 2 + i * 0.6);
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) put(xx + a, yy + b, `rgba(214,208,200,${((name === "night" ? 0.12 : 0.22) * (1 - i / 14)).toFixed(3)})`);
      }
    });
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
  if (process.argv[4] === "crowd") {
    // 将来：手前の8席の奥に、ほかの人を小さな影の相棒として輪に並べる（名前は出さない）
    const shade = (c: string) => (c === "transparent" ? c : mixHex(c, name === "night" ? pal.mid : pal.far, name === "night" ? 0.7 : 0.55));
    const small = (kind: string, x: number, feetY: number, size: number, flip: boolean) => {
      const d = DATA[kind][0];
      const palette = Object.fromEntries(Object.entries(d.palette as Pal).map(([k, v]) => [k, shade(v)]));
      d.rows.forEach((r: string, y: number) => [...r].forEach((ch, xIdx) => {
        const c = palette[ch]; if (!c || c === "transparent") return;
        const xx = flip ? r.length - 1 - xIdx : xIdx;
        for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) put(Math.round(x + xx * size + b), Math.round(feetY - 25 * size + y * size + a), c);
      }));
    };
    const kinds = ["fox-1", "bear-1", "owl-1"];
    // 奥の輪（いちばん小さい）と、その手前の輪
    for (let i = 0; i < 22; i++) small(kinds[(i * 7) % 3], 20 + i * 27, 206 + (i % 2) * 3, 1, i < 11);
    for (let i = 0; i < 11; i++) small(kinds[(i * 5 + 1) % 3], 14 + i * 58, 224 + (i % 2) * 2, 2, i < 5);
  }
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
  writeFileSync(new URL(`./forest${process.argv[4] === "crowd" ? "-crowd" : ""}-${name}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
for (const [name, pal] of Object.entries(PALETTES)) render(name, pal);
console.log("ok");
