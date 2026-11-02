import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseLegalMarkdown } from "@/lib/legal";

describe("規約の文書の読み取り", () => {
  it("見出し、引用、表、番号付きと番号なしの一覧、段落を分ける", () => {
    const blocks = parseLegalMarkdown(
      ["# 題", "", "> 注意", "", "本文", "", "| a | b |", "|---|---|", "| 1 | 2 |", "", "1. 一", "2. 二", "", "- 三"].join(
        "\n",
      ),
    );
    expect(blocks).toEqual([
      { type: "heading", level: 1, text: "題" },
      { type: "quote", text: "注意" },
      { type: "paragraph", text: "本文" },
      { type: "table", header: ["a", "b"], rows: [["1", "2"]] },
      { type: "list", ordered: true, items: ["一", "二"] },
      { type: "list", ordered: false, items: ["三"] },
    ]);
  });

  it.each(["terms", "privacy"])("%s.md に書式の記号が段落として残らない", (name) => {
    const source = readFileSync(join(import.meta.dirname, `../content/legal/${name}.md`), "utf8");
    const blocks = parseLegalMarkdown(source);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 1 });
    for (const block of blocks) {
      if (block.type === "paragraph") expect(block.text).not.toMatch(/^(#|>|\||-|\d+\.)/);
    }
  });
});
