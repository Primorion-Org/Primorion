/** The page that is written as it is read: one editor for the whole document, on CodeMirror. The text is always the one of the file. What is drawn over it changes only the look: a mark shows up when the cursor touches its piece, and goes away after it. Nothing here scrolls by itself. The rules of the blocks are in docs-shape.ts, and who keeps the text and what can be taken back is docs-edit.tsx. */
import { standardKeymap } from "@codemirror/commands";
import { Annotation, type ChangeSpec, EditorSelection, EditorState, Prec, type Range, type SelectionRange, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, type MouseSelectionStyle, placeholder, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { paint } from "../code.ts";
import { ALSO, NOTES } from "../markdown.tsx";
import { blockAt, FENCE, TITLE } from "../markdown-blocks.ts";
import { type Block, blockFrom, blockOn, isGap, type Item, items, recaret, reshape, type Shape, shapeOf, tokens } from "./docs-shape.ts";
import { enter, indent, join, lead, room, type Spot } from "./docs-text.ts";

type Lead = (target: string) => (() => void) | null;
/** The change came from outside of the letters typed: who asked for it already knows. */
const Own = Annotation.define<boolean>();
const setSeen = StateEffect.define<Readonly<{ focus?: boolean; held?: boolean }>>(), again = StateEffect.define<null>(), setSpare = StateEffect.define<number>(), setFound = StateEffect.define<readonly [number, number] | null>();

/* ---------- what the editor knows of the text ---------- */
const shape = StateField.define<Shape>({
  create: s => shapeOf(s.doc.toString().split("\n")),
  update(old, tr) {
    const caret = tr.newSelection.main.empty ? tr.newDoc.lineAt(tr.newSelection.main.head).number - 1 : -1;
    if (!tr.docChanged) return tr.selection ? recaret(old, caret) : old;
    let a = Infinity, b = 0, to = 0; tr.changes.iterChangedRanges((fromA, toA, _from, toB) => { a = Math.min(a, fromA); b = Math.max(b, toA); to = Math.max(to, toB); });
    const first = tr.startState.doc.lineAt(a).number - 1, last = tr.newDoc.lineAt(to).number;
    return reshape(old, first, tr.startState.doc.lineAt(b).number, tr.newDoc.slice(tr.newDoc.line(first + 1).from, tr.newDoc.line(last).to).toString().split("\n"), caret);
  },
});
/** What the marks look at to show up: the cursor, while the text has the focus. With the button of the mouse held nothing moves under it. */
type Seen = Readonly<{ focus: boolean; held: boolean; sel: SelectionRange; /** What the search is at: its piece is open too. */ found: SelectionRange | null }>;
const seen = StateField.define<Seen>({
  create: s => ({ focus: false, held: false, sel: s.selection.main, found: null }),
  update(old, tr) {
    let { focus, held } = old, found = old.found?.map(tr.changes) ?? null; for (const e of tr.effects) if (e.is(setFound)) found = e.value && EditorSelection.range(...e.value); else if (e.is(setSeen)) { focus = e.value.focus ?? focus; held = e.value.held ?? held; }
    const sel = held ? tr.docChanged ? old.sel.map(tr.changes) : old.sel : tr.newSelection.main; return focus === old.focus && held === old.held && sel.eq(old.sel) && (found ? !!old.found?.eq(found) : !old.found) ? old : { focus, held, sel, found };
  },
});
const touches = ({ focus, sel, found }: Seen, from: number, to: number) => focus && sel.from <= to && sel.to >= from || !!found && found.from <= to && found.to >= from;
/** Lines at the end that are only on the screen, so there is where to write under a table. They enter the text with the first letter. */
const spare = StateField.define<number>({ create: () => 0, update(old, tr) { for (const e of tr.effects) if (e.is(setSpare)) return e.value; return tr.docChanged ? 0 : old; } });
const found = StateField.define<DecorationSet>({ create: () => Decoration.none, update(old, tr) { for (const e of tr.effects) if (e.is(setFound)) return e.value ? Decoration.set(Decoration.mark({ class: "docv-found" }).range(...e.value)) : Decoration.none; return old.map(tr.changes); }, provide: f => EditorView.decorations.from(f) });
const textOf = (s: EditorState) => s.doc.sliceString(0, s.doc.length - s.field(spare));
/** Where the text of this line begins, after the marks that say what the line is. */
const startOf = (s: EditorState, n: number): number => { const all = s.field(shape), b = blockOn(all, n); return b && (b.kind === "title" || b.kind === "list" || b.kind === "quote") ? lead(all.lines[n]!) : 0; };
const lineOf = (s: EditorState, at: number) => s.doc.lineAt(at).number - 1;

/* ---------- pieces that are drawn in place of their text ---------- */
/** Where each letter of a table is in the text, so a click finds it. */
const places = new WeakMap<Node, readonly number[]>();
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, name = "", ...inside: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (name) e.className = name; e.append(...inside); return e; };
/** The same letters of the page that is read. `at`: the place of each letter in the text. */
function drawn(text: string, at: readonly number[], leads: Lead): Node[] {
  const all = tokens(text), draw = (from: number, to: number, i: number): Node[] => {
    const out: Node[] = [], word = (a: number, b: number) => { if (b > a) { const t = document.createTextNode(text.slice(a, b)); places.set(t, at.slice(a, b + 1)); out.push(t); } };
    for (; i < all.length && all[i]!.from < to; i++) {
      const t = all[i]!; if (t.from < from) continue; word(from, t.from); from = t.to;
      if (t.kind === "tag") { if (/^<br/i.test(text.slice(t.from, t.to))) out.push(document.createTextNode(" ")); continue; }
      const inside = draw(t.from + t.open, t.to - t.close, i + 1); out.push(t.kind === "link" ? linkOf(t.target!, leads, inside) : el(t.kind, "", ...inside));
    }
    word(from, to); return out;
  };
  return draw(0, text.length, 0);
}
const linkLook = (target: string, leads: Lead): Record<string, string> => leads(target) ? { class: "docv-link docv-go", role: "button", "data-to": target } : { class: "docv-link", title: target };
const linkOf = (target: string, leads: Lead, inside: Node[]) => { const e = el("span", "", ...inside); for (const [k, v] of Object.entries(linkLook(target, leads))) e.setAttribute(k, v); return e; };
function tableOf(rows: readonly string[], from: number, leads: Lead): HTMLElement {
  let at = from;
  const cells = rows.map(row => { const out: { text: string; at: number[]; }[] = [], start = at + row.length - row.trimStart().length + 1, inside = row.trim().slice(1, -1); let go = 0; for (const cell of inside.split(/(?<!\\)\|/)) { const pad = cell.length - cell.trimStart().length, own = cell.trim(), text: string[] = [], where: number[] = []; for (let i = 0; i < own.length; i++) { if (own[i] === "\\" && own[i + 1] === "|") i++; text.push(own[i]!); where.push(start + go + pad + i); } where.push(start + go + pad + own.length); out.push({ text: text.join(""), at: where }); go += cell.length + 1; } at += row.length + 1; return out; });
  const line = (tag: "th" | "td", all: (typeof cells)[number]) => el("tr", "", ...all.map(c => { const e = el(tag, "", ...drawn(c.text, c.at, leads)); places.set(e, [c.at.at(-1)!]); return e; }));
  return el("div", "scroll", el("table", "", el("thead", "", line("th", cells[0]!)), el("tbody", "", ...cells.slice(1).filter(r => !r.every(c => /^:?-+:?$/.test(c.text))).map(r => line("td", r)))));
}
function propertiesOf(rows: readonly string[]): HTMLElement | null {
  const all = rows.slice(1, -1).flatMap(l => { const m = /^([\w-]+):\s*(.+)$/.exec(l); return m && m[1] !== "title" ? [[m[1]!, m[2]!.replace(/^["']|["']$/g, "")] as const] : []; });
  return all.length ? el("dl", "properties", ...all.map(([key, value]) => el("div", "", el("dt", "", key), el("dd", "", ...(/^\[.*\]$/.test(value) ? value.slice(1, -1).split(",").map(v => el("span", "tag", v.trim())) : [value]))))) : null;
}
/** The blocks that are on the screen as a page now, by their text: one that opens to be written takes the height that it had. */
type Drawn = Map<string, HTMLElement>;
class Frame extends WidgetType {
  readonly is: Readonly<{ kind: Block["kind"]; text: string; near: boolean; on: Drawn; leads: Lead }>;
  constructor(is: Frame["is"]) { super(); this.is = is; }
  override eq(o: Frame) { return o.is.kind === this.is.kind && o.is.text === this.is.text && o.is.near === this.is.near && o.is.leads === this.is.leads; }
  override get estimatedHeight() { return this.is.kind === "table" ? (this.is.text.split("\n").length - 1) * 42.5 : 24; }
  override toDOM() {
    const rows = this.is.text.split("\n"), quiet = (said: string) => { const e = el("small", "docv-quiet", said); e.title = this.is.text.slice(0, 300); return e; };
    const inside = this.is.kind === "table" ? tableOf(rows, 0, this.is.leads) : this.is.kind === "properties" ? propertiesOf(rows) ?? quiet("Propriedades do documento") : quiet("Comentário: fica no arquivo e não aparece na leitura");
    const e = el("div", `markdown docv-frame${this.is.near ? " docv-near" : ""}`, inside); this.is.on.set(this.is.text, inside); return e;
  }
  override destroy(dom: HTMLElement) { if (this.is.on.get(this.is.text) === dom.firstChild) this.is.on.delete(this.is.text); }
  override ignoreEvent() { return false; }
}
type Open = Readonly<{ from: number; tall: number }>;
type Frames = Readonly<{ deco: DecorationSet; /** The ones that are text now, and how tall each line of them is. */ open: readonly Open[] }>;
const framed = new WeakMap<readonly Block[], readonly (readonly [Block, boolean])[]>();
const framesOf = (blocks: readonly Block[]) => { let all = framed.get(blocks); if (!all) framed.set(blocks, all = blocks.flatMap((b, i) => b.kind === "table" || b.kind === "properties" || b.kind === "hidden" ? [[b, i > 0 && blocks[i - 1]!.end === b.first] as const] : [])); return all; };
const frames = (on: Drawn, leads: Lead) => {
  const make = (s: EditorState, old: readonly Open[]): Frames => {
    const all = s.field(shape), look = s.field(seen), out: Range<Decoration>[] = [], open: Open[] = [];
    for (const [b, near] of framesOf(all.blocks)) {
      const from = s.doc.line(b.first + 1).from, to = s.doc.line(b.end).to;
      if (touches(look, from, to)) { const was = old.find(o => o.from === from); open.push(was ?? { from, tall: (on.get(all.lines.slice(b.first, b.end).join("\n"))?.getBoundingClientRect().height ?? 0) / (b.end - b.first) }); }
      else out.push(Decoration.replace({ widget: new Frame({ kind: b.kind, text: all.lines.slice(b.first, b.end).join("\n"), near, on, leads }), block: true }).range(from, to));
    }
    return { deco: Decoration.set(out), open };
  };
  return StateField.define<Frames>({
    create: s => make(s, []),
    update(old, tr) { const was = tr.startState; if (!tr.docChanged && was.field(seen) === tr.state.field(seen) && was.field(shape) === tr.state.field(shape) && !tr.effects.some(e => e.is(again))) return old; return make(tr.state, tr.docChanged ? old.open.map(o => ({ ...o, from: tr.changes.mapPos(o.from, -1) })) : old.open); },
    provide: f => EditorView.decorations.from(f, v => v.deco),
  });
};
/** The dot or the number of an item, drawn by the browser as in any list. */
class Dot extends WidgetType {
  readonly is: Readonly<{ look: string; number: number; x: number }>;
  constructor(is: Dot["is"]) { super(); this.is = is; }
  override eq(o: Dot) { return o.is.look === this.is.look && o.is.number === this.is.number && o.is.x === this.is.x; }
  override toDOM() { const li = el("li"), e = el("span", "docv-dot", li); li.style.listStyleType = this.is.look; li.value = this.is.number; e.style.left = `${this.is.x}px`; return e; }
  override ignoreEvent() { return false; }
}
class Box extends WidgetType {
  readonly is: Readonly<{ done: boolean }>;
  constructor(is: Box["is"]) { super(); this.is = is; }
  override eq(o: Box) { return o.is.done === this.is.done; }
  override toDOM() { const e = el("input", "docv-box"); e.type = "checkbox"; e.checked = this.is.done; e.tabIndex = -1; e.setAttribute("aria-label", this.is.done ? "Feito" : "Pendente"); return e; }
  override updateDOM(dom: HTMLElement) { (dom as HTMLInputElement).checked = this.is.done; dom.setAttribute("aria-label", this.is.done ? "Feito" : "Pendente"); return true; }
  override ignoreEvent() { return false; }
}
class Word extends WidgetType {
  readonly is: Readonly<{ text: string; name: string }>;
  constructor(is: Word["is"]) { super(); this.is = is; }
  override eq(o: Word) { return o.is.text === this.is.text && o.is.name === this.is.name; }
  override toDOM() { return el("span", this.is.name, this.is.text); }
  override ignoreEvent() { return false; }
}

/* ---------- the look of the lines on the screen ---------- */
/** The box of a task, and the space after it. */
const BOX = 24;
const HIDE = Decoration.replace({}), RAW = Decoration.mark({ class: "docv-raw" }), ASIDE = Decoration.mark({ class: "docv-raw docv-aside" });
const MARKS = { strong: Decoration.mark({ tagName: "strong" }), em: Decoration.mark({ tagName: "em" }), del: Decoration.mark({ tagName: "del" }), mark: Decoration.mark({ tagName: "mark" }), code: Decoration.mark({ tagName: "code" }) };
/** A line, or what is left of it after the mark of a quote. `at`: where it begins in the text. */
type Row = Readonly<{ n: number; from: number; at: number; text: string }>;
type Around = Readonly<{ x: number; bars: readonly number[]; quote: boolean }>;
function look(view: EditorView, open: readonly Open[], leads: Lead): DecorationSet {
  const { state } = view, all = state.field(shape), eyes = state.field(seen), out: Range<Decoration>[] = [], a = lineOf(state, view.viewport.from), b = lineOf(state, view.viewport.to);
  const lines = new Map<number, { from: number; names: string[]; style: string[]; title?: number }>();
  const line = (r: Row, names: string, style = "") => { let l = lines.get(r.n); if (!l) lines.set(r.n, l = { from: r.from, names: [], style: [] }); if (names) l.names.push(names); if (style) l.style.push(style); };
  const add = (d: Decoration, from: number, to: number) => { if (to > from) out.push(d.range(from, to)); };
  const rowOf = (n: number): Row => { const from = state.doc.line(n + 1).from; return { n, from, at: from, text: all.lines[n]! }; };
  const padded = (r: Row, x: number, { bars }: Around) => line(r, "", `padding-left:${x}px;--docv-x:${x}px${bars.length ? `;background-image:${bars.map(() => "linear-gradient(var(--line),var(--line))").join()};background-position:${bars.map(b => `${b}px var(--docv-near,0px)`).join()}` : ""}`);
  /** Whether the cursor is in the marks that begin a line. Right after them, it is already in the text. */
  const inMark = (from: number, to: number) => eyes.focus && eyes.sel.from < to && eyes.sel.to >= from;
  /** The pieces of a paragraph. It goes through its lines, and a mark never does. */
  const inline = (rows: readonly Row[]) => {
    const near = rows.length > 400 ? rows.filter(r => r.n >= a - 40 && r.n <= b + 40) : rows, starts: number[] = []; let size = 0; for (const r of near) { starts.push(size); size += r.text.length + 1; }
    const text = near.map(r => r.text).join(" "); if (!/[`*_~=[<]/.test(text)) return;
    const over = (from: number, to: number, does: (from: number, to: number) => void) => { for (let i = Math.max(0, starts.findLastIndex(s => s <= from)); i < near.length && starts[i]! < to; i++) { const r = near[i]!, x = Math.max(from - starts[i]!, 0), y = Math.min(to - starts[i]!, r.text.length); if (y > x) does(r.at + x, r.at + y); } };
    const place = (i: number) => { const n = Math.max(0, starts.findLastIndex(s => s <= i)); return near[n]!.at + i - starts[n]!; };
    let open: { from: number; to: number }[] = [];
    for (const t of tokens(text)) {
      // A mark glued to the one around it is seen with it, as in `***both***`.
      open = open.filter(o => o.to >= t.to); const on = touches(eyes, place(t.from), place(t.to)) || open.some(o => o.from === t.from || o.to === t.to), mark = (from: number, to: number) => over(from, to, (x, y) => add(on ? RAW : HIDE, x, y));
      if (on) open.push({ from: t.from + t.open, to: t.to - t.close });
      if (t.open + t.close >= t.to - t.from && t.kind !== "tag" && !on) { mark(t.from, t.to); continue; }
      mark(t.from, t.from + t.open); mark(t.to - t.close, t.to);
      const { kind } = t; if (kind !== "tag") over(t.from + t.open, t.to - t.close, (x, y) => add(kind === "link" ? Decoration.mark({ attributes: on ? { class: "docv-link" } : linkLook(t.target!, leads) }) : MARKS[kind], x, y));
    }
  };
  const mono = (rows: readonly Row[], x: Around, tall = 0) => { for (const r of rows) if (r.n >= a && r.n <= b) { padded(r, x.x, x); line(r, "docv-mono", tall > 23 ? `padding-block:${(tall - 22.1) / 2}px` : ""); } };
  const code = (rows: readonly Row[], x: Around) => {
    const first = rows[0]!, last = rows.at(-1)!, fence = FENCE.exec(first.text)!, closed = rows.length > 1 && last.text.trim().startsWith(fence[1]!), known = fence[2]!.toLowerCase(), as = `x.${ALSO[known] ?? known}`, on = touches(eyes, first.from, last.at + last.text.length);
    for (const r of rows) {
      if (r.n < a || r.n > b) continue; const edge = r === first || closed && r === last; padded(r, x.x + 12, x); line(r, `docv-code${edge ? " docv-fence" : ""}${r === first ? " docv-first" : ""}${r === last ? " docv-last" : ""}`, `--docv-box:${x.x}px`);
      if (edge) { add(on ? RAW : HIDE, r.at, r.at + r.text.length); if (r === first && fence[2] && !on) out.push(Decoration.widget({ widget: new Word({ text: fence[2]!, name: "docv-language" }), side: 1 }).range(r.at + r.text.length)); }
      else if (fence[2]) { let at = r.at; for (const t of paint(as, r.text)) { if (t.kind) add(Decoration.mark({ class: `c-${t.kind}` }), at, at + t.text.length); at += t.text.length; } }
    }
  };
  const list = (rows: readonly Row[], x: Around) => {
    const every = items(rows.map(r => r.text)); let item: Row[] = [];
    rows.forEach((r, i) => {
      const it: Item = every[i]!, left = x.x + it.x + (it.kind === "task" ? BOX : 0), text = { ...r, at: r.at + it.mark, text: r.text.slice(it.mark) }; if (it.kind) { inline(item); item = []; } if (r.n < a - 40 || r.n > b + 40) return; item.push(text);
      padded(r, it.kind === "task" ? x.x + it.x : left, x); line(r, i && it.kind ? "docv-item" : ""); if (it.kind === null) { add(HIDE, r.at, text.at); return; }
      if (inMark(r.at, text.at)) { add(HIDE, r.at, r.at + it.lead); line(r, "", `--docv-x:${left}px${it.kind === "task" ? `;padding-left:${left}px` : ""}`); add(ASIDE, r.at + it.lead, text.at); return; }
      add(Decoration.replace({ widget: it.kind === "task" ? new Box({ done: it.done }) : new Dot({ look: it.kind === "number" ? "decimal" : ["disc", "circle"][it.depth] ?? "square", number: it.number, x: left }) }), r.at, text.at);
    });
    inline(item);
  };
  const quote = (rows: readonly Row[], x: Around) => {
    const inner = rows.map(r => { const size = /^>\s?/.exec(r.text)![0].length, on = inMark(r.at, r.at + size); if (r.n >= a && r.n <= b) add(on ? ASIDE : HIDE, r.at, r.at + size); return { ...r, at: r.at + size, text: r.text.slice(size) }; });
    const note = /^\[!(\w+)\][-+]?\s*(.*)$/.exec(inner[0]!.text); if (!note) { for (const r of rows) line(r, "docv-quote"); blocks(inner, { x: x.x + 15, bars: [...x.bars, x.x], quote: true }); return; }
    const [label, tone] = NOTES[note[1]!.toLowerCase()] ?? [note[1]!, "info"], first = inner[0]!, end = first.at + first.text.length, size = first.text.length - note[2]!.length, on = touches(eyes, first.at, note[2] ? first.at + size : end), at = { x: x.x + 20, bars: x.bars, quote: true };
    rows.forEach((r, i) => line(r, `docv-note docv-${tone}${i ? "" : " docv-first"}${i === rows.length - 1 ? " docv-last" : ""}`, `--docv-box:${x.x}px`)); padded(first, at.x, at);
    if (on) add(RAW, first.at, first.at + size); else add(note[2] ? HIDE : Decoration.replace({ widget: new Word({ text: label, name: "docv-label" }) }), first.at, first.at + size); add(Decoration.mark({ class: "docv-label" }), first.at + size, end);
    if (inner.length > 1) blocks(inner.slice(1), at, true);
  };
  const block = (kind: Block["kind"], rows: readonly Row[], x: Around) => {
    if (kind === "code") code(rows, x); else if (kind === "list") list(rows, x); else if (kind === "quote") quote(rows, x);
    else if (kind === "table" || kind === "properties" || kind === "hidden") { const was = open.find(o => o.from === rows[0]!.from); if (was || x.quote) mono(rows, x, was?.tall); }
    else if (kind === "title") {
      const r = rows[0]!, m = TITLE.exec(r.text)!, size = /^#+\s+/.exec(r.text)?.[0].length ?? r.text.length, end = r.at + size + m[2]!.length, on = touches(eyes, r.from, r.at + r.text.length); padded(r, x.x, x); line(r, `docv-t docv-t${Math.min(m[1]!.length, 4)}`); lines.get(r.n)!.title = m[1]!.length;
      add(on ? ASIDE : HIDE, r.at, r.at + size); add(on ? RAW : HIDE, Math.max(end, r.at + size), r.at + r.text.length); inline([{ ...r, at: r.at + size, text: m[2]! }]);
    } else if (kind === "rule") { const r = rows[0]!, on = touches(eyes, r.from, r.at + r.text.length); padded(r, x.x, x); line(r, on ? "docv-rule docv-on" : "docv-rule"); add(on ? RAW : HIDE, r.at, r.at + r.text.length); }
    else { for (const r of rows) if (r.n >= a && r.n <= b) padded(r, x.x, x); inline(rows); }
  };
  /** What is inside a quote is cut in blocks again. */
  const blocks = (rows: readonly Row[], x: Around, apart = false) => { const texts = rows.map(r => r.text); for (let i = 0; i < rows.length;) { const { kind, end } = blockAt(texts, i), own = rows.slice(i, end); i = end; if (apart) line(own[0]!, "docv-apart"); if (kind === "blank") { padded(own[0]!, x.x, x); line(own[0]!, "docv-space"); } else block(kind, own, x); } };

  const top: Around = { x: 0, bars: [], quote: false }; let n = a;
  for (let i = blockFrom(all.blocks, a); n <= b;) {
    const next = all.blocks[i], before = i ? all.blocks[i - 1]! : null;
    for (; n <= b && (!next || n < next.first); n++) { const r = rowOf(n); line(r, isGap(all, n) ? "docv-space" : before && before.end === n && before.kind !== "text" ? "docv-near" : ""); }
    if (!next || n > b) break;
    const rows: Row[] = []; for (let at = state.doc.line(next.first + 1).from, l = next.first; l < next.end; l++) { const text = all.lines[l]!; rows.push({ n: l, from: at, at, text }); at += text.length + 1; }
    if (before?.end === next.first) line(rows[0]!, "docv-near"); block(next.kind, rows, top); n = next.end; i++;
  }
  for (const { from, names, style, title } of lines.values()) if (names.length || style.length) out.push(Decoration.line({ attributes: { ...(names.length ? { class: names.join(" ") } : {}), ...(style.length ? { style: style.join(";") } : {}), ...(title ? { role: "heading", "aria-level": `${title}` } : {}) } }).range(from));
  return Decoration.set(out, true);
}

/* ---------- the editor ---------- */
export type Live = Readonly<{
  view: EditorView; /** The text that the person has, without the lines that are only on the screen. */ text: () => string;
  /** What is chosen, in the text as it is on the screen. An empty place already has its room. */ here: () => Spot;
  /** Another text, or only another place of the cursor. `still`: the screen stays where it is. */ set: (next: Spot, how?: Readonly<{ still?: boolean; quiet?: boolean }>) => void;
  /** Writing at the end: in the last paragraph or list, or under what is not one. */ end: (still?: boolean) => void;
  /** This place goes to the middle of the screen. */ show: (at: number) => void; paste: (text: string) => void; /** What was found, or nothing. */ mark: (range: readonly [number, number] | null) => void; /** What is being written with more than one key is a step now. */ settle: () => void; refresh: () => void; destroy: () => void;
}>;
export function live(parent: HTMLElement, start: Readonly<{ text: string; at: readonly [number, number] }>, about: Readonly<{ name: string; /** How much of the top of the screen is covered. */ top: () => number; leads: Lead; /** The person changed the text. Null `before`: a letter is still being made. */ typed: (text: string, before: readonly [number, number] | null, after: readonly [number, number]) => void; /** A letter made of many keys is ready: from this text and this place. */ made: (from: string, before: readonly [number, number], after: readonly [number, number]) => void; told: () => void; keys: (e: KeyboardEvent) => boolean; /** The box of a task: only this letter changes. */ tick: (at: number, by: string) => void }>): Live {
  const on: Drawn = new Map(), leads: Lead = target => about.leads(target), held = frames(on, leads);
  const chosen = (s: EditorState): readonly [number, number] => { const { from, to } = s.selection.main, end = s.doc.length - s.field(spare); return [Math.min(from, end), Math.min(to, end)]; };
  let making: { text: string; at: readonly [number, number]; above: number; below: number } | null = null;

  /** An empty place that is not of the paragraph above it: what is written there needs an empty line on each side. */
  const alone = (s: EditorState, at: number) => { const all = s.field(shape), n = lineOf(s, at); if (all.lines[n]!.trim() || blockOn(all, n)) return false; const i = blockFrom(all.blocks, n), before = all.blocks[i - 1]; return isGap(all, n) || !(before?.end === n && before.kind === "text"); };
  const here = (): Spot => { const { state } = view, { from, to } = state.selection.main, text = state.doc.toString(); if (from !== to || !alone(state, from)) return { text, start: from, end: to }; const made = room(text, state.doc.lineAt(from).from); return { text: made.text, start: made.at, end: made.at }; };
  const set: Live["set"] = (next, { still = false, quiet = false } = {}) => {
    const old = view.state.doc.toString(), most = Math.min(old.length, next.text.length); let a = 0, b = 0;
    if (old !== next.text) { while (a < most && old.charCodeAt(a) === next.text.charCodeAt(a)) a++; while (b < most - a && old.charCodeAt(old.length - 1 - b) === next.text.charCodeAt(next.text.length - 1 - b)) b++; }
    view.dispatch({ ...(old === next.text ? {} : { changes: { from: a, to: old.length - b, insert: next.text.slice(a, next.text.length - b) } }), ...(quiet ? {} : { selection: EditorSelection.single(next.start, next.end) }), annotations: Own.of(true), scrollIntoView: !still && !quiet }); if (!quiet) view.focus();
  };
  const end = (still = false) => {
    const { state } = view, all = state.field(shape), last = all.blocks.at(-1); if (state.field(spare)) { view.dispatch({ selection: { anchor: state.doc.length }, scrollIntoView: !still }); view.focus(); return; }
    if (!last || last.kind === "text" || last.kind === "list") view.dispatch({ selection: { anchor: last ? state.doc.line(last.end).to : state.doc.length }, scrollIntoView: !still });
    else { const text = state.doc.toString(), more = room(text, text.length).text.length - text.length; view.dispatch({ ...(more ? { changes: { from: text.length, insert: "\n".repeat(more) } } : {}), selection: { anchor: text.length + more }, effects: setSpare.of(more), annotations: Own.of(true), scrollIntoView: !still }); }
    view.focus();
  };

  /* ---------- keys ---------- */
  const select = (r: SelectionRange, more: boolean) => { const { main } = view.state.selection; view.dispatch({ selection: more ? EditorSelection.single(main.anchor, r.head) : EditorSelection.create([r]), scrollIntoView: true, userEvent: "select" }); return true; };
  const gap = (n: number) => isGap(view.state.field(shape), n);
  /** One line up or down, in the same column. The space between two blocks is not a stop. */
  const vertical = (down: boolean, more: boolean): boolean => {
    const { state } = view, { main } = state.selection, r = view.moveVertically(main.empty || more ? main : EditorSelection.cursor(down ? main.to : main.from), down), was = lineOf(state, main.head), is = lineOf(state, r.head), step = down ? 1 : -1, size = state.doc.lines;
    if (is === was) { if (down && !more && was === size - 1 && (r.head === main.head || r.head === state.doc.length)) { const last = state.field(shape).blocks.at(-1); if (last && last.end === size && last.kind !== "text" && last.kind !== "list" && main.empty) { end(); return true; } } return select(r, more); }
    let n = was + step; while (n >= 0 && n < size && gap(n)) n += step; if (n < 0 || n >= size) return more ? select(EditorSelection.cursor(down ? state.doc.length : 0), more) : true; if (n === is) return select(r, more);
    const to = state.doc.line(n + 1), block = view.lineBlockAt(to.from), x = view.contentDOM.getBoundingClientRect().left + (r.goalColumn ?? 0), y = view.documentTop + (down ? block.top + Math.min(24, block.height) - 6 : block.bottom - 8), framedOne = block.from !== to.from || block.to !== to.to;
    const at = framedOne ? to.from + Math.min(main.head - state.doc.line(was + 1).from, to.length) : Math.min(Math.max(view.posAtCoords({ x, y }, false), to.from), to.to);
    return select(EditorSelection.cursor(at, 1, undefined, r.goalColumn), more);
  };
  const sideways = (forward: boolean, more: boolean, word: boolean): boolean => {
    const { state } = view, { main } = state.selection; if (!main.empty && !more && !word) return select(EditorSelection.cursor(forward ? main.to : main.from), false);
    let r = word ? view.moveByGroup(main, forward) : view.moveByChar(main, forward); for (let i = 0; i < 3 && r.head > 0 && r.head < state.doc.length && gap(lineOf(state, r.head)); i++) r = view.moveByChar(EditorSelection.cursor(r.head), forward); return select(r, more);
  };
  /** The beginning or the end of the line that is seen. A hidden mark at the side of it counts as the side. */
  const edge = (forward: boolean, more: boolean): boolean => {
    const { state } = view, { head, assoc } = state.selection.main, line = state.doc.lineAt(head), text = forward ? line.to : line.from + startOf(state, line.number - 1), side = view.moveToLineBoundary(EditorSelection.cursor(head, assoc), forward), row = (at: number) => view.coordsAtPos(at, forward ? -1 : 1)?.bottom ?? 0;
    if (Math.abs(row(side.head) - row(text)) > 8) return select(side, more); return select(EditorSelection.cursor(forward || head > text || head === line.from ? text : line.from, forward ? -1 : 1), more);
  };
  const cut = (from: number, to: number) => { view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: "delete.backward", scrollIntoView: true }); return true; };
  /** Two blocks with only the space between them become one, or the cursor goes from one to the other. */
  const joined = (n: number, back: boolean): boolean => {
    const { state } = view, all = state.field(shape), i = blockFrom(all.blocks, n), [x, y] = back ? [i - 1, i] : [i, i + 1], a = all.blocks[x], b = all.blocks[y]; if (!a || !b || b.first - a.end !== 1 || n !== (back ? b.first : a.end - 1)) return false;
    const made = join({ kind: a.kind, end: state.doc.line(a.end).to }, { kind: b.kind, start: state.doc.line(b.first + 1).from, text: all.lines[b.first]! }, back); if (typeof made === "number") return select(EditorSelection.cursor(made), false); return cut(...made);
  };
  const erase = (back: boolean): boolean => {
    const { state } = view, { main } = state.selection; if (!main.empty) return false;
    if (state.field(spare) && back && main.head === state.doc.length) { const last = state.field(shape).blocks.at(-1); view.dispatch({ selection: { anchor: last ? state.doc.line(last.end).to : 0 } }); return true; }
    const line = state.doc.lineAt(main.head), n = line.number - 1, col = main.head - line.from; if (!back) return col === line.length && joined(n, false);
    const start = startOf(state, n), kind = blockOn(state.field(shape), n)?.kind;
    if (start && col === start && kind !== "title") { const m = /^(\s*)((?:> ?)*)(.*)$/.exec(line.text.slice(0, start))!; if (m[3] && m[1]) { const out = indent({ text: state.doc.toString(), start: main.head, end: main.head }, true); if (out) { change(out); return true; } } return cut(line.from + (m[3] ? start - m[3].length : line.text.slice(0, start).lastIndexOf(">")), main.head); }
    return col === 0 && joined(n, true);
  };
  /** A change that is a step of the person, as a letter is. */
  const change = (next: Spot) => { const before = chosen(view.state), was = textOf(view.state); set(next); const text = textOf(view.state); if (text !== was) about.typed(text, before, chosen(view.state)); };
  const insert = (text: string) => { const s = here(); change({ text: s.text.slice(0, s.start) + text + s.text.slice(s.end), start: s.start + text.length, end: s.start + text.length }); };
  const press = (e: KeyboardEvent): boolean => {
    if (e.isComposing || view.composing) return false; settle();
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, { key } = e, more = e.shiftKey; if (about.keys(e)) return true; if (e.altKey) return false;
    if (!ctrl && (key === "ArrowDown" || key === "ArrowUp")) return vertical(key === "ArrowDown", more); if (key === "ArrowLeft" || key === "ArrowRight") return sideways(key === "ArrowRight", more, ctrl);
    if (!ctrl && (key === "Home" || key === "End")) return edge(key === "End", more); if (ctrl && key === "End" && !more) { end(); return true; } if (!ctrl && (key === "Backspace" || key === "Delete") && !more) return erase(key === "Backspace");
    if (key === "Enter" && !ctrl) { const { state } = view, { main } = state.selection, spot = { text: state.doc.toString(), start: main.from, end: main.to }, b = blockOn(state.field(shape), lineOf(state, main.from)), inCode = b?.kind === "code" && b.first !== lineOf(state, main.from), next = more || inCode ? null : enter(spot); change(next ?? { text: `${spot.text.slice(0, spot.start)}\n${spot.text.slice(spot.end)}`, start: spot.start + 1, end: spot.start + 1 }); return true; }
    if (key === "Tab" && !ctrl) { const { main } = view.state.selection, next = indent({ text: view.state.doc.toString(), start: main.from, end: main.to }, more); if (next) { change(next); return true; } }
    return false;
  };

  /* ---------- the mouse ---------- */
  /** The place of the text that is under this point. */
  const under = (x: number, y: number): number => {
    const { state } = view, frame = document.elementFromPoint(x, y)?.closest<HTMLElement>(".docv-frame");
    if (frame && view.contentDOM.contains(frame)) {
      const from = view.posAtDOM(frame), r = document.caretRangeFromPoint(x, y), own = r && places.get(r.startContainer), cell = document.elementFromPoint(x, y)!.closest("td, th"), inside = own && cell?.contains(r!.startContainer) ? own[Math.min(r!.startOffset, own.length - 1)] : cell ? places.get(cell)?.[0] : undefined; return from + (inside ?? 0);
    }
    const at = view.posAtCoords({ x, y }, false), line = state.doc.lineAt(at), n = line.number - 1, all = state.field(shape);
    if (gap(n)) { const b = view.lineBlockAt(at), up = n > 0 && (n === all.lines.length - 1 || y < view.documentTop + (b.top + b.bottom) / 2); return up ? line.from - 1 : Math.min(line.to + 1, state.doc.length); }
    const first = line.from + startOf(state, n); return at < first && !touches(state.field(seen), line.from, first - 1) ? first : at;
  };
  /** The marks show up after the first click, and the second one is still on the same word. */
  let last: { x: number; y: number; at: number; time: number } | null = null;
  const mouse = (_: EditorView, e: MouseEvent): MouseSelectionStyle | null => {
    if (e.button) return null; const same = last && e.detail > 1 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6 && e.timeStamp - last.time < 900; let from = same ? Math.min(last!.at, view.state.doc.length) : under(e.clientX, e.clientY), was = view.state.selection; last = { x: e.clientX, y: e.clientY, at: from, time: e.timeStamp };
    const unit = (at: number): readonly [number, number] => { const { state } = view; if (e.detail >= 3) { const line = state.doc.lineAt(at); return [line.from + startOf(state, line.number - 1), line.to]; } if (e.detail < 2) return [at, at]; const text = state.doc.sliceString(at, at + 4), w = state.wordAt(at) ?? state.wordAt(at + /^[*_~=`[]*/.exec(text)![0].length); return w ? [w.from, w.to] : [at, at]; };
    return {
      update(u) { if (u.docChanged) { from = u.changes.mapPos(from); was = was.map(u.changes); } },
      get(now, more) {
        const at = Math.hypot(now.clientX - e.clientX, now.clientY - e.clientY) < 3 ? from : under(now.clientX, now.clientY), [a, b] = unit(from), [x, y] = unit(at);
        if (more) return EditorSelection.single(was.main.anchor, at < was.main.anchor ? x : y); return at < from ? EditorSelection.single(b, x) : EditorSelection.single(a, y);
      },
    };
  };
  const down = (e: MouseEvent): boolean => {
    if (e.button) return false; const target = e.target as HTMLElement; if (target.closest("input.docv-box, [data-to]")) { e.preventDefault(); return true; }
    const { state } = view, bottom = view.documentTop + view.lineBlockAt(state.doc.length).bottom; if (e.clientY > bottom + 4 && !e.shiftKey) { e.preventDefault(); end(true); return true; }
    view.dispatch({ effects: setSeen.of({ held: true }) }); addEventListener("mouseup", () => setTimeout(() => { if (!gone) view.dispatch({ effects: setSeen.of({ held: false }) }); }), { once: true }); return false;
  };
  const click = (e: MouseEvent): boolean => {
    const target = e.target as HTMLElement, box = target.closest<HTMLElement>("input.docv-box"), to = target.closest<HTMLElement>("[data-to]")?.dataset.to;
    if (box) { const line = view.state.doc.lineAt(view.posAtDOM(box)), m = /^[\s>]*(?:[-*+]|\d+[.)])\s+\[([ xX])\]/.exec(line.text); if (m) about.tick(line.from + m[0].length - 2, m[1] === " " ? "x" : " "); else e.preventDefault(); return !m; }
    if (to !== undefined) { leads(to)?.(); return true; } return false;
  };

  /* ---------- letters made of many keys ---------- */
  let timer = 0;
  const settle = () => {
    clearTimeout(timer); const from = making; if (!from) return; making = null; view.dispatch({ effects: again.of(null) });
    // The letters of a new piece also make its room.
    const line = view.state.doc.lineAt(view.state.selection.main.head); if (from.above + from.below && line.text.trim()) view.dispatch({ changes: [{ from: line.from, insert: "\n".repeat(from.above) }, { from: line.to, insert: "\n".repeat(from.below) }], annotations: Own.of(true) });
    about.made(from.text, from.at, chosen(view.state));
  };
  const begin = () => { clearTimeout(timer); if (making) return; const { state } = view, { from, to } = state.selection.main, text = state.doc.toString(), made = from === to && alone(state, from) ? here() : null, above = made ? made.start - state.doc.lineAt(from).from : 0; making = { text: textOf(state), at: chosen(state), above, below: made ? made.text.length - text.length - above : 0 }; };

  const drawing = ViewPlugin.define(view => ({
    decorations: look(view, view.state.field(held).open, leads),
    update(u: ViewUpdate) {
      // While a letter is being made, nothing around it moves.
      if (u.view.composing && making && !u.transactions.some(t => t.effects.some(e => e.is(again)))) { this.decorations = this.decorations.map(u.changes); return; }
      if (u.docChanged || u.viewportChanged || u.startState.field(seen) !== u.state.field(seen) || u.startState.field(shape) !== u.state.field(shape) || u.transactions.some(t => t.effects.some(e => e.is(again)))) this.decorations = look(u.view, u.state.field(held).open, leads);
    },
  }), { decorations: v => v.decorations });

  let gone = false;
  const view: EditorView = new EditorView({
    parent, state: EditorState.create({
      doc: start.text, selection: { anchor: Math.min(start.at[0], start.text.length), head: Math.min(start.at[1], start.text.length) }, extensions: [
        // Only this ends a line. The text comes without any other.
        EditorState.lineSeparator.of("\n"), EditorState.tabSize.of(4), shape, seen, spare, found, held, drawing, EditorView.lineWrapping, placeholder("Este documento está em branco. Clique aqui e comece a escrever."),
        EditorView.contentAttributes.of({ "aria-label": `Texto de ${about.name}`, spellcheck: "false", autocorrect: "off", autocapitalize: "off" }), EditorView.scrollMargins.of(() => ({ top: about.top(), bottom: 60 })),
        EditorView.focusChangeEffect.of((_, focus) => focus || document.activeElement !== view.contentDOM ? setSeen.of({ focus }) : null), EditorView.clipboardInputFilter.of(text => text.replace(/\r\n?/g, "\n")), EditorView.mouseSelectionStyle.of(mouse),
        // The space between two blocks has no cursor: it goes to the side where it was going.
        EditorState.transactionFilter.of(tr => {
          const more: { changes?: ChangeSpec; selection?: { anchor: number }; annotations?: Annotation<boolean>; sequential?: boolean }[] = [], { main } = tr.newSelection, size = tr.startState.field(spare);
          if (tr.docChanged || !tr.selection) return tr; if (size && main.head < tr.newDoc.length) return [tr, { changes: { from: tr.newDoc.length - size, to: tr.newDoc.length }, annotations: Own.of(true), sequential: true }];
          const all = tr.startState.field(shape), n = tr.newDoc.lineAt(main.head).number - 1; if (main.empty && isGap(all, n)) { const line = tr.newDoc.line(n + 1), up = n > 0 && main.head < tr.startState.selection.main.head; more.push({ selection: { anchor: up ? line.from - 1 : Math.min(line.to + 1, tr.newDoc.length) } }); } return more.length ? [tr, ...more] : tr;
        }),
        EditorView.inputHandler.of((v, from, to, text) => {
          if (v.composing || making || from !== to || !text.trim() || !alone(v.state, from)) return false; const s = here(); if (s.text === v.state.doc.toString()) return false; insert(text); return true;
        }),
        Prec.highest(EditorView.domEventHandlers({
          keydown: press, mousedown: down, click,
          copy: () => view.state.selection.main.empty, cut: () => view.state.selection.main.empty,
          paste: e => { const text = e.clipboardData?.getData("text/plain"); settle(); if (text) insert(text.replace(/\r\n?/g, "\n")); return true; },
          compositionstart: begin, compositionend: () => { clearTimeout(timer); timer = window.setTimeout(settle, 40); },
        })),
        keymap.of(standardKeymap),
        EditorView.updateListener.of(u => {
          if (u.docChanged && !u.transactions.some(t => t.annotation(Own))) about.typed(textOf(u.state), making ? null : chosen(u.startState), chosen(u.state));
          if (u.docChanged || u.selectionSet || u.startState.field(seen).focus !== u.state.field(seen).focus) about.told();
        }),
      ],
    }),
  });
  // A menu or a box that closes gives the focus back to the element. The browser would then put the cursor at the beginning: the editor knows where it was.
  const dom = view.contentDOM, plain = dom.focus.bind(dom); let inside = false; dom.focus = how => { if (inside) return plain(how); inside = true; try { view.focus(); } finally { inside = false; } };
  return { view, text: () => textOf(view.state), here, set, end, show: at => { view.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) }); }, paste: text => { if (text) insert(text.replace(/\r\n?/g, "\n")); }, mark: range => { view.dispatch({ effects: [setFound.of(range), ...(range ? [EditorView.scrollIntoView(EditorSelection.range(...range), { y: "nearest", yMargin: 40 })] : [])] }); }, settle, refresh: () => { if (!making) view.dispatch({ effects: again.of(null) }); }, destroy: () => { gone = true; clearTimeout(timer); view.destroy(); } };
}
