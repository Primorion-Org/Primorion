/** Where each block of a document begins and ends. The page and the editor cut the text by the same rule, so what is written has the shape of what is read. */
export type BlockKind = "code" | "title" | "rule" | "table" | "list" | "quote" | "text" | "blank" | /** A comment: it is in the file, and the page does not show it. */ "hidden";
export const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/, FENCE = /^\s*(`{3,}|~~~)\s*([\w#+-]*)/, TITLE = /^(#{1,6})\s+(.*?)\s*#*$/;
const ROW = /^\s*\|.*\|\s*$/, RULE = /^\s*([-*_]\s*){3,}$/;
const SPECIAL = /^(#{1,6}\s|\s*([-*+]|\d+[.)])\s|\s*(```|~~~)|>|\s*\|.*\|\s*$|\s*([-*_]\s*){3,}$)/;

/** The pieces of a line that have marks around them. Strong ends in its last stars, so `***both***` is strong and slanted. */
export const INLINE = /(`[^`]+`|!?\[\[[^\]]+\]\]|!?\[[^\]]*\]\([^)]*\)|\*\*.+?\*\*(?!\*)|~~.+?~~|==.+?==|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*])|(?<!\w)_[^_\s](?:[^_]*[^_\s])?_(?!\w))/;
/** The line after the properties that begin a document, or 0 without them. */
export const propertiesEnd = (lines: readonly string[]): number => lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0;
/** The block that begins in this line, and the line after it. */
export function blockAt(lines: readonly string[], start: number): Readonly<{ kind: BlockKind; end: number }> {
  const line = lines[start]!, fence = FENCE.exec(line);
  const until = (kind: BlockKind, goes: (l: string) => boolean) => { let end = start + 1; while (end < lines.length && goes(lines[end]!)) end++; return { kind, end }; };
  if (/^\s*<!--/.test(line)) { let end = start; while (end < lines.length && !lines[end]!.includes("-->")) end++; return { kind: "hidden", end: Math.min(end + 1, lines.length) }; }
  if (fence) { const { end } = until("code", l => !l.trim().startsWith(fence[1]!)); return { kind: "code", end: Math.min(end + 1, lines.length) }; }
  if (TITLE.test(line)) return { kind: "title", end: start + 1 };
  if (RULE.test(line)) return { kind: "rule", end: start + 1 };
  if (ROW.test(line)) return until("table", l => ROW.test(l));
  if (ITEM.test(line)) return until("list", l => !!l.trim() && (ITEM.test(l) || /^\s+/.test(l)));
  if (line.startsWith(">")) return until("quote", l => l.startsWith(">"));
  if (!line.trim()) return { kind: "blank", end: start + 1 };
  return until("text", l => !!l.trim() && !SPECIAL.test(l));
}
