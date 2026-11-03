import { PIXEL_SPRITES, VISUAL_ASSET_IDS, type VisualAssetId, type PixelSpriteAsset } from "./sprites";
import { buddyKind, type BuddyKind } from "../buddy";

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


const cache = new Map<string, PixelSpriteAsset>();

export function buddySprite(id: VisualAssetId, value?: unknown): PixelSpriteAsset {
  if (!id.startsWith("visual.buddy.")) return PIXEL_SPRITES[id];
  const kind: BuddyKind = buddyKind(value);
  const key = `${kind}:${id}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const outfit = OUTFITS[`${kind}-1`];
  const head = HEADS[kind];
  const asset = {
    id,
    palette: { ...base, ...head.palette, ...outfit.palette },
    frames: PIXEL_SPRITES[id].frames.map((frame) => {
      const rows = compose(frame, head, isClosed(frame));
      return outfit.plaid ? plaid(rows) : rows;
    }),
  };
  cache.set(key, asset);
  return asset;
}
