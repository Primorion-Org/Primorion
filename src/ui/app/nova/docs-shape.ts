/** The shape of a Markdown text, without a screen: its blocks, kept up to date at each letter, and the pieces inside a line with the place of their marks. The rules are the ones of the page that is read. */
import { blockAt, type BlockKind, INLINE, ITEM, propertiesEnd } from "../markdown-blocks.ts";

/** From the line `first` to the one before `end`, counted from 0. Empty lines are in no block. */
export type Block = Readonly<{ kind: Exclude<BlockKind, "blank"> | "properties"; first: number; end: number }>;
export type Shape = Readonly<{ lines: readonly string[]; blocks: readonly Block[]; /** The line after the properties. */ top: number; /** The line with three marks still being written, or -1. */ loose: number }>;
const FENCES = /^\s*(?:`{3,}|~~~)/;
/** Three marks that are still being written do not swallow what is under them. */
const looseAt = (lines: readonly string[], caret: number) => caret >= 0 && FENCES.test(lines[caret] ?? "") && lines.reduce((n, l) => n + (FENCES.test(l) ? 1 : 0), 0) % 2 === 1 ? caret : -1;
export function shapeOf(lines: readonly string[], caret = -1): Shape {
  const top = propertiesEnd(lines), loose = looseAt(lines, caret), blocks: Block[] = top ? [{ kind: "properties", first: 0, end: top }] : [];
  walk(lines, top, loose, blocks, () => false); return { lines, blocks, top, loose };
}
function walk(lines: readonly string[], from: number, loose: number, out: Block[], stop: (line: number) => boolean): number {
  let i = from;
  while (i < lines.length && !stop(i)) { const { kind, end } = blockAt(lines, i); if (kind === "code" && i === loose) { out.push({ kind: "text", first: i, end: i + 1 }); i++; continue; } if (kind !== "blank") out.push({ kind, first: i, end }); i = end; }
  return i;
}
/** The first block that ends after this line, or how many there are. */
export function blockFrom(blocks: readonly Block[], line: number): number { let low = 0, high = blocks.length; while (low < high) { const mid = (low + high) >> 1; if (blocks[mid]!.end > line) high = mid; else low = mid + 1; } return low; }
/** The block that has this line, or null. */
export const blockOn = ({ blocks }: Shape, line: number): Block | null => { const b = blocks[blockFrom(blocks, line)]; return b && b.first <= line ? b : null; };
/** The lines from `from` to the one before `to` became `put`. Only the blocks near them are looked at again. */
export function reshape(old: Shape, from: number, to: number, put: readonly string[], caret = -1): Shape {
  const lines = put.length === to - from && put.length === 1 ? old.lines.with(from, put[0]!) : [...old.lines.slice(0, from), ...put, ...old.lines.slice(to)], by = put.length - (to - from);
  if (old.loose >= 0 || looseAt(lines, caret) >= 0 || propertiesEnd(lines) !== old.top || from < old.top) return shapeOf(lines, caret);
  // A block goes until a line that is not of it, so the one that ends right before the change is looked at too.
  const start = Math.max(blockFrom(old.blocks, from - 1), old.top ? 1 : 0), blocks = old.blocks.slice(0, start), first = old.blocks[start], after = from + put.length;
  const end = walk(lines, first ? Math.min(first.first, from) : from, -1, blocks, i => { if (i < after) return false; const same = old.blocks[blockFrom(old.blocks, i - by)]; return !same || same.first >= i - by; });
  const rest = old.blocks.slice(blockFrom(old.blocks, end - by)); for (const b of rest) blocks.push(by ? { kind: b.kind, first: b.first + by, end: b.end + by } : b);
  return { lines, blocks, top: old.top, loose: -1 };
}
/** The cursor went to another line. */
export const recaret = (old: Shape, caret: number): Shape => { const loose = looseAt(old.lines, caret); return loose === old.loose ? old : shapeOf(old.lines, caret); };

/** What an empty line is: the space between two blocks, or a place where the person writes. */
export function isGap({ lines, blocks }: Shape, line: number): boolean {
  if (line < 0 || line >= lines.length || lines[line]!.trim()) return false;
  const i = blockFrom(blocks, line), next = blocks[i], before = i ? blocks[i - 1]!.end : 0; if (next && next.first <= line) return false;
  const size = (next ? next.first : lines.length) - before;
  return next ? line === next.first - 1 || size > 2 && line === before && i > 0 : size > 1 && line === before && i > 0;
}

/** Where the block of this place begins, or the one after it. */
export function blockStart(text: string, at: number): number {
  const { lines, blocks } = shapeOf(text.split("\n")); let n = 0, from = 0; while (n < lines.length - 1 && from + lines[n]!.length < at) from += lines[n++]!.length + 1;
  const b = blocks[blockFrom(blocks, n)]; if (!b) return at; for (; n < b.first; n++) from += lines[n]!.length + 1; for (; n > b.first; n--) from -= lines[n - 1]!.length + 1; return from;
}

/* ---------- inside a line ---------- */
export type Token = Readonly<{ kind: "strong" | "em" | "del" | "mark" | "code" | "link" | "tag"; from: number; to: number; /** How many letters are mark, at each side. */ open: number; close: number; /** Where a link leads. */ target?: string }>;
const EVERY = new RegExp(INLINE.source, "g"), TAG = /<\/?[a-z][^>]*>/gi;
export function tokens(text: string, at = 0, out: Token[] = []): Token[] {
  let from = 0; const plain = (to: number) => { if (to > from) for (const m of text.slice(from, to).matchAll(TAG)) out.push({ kind: "tag", from: at + from + m.index, to: at + from + m.index + m[0].length, open: m[0].length, close: 0 }); };
  for (const m of text.matchAll(EVERY)) {
    const part = m[0], start = at + m.index, to = start + part.length; plain(m.index); from = m.index + part.length;
    if (part.startsWith("`")) { out.push({ kind: "code", from: start, to, open: 1, close: 1 }); continue; }
    const wiki = /^!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(part), link = /^(!?\[)([^\]]*)\]\(([^)]*)\)$/.exec(part);
    if (wiki) { const label = wiki[2] ?? wiki[1]!.split("/").pop()!; out.push({ kind: "link", from: start, to, open: part.length - 2 - label.length, close: 2, target: wiki[1]!.replace(/\\$/, "") }); continue; }
    if (link) { out.push({ kind: "link", from: start, to, open: link[1]!.length, close: part.length - link[1]!.length - link[2]!.length, target: link[3]!.replace(/\\$/, "") }); continue; }
    const size = /^(\*\*|~~|==)/.test(part) ? 2 : 1, kind = part.startsWith("**") ? "strong" : part.startsWith("~~") ? "del" : part.startsWith("==") ? "mark" : "em";
    out.push({ kind, from: start, to, open: size, close: size }); tokens(part.slice(size, -size), start + size, out);
  }
  plain(text.length); return out;
}

/* ---------- lists ---------- */
/** One line of a list. `mark`: where its text begins. A line that only goes on with the item has `kind` null. `x`: how far from the side its text is, as in the page. */
export type Item = Readonly<{ kind: "dot" | "number" | "task" | null; depth: number; x: number; mark: number; lead: number; number: number; done: boolean }>;
export function items(lines: readonly string[]): Item[] {
  const open: { indent: number; x: number; ordered: boolean; number: number }[] = [], out: Item[] = [];
  for (const line of lines) {
    const m = ITEM.exec(line);
    if (!m) { const lead = /^\s*/.exec(line)![0].length, last = out.at(-1); out.push({ kind: null, depth: open.length - 1, x: last?.x ?? 22, mark: lead, lead, number: 0, done: false }); continue; }
    const indent = m[1]!.replaceAll("\t", "    ").length; let same: (typeof open)[number] | undefined;
    while (open.length && open.at(-1)!.indent >= indent) same = open.pop();
    // The first item says what the whole list is, and from where it counts.
    const level = same ?? { indent, x: 0, ordered: /^\d/.test(m[2]!), number: parseInt(m[2]!, 10) - 1 }; level.number++;
    const task = /^\[([ xX])\]\s+/.exec(m[3]!), lead = m[1]!.length, mark = line.length - m[3]!.length; level.x = (open.at(-1)?.x ?? 0) + 22 - (task ? 20 : 0); open.push(level);
    out.push({ kind: task ? "task" : level.ordered ? "number" : "dot", depth: open.length - 1, x: level.x, mark: mark + (task?.[0].length ?? 0), lead, number: level.ordered ? level.number : 0, done: !!task && task[1] !== " " });
  }
  return out;
}
