/**
 * A drawing that a person brings to a theme, from an SVG. Only shapes and numbers are understood. What is kept is a new
 * structure, made here piece by piece, and never the text that came: the interface draws from it with its own elements.
 * Anything else in the file is a reason to refuse it, said in plain words. Pure code: the screen, the server and a file
 * from someone else go through the same reading.
 */
const TAGS = ["g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"] as const;
type Tag = (typeof TAGS)[number];
export type Shape = Readonly<{ tag: Tag; set: Readonly<Record<string, string>>; kids?: readonly Shape[] }>;
export type Drawing = Readonly<{ box: readonly [number, number, number, number]; shapes: readonly Shape[] }>;
export class DrawingError extends Error {}
const refuse = (why: string): never => { throw new DrawingError(why); };

export const MAX_SVG = 60_000;
const MAX_SHAPES = 200, MAX_DEPTH = 8, MAX_TEXT = 40_000, FAR = 100_000;
const NUMBER = "[-+]?(?:\\d{1,9}(?:\\.\\d{0,9})?|\\.\\d{1,9})(?:[eE][-+]?\\d{1,2})?", ONE = new RegExp(`^${NUMBER}$`), EACH = new RegExp(NUMBER, "g");
const near = (n: string) => Math.abs(Number(n)) <= FAR;
/** Checks, and gives back the value as it will be kept, or null. */
type Check = (value: string) => string | null;
const number: Check = v => { const n = v.replace(/px$/, ""); return ONE.test(n) && near(n) ? String(Number(n)) : null; };
const positive: Check = v => { const n = number(v); return n !== null && Number(n) >= 0 ? n : null; };
const part: Check = v => { const n = v.endsWith("%") ? number(v.slice(0, -1)) : number(v); return n === null ? null : String(Math.min(1, Math.max(0, Number(n) / (v.endsWith("%") ? 100 : 1)))); };
const numbers: Check = v => v.length <= 20_000 && !v.replace(EACH, "").replace(/[\s,]/g, "") && (v.match(EACH) ?? []).every(near) ? v.replace(/\s+/g, " ") : null;
const way: Check = v => v.length <= 20_000 && /^\s*[Mm]/.test(v) && !v.replace(EACH, "").replace(/[MmLlHhVvCcSsQqTtAaZz\s,]/g, "") && (v.match(EACH) ?? []).every(near) ? v.trim().replace(/\s+/g, " ") : null;
/** One command at a time: a single expression for all of them takes forever with many spaces. */
const move: Check = v => {
  if (v.length > 500) return null;
  const all = v.trim().replace(/\s+/g, " "), one = /(?:matrix|translate|scale|rotate|skewX|skewY) ?\(([^()]*)\)[ ,]*/y; let at = 0;
  while (at < all.length) { one.lastIndex = at; const m = one.exec(all), n = m?.[1]!.match(EACH) ?? []; if (!m || !n.length || n.length > 6 || !n.every(near) || m[1]!.replace(EACH, "").replace(/[ ,]/g, "")) return null; at = one.lastIndex; }
  return at ? all : null;
};
const NAMES = new Set("none transparent currentcolor black white red green blue yellow orange purple pink brown gray grey silver gold navy teal cyan magenta lime maroon olive aqua fuchsia crimson coral salmon tomato indigo violet plum orchid lavender beige ivory khaki tan chocolate sienna peru turquoise skyblue steelblue royalblue slateblue seagreen forestgreen darkgreen darkblue darkred lightblue lightgreen lightgray lightgrey darkgray darkgrey hotpink deeppink".split(" "));
const colour: Check = v => {
  const c = v.toLowerCase().trim();
  if (NAMES.has(c)) return c === "currentcolor" ? "currentColor" : c;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(c)) return c;
  const m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(c);
  return m && m.slice(1).every(n => Number(n) <= 255) ? `#${m.slice(1).map(n => Number(n).toString(16).padStart(2, "0")).join("")}` : null;
};
const among = (...of: string[]): Check => v => of.includes(v) ? v : null;
/** The names of the attributes in the file, the ones of the interface and how each is checked. */
const PAINT: Readonly<Record<string, readonly [string, Check]>> = {
  fill: ["fill", colour], stroke: ["stroke", colour], opacity: ["opacity", part], "fill-opacity": ["fillOpacity", part], "stroke-opacity": ["strokeOpacity", part], "stroke-width": ["strokeWidth", positive],
  "stroke-linecap": ["strokeLinecap", among("butt", "round", "square")], "stroke-linejoin": ["strokeLinejoin", among("miter", "round", "bevel")], "stroke-miterlimit": ["strokeMiterlimit", positive], "stroke-dasharray": ["strokeDasharray", v => v === "none" ? v : numbers(v)], "stroke-dashoffset": ["strokeDashoffset", number],
  "fill-rule": ["fillRule", among("evenodd", "nonzero")], "clip-rule": ["clipRule", among("evenodd", "nonzero")], transform: ["transform", move],
};
const own = (all: Readonly<Record<string, Check>>) => Object.fromEntries(Object.entries(all).map(([k, c]) => [k, [k, c] as const]));
const FORM: Readonly<Record<Tag, Readonly<Record<string, readonly [string, Check]>>>> = {
  g: {}, path: own({ d: way }), circle: own({ cx: number, cy: number, r: positive }), ellipse: own({ cx: number, cy: number, rx: positive, ry: positive }), rect: own({ x: number, y: number, width: positive, height: positive, rx: positive, ry: positive }),
  line: own({ x1: number, y1: number, x2: number, y2: number }), polyline: own({ points: numbers }), polygon: own({ points: numbers }),
};
const NEEDED: Readonly<Partial<Record<Tag, string>>> = { path: "d", circle: "r", ellipse: "rx", rect: "width", polyline: "points", polygon: "points" };
const isTag = (name: string): name is Tag => (TAGS as readonly string[]).includes(name);
const SAID: Readonly<Record<string, string>> = { script: "um programa dentro (script)", style: "folha de estilo", image: "uma imagem dentro", text: "texto", tspan: "texto", textpath: "texto", use: "partes emprestadas (use)", a: "um link", foreignobject: "uma página dentro", lineargradient: "degradê", radialgradient: "degradê", filter: "efeitos (filter)", mask: "máscara", clippath: "recorte", pattern: "estampa", animate: "animação", animatetransform: "animação", set: "animação", animatemotion: "animação", svg: "um desenho dentro do outro", defs: "partes guardadas (defs)", symbol: "partes guardadas (symbol)" };
const HOW = "Salve de novo só com formas simples, sem efeitos, e tente outra vez.";

function attributes(text: string): readonly (readonly [string, string])[] {
  const all: [string, string][] = [], one = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  let at = 0;
  while (at < text.length) {
    one.lastIndex = at; const m = one.exec(text);
    if (!m) { if (text.slice(at).trim()) refuse("Este SVG está com defeito. Abra no programa de desenho e salve de novo."); break; }
    if (all.some(([k]) => k === m[1])) refuse("Este SVG está com defeito: um detalhe aparece duas vezes.");
    all.push([m[1]!, m[2] ?? m[3]!]); at = one.lastIndex;
  }
  return all;
}
/** What could act, or reach outside, is never dropped in silence: the whole file is refused. */
function guard(name: string, value: string) {
  const plain = name.toLowerCase().replace(/^.*:/, "");
  if (/^on/.test(plain)) refuse("Este SVG tem um comando dentro. O Primorion só aceita formas.");
  if (plain === "href" || plain === "src" || plain === "base") refuse("Este SVG aponta para outro arquivo ou endereço. O Primorion só aceita formas.");
  if (plain === "style") refuse(`Este SVG usa estilos. ${HOW}`);
  if (value.includes("&")) refuse(`Este SVG tem códigos escondidos no texto. ${HOW}`);
  if (/url\s*\(|javascript\s*:|data\s*:|expression\s*\(|@import/i.test(value) && !/^xmlns(?::|$)/i.test(name)) refuse(`Este SVG usa degradê, efeito ou endereço. ${HOW}`);
}
function keep(tag: Tag | "svg", given: readonly (readonly [string, string])[]): Record<string, string> {
  const known = tag === "svg" ? PAINT : { ...FORM[tag], ...PAINT }, set: Record<string, string> = {};
  for (const [name, value] of given) {
    guard(name, value);
    const rule = Object.hasOwn(known, name) ? known[name] : undefined;
    if (!rule) continue;
    set[rule[0]] = rule[1](value.trim()) ?? refuse(`Não entendi o valor de “${name}” neste SVG. ${HOW}`);
  }
  return set;
}
/** Reads an SVG. Throws a DrawingError with what to tell the person. */
export function readSvg(input: string): Drawing {
  const text = input.replace(/^\uFEFF/, "").trim();
  if (text.length > MAX_SVG) refuse("Este desenho é grande demais. O limite é 60 KB.");
  if (/<!DOCTYPE|<!ENTITY|<!\[/i.test(text)) refuse(`Este SVG tem uma parte que não é desenho. ${HOW}`);
  type Open = { tag: Tag | "svg"; set: Record<string, string>; kids: Shape[] };
  const open: Open[] = []; let box: Drawing["box"] | null = null, done: Open | null = null, count = 0, at = 0;
  while (at < text.length) {
    const start = text.indexOf("<", at), between = text.slice(at, start < 0 ? undefined : start);
    if (between.trim()) refuse("Este SVG tem texto. Transforme o texto em formas antes de salvar.");
    if (start < 0) break;
    if (text.startsWith("<!--", start)) { const end = text.indexOf("-->", start + 4); if (end < 0) refuse("Este SVG está com defeito. Salve de novo."); at = end + 3; continue; }
    if (text.startsWith("<?", start)) { const end = text.indexOf("?>", start); if (start !== 0 || !/^<\?xml\s/.test(text) || end < 0) refuse(`Este SVG tem uma parte que não é desenho. ${HOW}`); at = end + 2; continue; }
    // A “>” inside quotes does not close the tag.
    const m = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y; m.lastIndex = start;
    const found = m.exec(text) ?? refuse("Este SVG está com defeito. Abra no programa de desenho e salve de novo.");
    const [, closing, name, rest, alone] = found as unknown as [string, string, string, string, string]; at = m.lastIndex;
    if (closing) {
      const last = open.pop();
      if (!last || last.tag !== name || rest || alone) return refuse("Este SVG está com defeito. Salve de novo.");
      if (!open.length) { done = last; if (text.slice(at).replace(/<!--[^]*?-->/g, "").trim()) refuse("Este SVG tem coisas depois do fim do desenho."); break; }
      open.at(-1)!.kids.push(shapeOf(last)); continue;
    }
    if (!open.length) {
      if (name !== "svg") refuse("Este arquivo não é um desenho SVG.");
      const given = attributes(rest), of = (k: string) => given.find(([n]) => n === k)?.[1].trim();
      const view = of("viewBox"), size = view ? view.split(/[\s,]+/) : ["0", "0", of("width")?.replace(/px$/, "") ?? "", of("height")?.replace(/px$/, "") ?? ""];
      box = boxOf(size.map(n => ONE.test(n) ? Number(n) : NaN)) ?? refuse("Não achei o tamanho deste desenho. Salve de novo com largura e altura.");
      if (alone) refuse("Este desenho está vazio.");
      open.push({ tag: "svg", set: keep("svg", given), kids: [] }); continue;
    }
    if (!isTag(name)) return refuse(`Este SVG tem ${SAID[name.toLowerCase().replace(/^.*:/, "")] ?? `“${name.slice(0, 30)}”`}. ${HOW}`);
    if (++count > MAX_SHAPES) refuse(`Este desenho tem formas demais. O limite é ${MAX_SHAPES}.`);
    if (open.length > MAX_DEPTH) refuse("Este desenho tem grupos demais, um dentro do outro.");
    const it: Open = { tag: name, set: keep(name, attributes(rest)), kids: [] };
    if (name !== "g" && !alone) { const end = new RegExp(`\\s*</${name}\\s*>`, "y"); end.lastIndex = at; if (!end.test(text)) refuse(`Este SVG tem algo dentro de uma forma. ${HOW}`); at = end.lastIndex; open.at(-1)!.kids.push(shapeOf(it)); }
    else if (alone) open.at(-1)!.kids.push(shapeOf(it));
    else open.push(it);
  }
  if (!done || !box) return refuse("Este arquivo não é um desenho SVG completo.");
  // What the drawing says for all its shapes, such as the thickness of the line, goes in a group around them.
  const shapes = Object.keys(done.set).length ? [{ tag: "g" as const, set: done.set, kids: done.kids }] : done.kids;
  return parseDrawing({ box, shapes }) ?? refuse("Este desenho está vazio.");
}
const shapeOf = (o: { tag: Tag | "svg"; set: Record<string, string>; kids: Shape[] }): Shape => ({ tag: o.tag as Tag, set: o.set, ...(o.tag === "g" ? { kids: o.kids } : {}) });
const boxOf = (v: readonly unknown[]): Drawing["box"] | null => v.length === 4 && v.every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= FAR) && (v[2] as number) > 0 && (v[3] as number) > 0 && Math.max((v[2] as number) / (v[3] as number), (v[3] as number) / (v[2] as number)) <= 8 ? [v[0], v[1], v[2], v[3]] as unknown as Drawing["box"] : null;

/** The same rules over what is already a structure, as in the file of a theme. Null when it is not a drawing; nothing unknown goes through. */
export function parseDrawing(input: unknown): Drawing | null {
  const v = input as { box?: unknown; shapes?: unknown } | null;
  if (!v || typeof v !== "object" || !Array.isArray(v.box) || !Array.isArray(v.shapes)) return null;
  const box = boxOf(v.box); let count = 0, seen = 0;
  // A name of the interface leads back to its check.
  const rules = (tag: Tag) => new Map([...Object.values(FORM[tag]), ...Object.values(PAINT)]);
  const read = (list: readonly unknown[], depth: number): Shape[] | null => {
    if (depth > MAX_DEPTH + 1) return null;
    const out: Shape[] = [];
    for (const item of list) {
      const s = item as { tag?: unknown; set?: unknown; kids?: unknown } | null;
      if (++count > MAX_SHAPES + 1 || !s || typeof s !== "object" || typeof s.tag !== "string" || !isTag(s.tag) || !s.set || typeof s.set !== "object" || Array.isArray(s.set)) return null;
      const known = rules(s.tag), set: Record<string, string> = {};
      for (const [name, value] of Object.entries(s.set)) { const check = known.get(name), clean = check && typeof value === "string" ? check(value) : null; if (clean === null || clean === undefined) return null; set[name] = clean; }
      if (s.tag === "g") { const kids = Array.isArray(s.kids) ? read(s.kids, depth + 1) : []; if (!kids) return null; if (kids.length) out.push({ tag: "g", set, kids }); }
      else if (!NEEDED[s.tag] || NEEDED[s.tag]! in set) { seen++; out.push({ tag: s.tag, set }); }
    }
    return out;
  };
  const shapes = box && read(v.shapes, 0);
  return box && shapes && seen && JSON.stringify(shapes).length <= MAX_TEXT ? { box, shapes } : null;
}
