import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { expect, it } from "vitest";
import { buddySprite } from "../../lib/scene/buddy";
import { PIXEL_SPRITES, VISUAL_ASSET_IDS } from "../../lib/scene/sprites";
import { BUDDY_KINDS } from "../../lib/buddy";
const source = readFileSync(new URL("../../../scripts/buddy-prototype/gen.mts", import.meta.url), "utf8");
const reference = source.slice(source.indexOf("const HUMAN_HEAD"), source.indexOf("const POSES:")) + source.slice(source.indexOf("const base ="), source.indexOf("const out:"));
const prototype = runInNewContext(stripTypeScriptTypes(reference + `
 globalThis.result = (id, kind) => {
 const outfit = OUTFITS[kind + '-1']; const head = HEADS[kind];
 return { palette: {...base, ...head.palette, ...outfit.palette}, frames: PIXEL_SPRITES[id].frames.map(frame => {
 const rows = compose(frame, head, isClosed(frame)); return outfit.plaid ? plaid(rows) : rows;
 }) }; }; globalThis.result;`), { PIXEL_SPRITES, VISUAL_ASSET_IDS });
for (const kind of BUDDY_KINDS) {
  for (const id of Object.values(VISUAL_ASSET_IDS).filter((id) => id.startsWith("visual.buddy."))) {
    it(`${kind} ${id} の全コマが試作と一致し、28×26のまま再利用できる`, () => {
      const asset = buddySprite(id, kind);
      const expected = prototype(id, kind);
      expect(asset.frames).toEqual(expected.frames);
      expect(asset.palette).toEqual(expected.palette);
      expect(buddySprite(id, kind)).toBe(asset);
      for (const frame of asset.frames) {
        expect(frame).toHaveLength(26);
        expect(frame.every((row) => row.length === 28)).toBe(true);
      }
    });
  }
}
it("分からない種類はきつねにする", () => {
  expect(buddySprite(VISUAL_ASSET_IDS.buddyIdle, "unknown")).toBe(buddySprite(VISUAL_ASSET_IDS.buddyIdle, "fox"));
});
