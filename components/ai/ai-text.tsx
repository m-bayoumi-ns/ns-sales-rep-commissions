import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The AI's answer, written in a small Markdown subset: headings, paragraphs, bullet / numbered lists,
 * tables, **bold** and `code`. Rendered as React elements (never as HTML).
 */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    out.push(
      token.startsWith("**") ? (
        <strong key={i++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      ) : (
        <code key={i++} className="rounded bg-muted px-1 py-0.5 text-[0.85em]">
          {token.slice(1, -1)}
        </code>
      ),
    );
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r/g, "").split("\n");
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: "h", level: heading[1].length, text: heading[2] });
      continue;
    }
    if (line.trim().startsWith("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      i--;
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/;
    const numbered = /^\s*\d+[.)]\s+(.*)$/;
    const kind = bullet.test(line) ? "ul" : numbered.test(line) ? "ol" : null;
    if (kind) {
      const re = kind === "ul" ? bullet : numbered;
      const items: string[] = [];
      while (i < lines.length && re.test(lines[i])) items.push(re.exec(lines[i++])![1]);
      i--;
      blocks.push({ kind, items });
      continue;
    }
    const para = [line];
    while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,4}\s|\s*[-*•]\s|\s*\d+[.)]\s|\s*\|)/.test(lines[i + 1])) para.push(lines[++i]);
    blocks.push({ kind: "p", text: para.join("\n") });
  }
  return blocks;
}

export function AiText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2.5 text-sm leading-relaxed", className)}>
      {parseBlocks(text).map((block, i) => {
        if (block.kind === "h") return <p key={i} className="font-semibold text-foreground">{inline(block.text)}</p>;
        if (block.kind === "p")
          return (
            <p key={i} className="whitespace-pre-line">
              {inline(block.text)}
            </p>
          );
        if (block.kind === "table")
          return (
            <div key={i} className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/60">
                  <tr>
                    {block.head.map((cell, j) => (
                      <th key={j} className="px-2.5 py-1.5 text-start font-semibold whitespace-nowrap">
                        {inline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r} className="border-t">
                      {row.map((cell, j) => (
                        <td key={j} className="px-2.5 py-1.5 whitespace-nowrap tabular-nums">
                          {inline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        const List = block.kind === "ul" ? "ul" : "ol";
        return (
          <List key={i} className={cn("flex flex-col gap-1 ps-5", block.kind === "ul" ? "list-disc" : "list-decimal")}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Fragment>{inline(item)}</Fragment>
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
