import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { parseLegalMarkdown, type LegalBlock } from "@/lib/legal";
import styles from "./LegalDocument.module.css";

function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, index) => {
    if (part.startsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.level}` as const;
      return <Tag>{inline(block.text)}</Tag>;
    }
    case "paragraph":
      return <p>{inline(block.text)}</p>;
    case "quote":
      return <p className={styles.notice}>{inline(block.text)}</p>;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag>
          {block.items.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={index}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <td key={index}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function LegalDocument({ name }: { name: "terms" | "privacy" }) {
  const source = readFileSync(join(process.cwd(), "content/legal", `${name}.md`), "utf8");

  return (
    <main>
      <article className={styles.document}>
        {parseLegalMarkdown(source).map((block, index) => (
          <Block key={index} block={block} />
        ))}
        <Link href="/">戻る</Link>
      </article>
    </main>
  );
}
