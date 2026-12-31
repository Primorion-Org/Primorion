/** The work of the editor of documents on the text itself, without a screen: the marks of Markdown, the steps to take back, and what differs between two versions. */

export type Spot = Readonly<{ text: string; start: number; end: number }>;
const swap = (text: string, from: number, to: number, by: string) => text.slice(0, from) + by + text.slice(to);

/* ---------- steps that can be taken back ---------- */
type Range = readonly [number, number];
type Step = { at: number; removed: string; inserted: string; before: Range; after: Range; time: number; kind: "type" | "erase" | "other" };
/** Only what changed is kept, so a long document does not fill the memory. Letters typed in a row are one step for each word. */
export class Steps {
  private past: Step[] = [];
  private next: Step[] = [];
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.next.length > 0; }
  clear(): void { this.past = []; this.next = []; }
  add(old: string, text: string, before: Range, after: Range, now = Date.now()): void {
    if (old === text) return;
    // The change begins where the cursor was: in “aaa” nothing else says which letter came.
    const most = Math.min(old.length, text.length), limit = Math.min(most, before[0], after[0]);
    let at = 0, end = 0;
    // In big pieces first: a long document is compared at each letter.
    for (; at + 4096 <= limit && old.slice(at, at + 4096) === text.slice(at, at + 4096);) at += 4096;
    while (at < limit && old[at] === text[at]) at++;
    for (; end + 4096 <= most - at && old.slice(old.length - end - 4096, old.length - end) === text.slice(text.length - end - 4096, text.length - end);) end += 4096;
    while (end < most - at && old[old.length - 1 - end] === text[text.length - 1 - end]) end++;
    const removed = old.slice(at, old.length - end), inserted = text.slice(at, text.length - end), last = this.past.at(-1);
    const kind = !removed && inserted.length <= 2 && !inserted.includes("\n") ? "type" : !inserted && removed.length === 1 && removed !== "\n" ? "erase" : "other";
    if (last && !this.next.length && last.kind === kind && kind !== "other" && now - last.time < 1200) {
      if (kind === "type" && at === last.at + last.inserted.length && !(/\s$/.test(last.inserted) && !/^\s/.test(inserted))) { last.inserted += inserted; last.after = after; last.time = now; return; }
      if (kind === "erase" && (at + 1 === last.at || at === last.at)) { last.removed = at === last.at ? last.removed + removed : removed + last.removed; last.at = at; last.after = after; last.time = now; return; }
    }
    this.next = []; this.past.push({ at, removed, inserted, before, after, time: now, kind });
    if (this.past.length > 1000) this.past.shift();
  }
  undo(text: string): Spot | null { const s = this.past.pop(); if (!s) return null; this.next.push(s); return { text: swap(text, s.at, s.at + s.inserted.length, s.removed), start: s.before[0], end: s.before[1] }; }
  redo(text: string): Spot | null { const s = this.next.pop(); if (!s) return null; this.past.push(s); s.time = 0; return { text: swap(text, s.at, s.at + s.removed.length, s.inserted), start: s.after[0], end: s.after[1] }; }
}

/* ---------- marks ---------- */
/** What begins a line and is not its text: spaces, quote, list, task and title. */
const LEAD = /^(\s*)((?:> ?)*)((?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)?/;
export const lead = (line: string) => LEAD.exec(line)![0].length;
const run = (text: string, at: number, step: 1 | -1) => { let n = 0; while (text[step === 1 ? at + n : at - 1 - n] === "*") n++; return n; };
/** Whether what is between these two places already has the mark around it. One star is slanted, two are strong, three are both. */
const hasMark = (text: string, start: number, end: number, mark: string) => {
  if (!mark.startsWith("*")) return text.slice(start - mark.length, start) === mark && text.startsWith(mark, end);
  const n = Math.min(run(text, start, -1), run(text, end, 1)); return mark === "**" ? n >= 2 : n % 2 === 1;
};
/** The cursor is right before the mark that closes what was just written: the same key goes out of it, and does not take it away. */
const closes = (text: string, at: number, mark: string) => {
  if (!text.startsWith(mark, at) || /[\s*]/.test(text[at - 1] ?? " ")) return false;
  const star = mark.startsWith("*"), own = (n: number) => n === mark.length || n === 3, before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
  return (!star || own(run(text, at, 1))) && (star ? [...before.replace(/^\s*\*\s/, "").matchAll(/\*+/g)].filter(m => own(m[0].length)).length : before.split(mark).length - 1) % 2 === 1;
};
/** Puts the mark around what is chosen, or around the word of the cursor, or takes it away. */
export function wrap({ text, start, end }: Spot, mark: "**" | "*" | "`" | "~~"): Spot {
  if (start === end) {
    if (closes(text, start, mark)) return { text, start: start + mark.length, end: start + mark.length };
    while (start > 0 && /[\p{L}\p{N}]/u.test(text[start - 1]!)) start--;
    while (end < text.length && /[\p{L}\p{N}]/u.test(text[end]!)) end++;
    if (start === end) return hasMark(text, start, end, mark) ? { text: swap(text, start - mark.length, end + mark.length, ""), start: start - mark.length, end: start - mark.length } : { text: swap(text, start, end, mark + mark), start: start + mark.length, end: start + mark.length };
  }
  // Each line by itself: a mark does not go through two paragraphs, and what begins a line stays out of it.
  const pieces: [number, number][] = [];
  for (let at = start; at <= end;) {
    const stop = text.indexOf("\n", at) < 0 ? end : Math.min(end, text.indexOf("\n", at)), from = text.lastIndexOf("\n", at - 1) + 1, line = text.slice(from, stop);
    let a = Math.max(at, from + lead(line)), b = stop;
    while (a < b && /\s/.test(text[a]!)) a++;
    while (b > a && /\s/.test(text[b - 1]!)) b--;
    // Chosen together with its own marks.
    const own = text.slice(a, b), size = mark.length;
    if (own.length > 2 * size && own.startsWith(mark) && own.endsWith(mark) && hasMark(text, a + (mark === "*" ? run(own, 0, 1) : size), b - (mark === "*" ? run(own, own.length, -1) : size), mark)) { a += size; b -= size; }
    // Or with only one of them.
    else if (own.length > size && own.endsWith(mark) && !own.startsWith(mark) && text.slice(a - size, a) === mark) b -= size;
    else if (own.length > size && own.startsWith(mark) && !own.endsWith(mark) && text.startsWith(mark, b)) a += size;
    if (a < b) pieces.push([a, b]);
    if (stop >= end) break;
    at = stop + 1;
  }
  if (!pieces.length) return { text, start, end };
  const off = pieces.every(([a, b]) => hasMark(text, a, b, mark)), size = off ? -mark.length : mark.length;
  let out = text;
  for (const [a, b] of pieces.toReversed()) out = off ? swap(swap(out, b, b + mark.length, ""), a - mark.length, a, "") : swap(swap(out, b, b, mark), a, a, mark);
  return { text: out, start: pieces[0]![0] + size, end: pieces.at(-1)![1] + size * (2 * pieces.length - 1) };
}
export type LineKind = "text" | "h1" | "h2" | "h3" | "list" | "numbers" | "task" | "quote";
const kindOfLine = (line: string): LineKind => { const title = /^(#{1,6})\s/.exec(line); return title ? (["h1", "h2", "h3"] as const)[Math.min(title[1]!.length, 3) - 1]! : /^\s*[-*+]\s+\[[ xX]\]\s/.test(line) ? "task" : /^\s*[-*+]\s/.test(line) ? "list" : /^\s*\d+[.)]\s/.test(line) ? "numbers" : /^\s*>/.test(line) ? "quote" : "text"; };
const around = (text: string, start: number, end: number): Range => { const from = text.lastIndexOf("\n", start - 1) + 1; if (end > start && text[end - 1] === "\n") end--; const to = text.indexOf("\n", end); return [from, to < 0 ? text.length : to]; };
/** What the line of the cursor is, for the bar to show. */
export const lineKind = ({ text, start }: Spot): LineKind => { const [a, b] = around(text, start, start); return kindOfLine(text.slice(a, b)); };
/** Turns the lines chosen into this, or back into plain text when they already are. */
export function lines({ text, start, end }: Spot, kind: LineKind): Spot {
  const [from, to] = around(text, start, end), all = text.slice(from, to).split("\n"), full = all.filter(l => l.trim()), off = kind !== "text" && full.length > 0 && full.every(l => kindOfLine(l) === kind);
  let n = 0, first = 0;
  const next = all.map((line, i) => {
    if (!line.trim() && all.length > 1) return line;
    const indent = /^\s*/.exec(line)![0], clean = line.slice(indent.length).replace(kind === "quote" ? /^> ?/ : /^(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|> ?)/, "");
    const mark = off || kind === "text" ? "" : { h1: "# ", h2: "## ", h3: "### ", list: "- ", numbers: `${++n}. `, task: "- [ ] ", quote: "> " }[kind], done = (["h1", "h2", "h3"].includes(kind) ? "" : indent) + mark + clean;
    if (!i) first = done.length - line.length;
    return done;
  }).join("\n");
  const out = swap(text, from, to, next);
  return start === end ? { text: out, start: Math.max(from, start + first), end: Math.max(from, start + first) } : { text: out, start: from, end: from + next.length };
}
/** A word becomes code in the line. Many lines become a block. */
export function code(spot: Spot): Spot {
  const { text, start, end } = spot;
  if (!text.slice(start, end).includes("\n")) return wrap(spot, "`");
  const [from, to] = around(text, start, end), inside = text.slice(from, to), own = /^(`{3,})[^\n]*\n([\s\S]*?)\n?\1$/.exec(inside);
  const fence = "`".repeat(Math.max(3, ...[...inside.matchAll(/`{3,}/g)].map(m => m[0].length + 1))), next = own ? own[2]! : `${fence}\n${inside}\n${fence}`;
  return { text: swap(text, from, to, next), start: from, end: from + next.length };
}
/** The languages with colours, for the box of code: what goes after the three marks, and how it is called. */
export const LANGUAGES = [["", "Só texto"], ["sql", "SQL"], ["cs", "C#"], ["ts", "TypeScript"], ["js", "JavaScript"], ["json", "JSON"], ["html", "HTML"], ["css", "CSS"], ["py", "Python"], ["java", "Java"], ["go", "Go"], ["php", "PHP"], ["yaml", "YAML"], ["xml", "XML"], ["sh", "Terminal (bash)"], ["ps1", "PowerShell"]] as const;
/** Something with lines of its own: what is around it stays apart by an empty line. */
function apart({ text, start, end }: Spot, made: string, from: number, to: number): Spot {
  const before = text.slice(0, start).replace(/[ \t]*$/, ""), after = text.slice(end), top = !before ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n", bottom = !after ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n", at = before.length + top.length;
  return { text: `${before}${top}${made}${bottom}${after}`, start: at + from, end: at + to };
}
/** A box of code, with what is chosen inside it. The cursor stays in it. */
export function codeBox(spot: Spot, language: string): Spot {
  const inside = spot.text.slice(spot.start, spot.end).replace(/^\n+|\n+$/g, ""), fence = "`".repeat(Math.max(3, ...[...inside.matchAll(/`{3,}/g)].map(m => m[0].length + 1))), first = `${fence}${language}\n`;
  return apart(spot, `${first}${inside}\n${fence}`, first.length, first.length + inside.length);
}
export function table(spot: Spot): Spot { return apart(spot, "| Coluna 1 | Coluna 2 |\n| --- | --- |\n|  |  |", 2, 10); }
export function rule(spot: Spot): Spot { const made = apart({ ...spot, start: spot.end }, "---", 3, 3), at = Math.min(made.text.length, made.start + 2); return { ...made, start: at, end: at }; }
export function link({ text, start, end }: Spot, label: string, address: string): Spot {
  const to = address.trim().replace(/[ ()<>]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`), made = `[${label.trim().replace(/[[\]]/g, "") || to}](${to})`;
  return { text: swap(text, start, end, made), start: start + made.length, end: start + made.length };
}
/** Enter inside a list goes on with it. In an item without anything, the list ends. Null: an ordinary line. */
export function enter({ text, start, end }: Spot): Spot | null {
  if (start !== end) return null;
  const [from, to] = around(text, start, start), line = text.slice(from, to), box = /^(\s*)(`{3,}|~~~)[\w#+-]*\s*$/.exec(line);
  // Three marks and Enter: the box is closed by itself, unless this line is the one that closes another.
  if (box && start === to && text.slice(0, from).split("\n").filter(l => /^\s*(?:`{3,}|~~~)/.test(l)).length % 2 === 0 && text.slice(to).split("\n").filter(l => /^\s*(?:`{3,}|~~~)/.test(l)).length % 2 === 0) return { text: swap(text, start, start, `\n${box[1]}\n${box[1]}${box[2]}`), start: start + 1 + box[1]!.length, end: start + 1 + box[1]!.length };
  const found = /^(\s*)(?:([-*+])(\s+)(\[[ xX]\]\s+)?|(\d{1,9})([.)])(\s+)|(>) ?)/.exec(line);
  if (!found || start < from + found[0].length) return null;
  if (!line.slice(found[0].length).trim()) return { text: swap(text, from, to, ""), start: from, end: from };
  const [, indent, dot, gap, task, number, after, space] = found, mark = `\n${indent}${dot ? `${dot}${gap}${task ? "[ ] " : ""}` : number ? `${Number(number) + 1}${after}${space}` : "> "}`;
  return { text: swap(text, start, start, mark), start: start + mark.length, end: start + mark.length };
}
/** Tab moves the items of a list. Null outside of one, where Tab goes to the next button, as in the rest of the program. */
export function indent({ text, start, end }: Spot, back: boolean): Spot | null {
  const [from, to] = around(text, start, end), all = text.slice(from, to).split("\n");
  if (!all.every(l => !l.trim() || /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(l))) return null;
  const next = all.map(l => !l.trim() ? l : back ? l.replace(/^(?: {1,2}|\t)/, "") : `  ${l}`), first = next[0]!.length - all[0]!.length, joined = next.join("\n");
  return { text: swap(text, from, to, joined), start: Math.max(from, start + first), end: Math.max(from, end + joined.length - (to - from)) };
}

/* ---------- blocks ---------- */
/** Room for a new piece here: an empty line on each side of it. */
export function room(text: string, at: number): Readonly<{ text: string; at: number }> {
  const before = text.slice(0, at), after = text.slice(at), top = !before.trim() || /\n[ \t]*\n[ \t]*$/.test(before) ? "" : /\n[ \t]*$/.test(before) ? "\n" : "\n\n", bottom = !after.trim() || /^[ \t]*\n[ \t]*\n/.test(after) ? "" : /^[ \t]*\n/.test(after) ? "\n" : "\n\n";
  return { text: before + top + bottom + after, at: at + top.length };
}
/** These are never glued to what is beside them: a box of code without its last line would swallow the rest. */
const whole = (kind: string) => !["text", "title", "list", "quote"].includes(kind);
/** Backspace at the beginning of a block, or Delete at the end of the one before: what goes away for the two to be one. Or only the place where the cursor goes. */
export const join = (a: Readonly<{ kind: string; end: number }>, b: Readonly<{ kind: string; start: number; text: string }>, back: boolean): Range | number => whole(a.kind) || whole(b.kind) ? back ? a.end : b.start : [a.end, b.start + lead(b.text)];

/* ---------- what differs ---------- */
export type DiffLine = Readonly<{ kind: "same" | "mine" | "file"; text: string }>;
/** Line by line: what is only in the text of the person, and what is only in the file. */
export function compare(mine: string, file: string): DiffLine[] {
  const a = mine.split("\n"), b = file.split("\n");
  let first = 0, last = 0;
  while (first < a.length && first < b.length && a[first] === b[first]) first++;
  while (last < Math.min(a.length, b.length) - first && a[a.length - 1 - last] === b[b.length - 1 - last]) last++;
  const x = a.slice(first, a.length - last), y = b.slice(first, b.length - last), out: DiffLine[] = a.slice(0, first).map(text => ({ kind: "same", text }));
  if (x.length * y.length > 1_000_000) out.push(...x.map(text => ({ kind: "mine" as const, text })), ...y.map(text => ({ kind: "file" as const, text })));
  else {
    const w = y.length + 1, best = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) best[i * w + j] = x[i] === y[j] ? best[(i + 1) * w + j + 1]! + 1 : Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!);
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ kind: "same", text: x[i]! }); i++; j++; }
      else if (i < x.length && (j >= y.length || best[(i + 1) * w + j]! >= best[i * w + j + 1]!)) out.push({ kind: "mine", text: x[i++]! });
      else out.push({ kind: "file", text: y[j++]! });
    }
  }
  return [...out, ...a.slice(a.length - last).map(text => ({ kind: "same" as const, text }))];
}

/** Where these words are, with capitals and accents counted as the plain letters. At most a thousand places. */
export function places(text: string, words: string): Range[] {
  const plain = (s: string) => s.replace(/[\u00C0-\u024F]/g, c => c.normalize("NFD")[0]!); if (!words) return [];
  return [...plain(text).matchAll(new RegExp(plain(words).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"))].slice(0, 1000).map(m => [m.index, m.index + m[0].length]);
}
