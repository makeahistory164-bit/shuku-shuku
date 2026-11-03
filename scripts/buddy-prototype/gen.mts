import { writeFileSync } from "node:fs";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "../../web/lib/scene/sprites.ts";

// 今の人の頭（待つポーズの基準。左上 = 帽子の上端の行、横は帽子の上端の K の列 - 6）
const HUMAN_HEAD = [
  "......KKKKKKKK..",
  ".....KCCCCCCCCK.",
  ".....KNWNNNWNNK.",
  ".....KWNWNWNWNK.",
  ".KKKKKCCCCCCCCK.",
  "KcccccKKKKKHHHHK",
  "...KSSSSSSSHHHHK",
  "...KSESSSSSSHHHK",
  "..KSSSSSSSSsSHK.",
  "...KSsSSSSSSHK..",
];

type Head = { rows: string[]; palette: Record<string, string> };

const HEADS: Record<string, Head> = {
  fox: {
    rows: [
      ".......K....K...",
      "......KfK..KfK..",
      "......KFfKKFfK..",
      ".....KFFFFFFFFK.",
      "....KFFFFFFFFFK.",
      "...KFFEFFFFFFFK.",
      ".KKMMMFFFFFFFK..",
      "KnMMMFFFFFFFFK..",
      ".KMMMMMFFFFFK...",
      "...KKMMMMKKK....",
    ],
    palette: { F: "#b8703f", f: "#7a4127", M: "#efe4d2", n: "#2a1f24", S: "#b8703f", s: "#8f5530" },
  },
  bear: {
    rows: [
      "....KK.....KK...",
      "...KfFK...KFfK..",
      "...KFFKKKKKFFK..",
      "....KFFFFFFFFK..",
      "...KFFFFFFFFFFK.",
      "..KFFEFFFFFFFFK.",
      ".KMMFFFFFFFFFFK.",
      "KnMMMFFFFFFFFFK.",
      ".KMMMFFFFFFFFK..",
      "..KKKKFFFFKKK...",
    ],
    palette: { F: "#7a5238", f: "#4f3424", M: "#c09a74", n: "#2a1f24", S: "#7a5238", s: "#5e3e2a" },
  },
  owl: {
    rows: [
      "K............K..",
      ".KK.........KK..",
      ".KfKKKKKKKKKfK..",
      ".KFFfFFFFFfFFK..",
      "KFfMMMfFfMMMfFK.",
      "KFMYYYMFMYYYMFK.",
      "KFMYEYMnMYEYMFK.",
      "KFfMMMnnnMMMfFK.",
      ".KFfMMMnMMMfFK..",
      "..KKFFFFFFFKK...",
    ],
    palette: { F: "#86786a", f: "#5a4e44", M: "#cdbf9f", Y: "#f2c94c", n: "#d9a03a", S: "#86786a", s: "#655a4f" },
  },
};

function findOrigin(frame: readonly string[]) {
  for (let y = 0; y < frame.length; y++) {
    const x = frame[y].indexOf("KKKKKKKK");
    if (x >= 0) return { x: x - 6, y };
  }
  throw new Error("帽子が見つからない");
}

function compose(frame: readonly string[], head: Head, closed: boolean) {
  const grid = frame.map((row) => row.split(""));
  const { x, y } = findOrigin(frame);
  HUMAN_HEAD.forEach((row, dy) =>
    [...row].forEach((ch, dx) => {
      if (ch !== "." && grid[y + dy]?.[x + dx] !== undefined) grid[y + dy][x + dx] = ".";
    }),
  );
  head.rows.forEach((row, dy) =>
    [...row].forEach((ch, dx) => {
      if (ch === "." || grid[y + dy]?.[x + dx] === undefined) return;
      let c = ch;
      if (closed && (ch === "E" || ch === "Y")) c = row.includes("E") ? "K" : "M";
      grid[y + dy][x + dx] = c;
    }),
  );
  return grid.map((r) => r.join(""));
}

// 元の絵で目を閉じているか（E が頭の中にない）
function isClosed(frame: readonly string[]) {
  const { y } = findOrigin(frame);
  return !frame.slice(y, y + 10).some((r) => r.includes("E"));
}

const POSES: [string, string, number][] = [
  ["待つ", VISUAL_ASSET_IDS.buddyIdle, 0],
  ["まばたき", VISUAL_ASSET_IDS.buddyIdle, 1],
  ["見守る", VISUAL_ASSET_IDS.buddyWatch, 0],
  ["眠る", VISUAL_ASSET_IDS.buddySleep, 1],
  ["運ぶ", VISUAL_ASSET_IDS.buddyCarrySmall, 0],
  ["歩く", VISUAL_ASSET_IDS.buddyWalk, 1],
  ["くべる", VISUAL_ASSET_IDS.buddyFeed, 0],
  ["喜ぶ", VISUAL_ASSET_IDS.buddyCelebrate, 0],
];

const base = PIXEL_SPRITES[VISUAL_ASSET_IDS.buddyIdle].palette;

// 服（W-27 で決めたもの）。J/j = 上着、P = ズボン、B/b = 靴。plaid は上着をチェック柄にする
type Outfit = { head: string; label: string; palette: Record<string, string>; plaid?: boolean };
const OUTFITS: Record<string, Outfit> = {
  "fox-1": { head: "fox", label: "きつね：モスグリーンのマウンテンパーカー", palette: { J: "#6f8a5a", j: "#506644", P: "#5a4a3c", B: "#94603a", b: "#6e4426" } },
  "bear-1": { head: "bear", label: "クマ：赤黒チェックのネルシャツとジーンズ", palette: { X: "#b8423a", x: "#5a2a2e", P: "#4f6a8f", B: "#94603a", b: "#6e4426" }, plaid: true },
  "owl-1": { head: "owl", label: "フクロウ：えんじ色のカーディガン", palette: { J: "#8a3a4a", j: "#652a36", P: "#6b6670", B: "#4a3c36", b: "#33282a" } },
};

function plaid(rows: string[]) {
  return rows.map((r, y) => [...r].map((ch, x) => (ch === "J" || ch === "j" ? (((x >> 1) + (y >> 1)) % 2 ? "x" : "X") : ch)).join(""));
}

const out: Record<string, { label: string; rows: string[]; palette: Record<string, string> }[]> = {};
const LABELS: Record<string, string> = {};
for (const [name, o] of Object.entries(OUTFITS)) {
  const head = HEADS[o.head];
  LABELS[name] = o.label;
  out[name] = POSES.map(([label, id, f]) => {
    const frame = PIXEL_SPRITES[id as keyof typeof PIXEL_SPRITES].frames[f];
    const rows = compose(frame, head, isClosed(frame));
    return { label, rows: o.plaid ? plaid(rows) : rows, palette: { ...base, ...head.palette, ...o.palette } };
  });
}
writeFileSync(new URL("./labels.json", import.meta.url), JSON.stringify(LABELS));

const fire = PIXEL_SPRITES[VISUAL_ASSET_IDS.fireNormal];
const chair = PIXEL_SPRITES[VISUAL_ASSET_IDS.chair];

writeFileSync(
  new URL("./index.html", import.meta.url),
  `<!doctype html><meta charset="utf-8"><title>相棒の試作</title>
<style>
body{background:#17141d;color:#f4ead8;font-family:system-ui,sans-serif;margin:24px}
h2{font-size:16px;margin:24px 0 8px}
.row{display:flex;gap:20px;flex-wrap:wrap;align-items:flex-end}
figure{margin:0;text-align:center;font-size:12px;color:#c9bba6}
canvas{image-rendering:pixelated;display:block;margin-bottom:4px}
.scene{background:#25202b;padding:16px;border-radius:12px}
</style>
<h1 style="font-size:20px">相棒の試作（左から 人［今］・きつね・クマ・フクロウ）</h1>
<h2>実際の大きさ（1ドット3px）で焚き火を囲む</h2>
<div class="scene"><canvas id="scene"></canvas></div>
<div id="sheets"></div>
<script>
const DATA=${JSON.stringify(out)};
const FIRE=${JSON.stringify({ rows: fire.frames[0], palette: fire.palette })};
const CHAIR=${JSON.stringify({ rows: chair.frames[0], palette: chair.palette })};
const NAMES={human:"人（今）",fox:"きつね",bear:"クマ",owl:"フクロウ"};
function draw(ctx,s,px,ox,oy,flip){s.rows.forEach((r,y)=>[...r].forEach((ch,x)=>{const c=s.palette[ch];if(!c||c==="transparent")return;ctx.fillStyle=c;const xx=flip?(r.length-1-x):x;ctx.fillRect(ox+xx*px,oy+y*px,px,px);}));}
const sc=document.getElementById("scene");sc.width=560;sc.height=110;const sx=sc.getContext("2d");
["human","fox","bear","owl"].forEach((k,i)=>{const ox=i<2?20+i*100:330+(i-2)*100;draw(sx,CHAIR,3,ox+30,40,i>=2);draw(sx,DATA[k][0],3,ox,20,i<2);});
draw(sx,FIRE,6,240,40,false);
const sheets=document.getElementById("sheets");
for(const k of Object.keys(DATA)){const h=document.createElement("h2");h.textContent=NAMES[k]+"（1ドット8px）";sheets.append(h);const row=document.createElement("div");row.className="row";
for(const s of DATA[k]){const f=document.createElement("figure");const c=document.createElement("canvas");c.width=28*8;c.height=26*8;draw(c.getContext("2d"),s,8,0,0,false);f.append(c,s.label);row.append(f);}sheets.append(row);}
</script>`,
);
console.log("ok");
