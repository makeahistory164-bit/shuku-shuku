// 文面を確定、変更したら変える。参加するときに記録する（W-25）
export const TERMS_VERSION = "draft-2026-11";

export type LegalBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "quote"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; header: string[]; rows: string[][] };

const LIST_ITEM = /^(?:(\d+)\.|-) (.*)$/;

function tableCells(line: string) {
  return line
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

// web/content/legal の文書で使う書式だけを扱う
export function parseLegalMarkdown(source: string): LegalBlock[] {
  const lines = source.split("\n");
  const blocks: LegalBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    const listItem = LIST_ITEM.exec(line);

    if (line.trim() === "") {
      i += 1;
    } else if (heading) {
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      i += 1;
    } else if (line.startsWith("> ")) {
      blocks.push({ type: "quote", text: line.slice(2) });
      i += 1;
    } else if (line.startsWith("|")) {
      const header = tableCells(line);
      const rows: string[][] = [];
      // 2行目は区切り線
      i += 2;
      while (i < lines.length && lines[i].startsWith("|")) {
        rows.push(tableCells(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", header, rows });
    } else if (listItem) {
      const ordered = listItem[1] !== undefined;
      const items: string[] = [];
      while (i < lines.length) {
        const item = LIST_ITEM.exec(lines[i]);
        if (!item || (item[1] !== undefined) !== ordered) break;
        items.push(item[2]);
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
    } else {
      blocks.push({ type: "paragraph", text: line });
      i += 1;
    }
  }

  return blocks;
}
