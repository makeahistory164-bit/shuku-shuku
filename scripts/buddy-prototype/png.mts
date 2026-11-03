import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// index.html に埋めた DATA を読み、一覧の PNG を書き出す（確認用）
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const DATA = JSON.parse(html.match(/const DATA=(.*?);\n/)![1]);
const FIRE = JSON.parse(html.match(/const FIRE=(.*?);\n/)![1]);
const CHAIR = JSON.parse(html.match(/const CHAIR=(.*?);\n/)![1]);

const PX = Number(process.argv[2] ?? 6);
const keys = Object.keys(DATA);
const cols = DATA[keys[0]].length;
const cw = 28 * PX + 8, ch = 26 * PX + 8;
const sceneH = 120;
const W = cols * cw, H = keys.length * ch + sceneH;
const buf = Buffer.alloc(W * H * 3);
const bg = [0x17, 0x14, 0x1d];
for (let i = 0; i < W * H; i++) buf.set(bg, i * 3);

function hex(c: string) { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); }
function draw(s: { rows: string[]; palette: Record<string, string> }, px: number, ox: number, oy: number, flip = false) {
  s.rows.forEach((r, y) => [...r].forEach((chr, x) => {
    const c = s.palette[chr];
    if (!c || c === "transparent") return;
    const xx = flip ? r.length - 1 - x : x;
    const rgb = hex(c);
    for (let a = 0; a < px; a++) for (let b = 0; b < px; b++) {
      const X = ox + xx * px + b, Y = oy + y * px + a;
      if (X >= 0 && X < W && Y >= 0 && Y < H) buf.set(rgb, (Y * W + X) * 3);
    }
  }));
}
// 実寸（3px）で焚き火を囲む場面
const half = Math.ceil(keys.length / 2);
keys.forEach((k, i) => {
  const ox = i < half ? 20 + i * 100 : 120 + half * 100 + (i - half) * 100;
  draw(CHAIR, 3, ox + 30, 40, i >= half);
  draw(DATA[k][0], 3, ox, 20, i < half);
});
draw(FIRE, 6, 40 + half * 100, 40);
keys.forEach((k, r) => DATA[k].forEach((s: never, c: number) => draw(s, PX, c * cw + 4, sceneH + r * ch + 4)));

const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) buf.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(new URL("./sheet.png", import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
console.log(W, H);
