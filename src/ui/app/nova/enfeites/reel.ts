/** Draws what only decorates, in canvases of its own and up to 30 times a second. It runs in a worker, so whatever the page is doing, the drawing does not wait for it and it does not wait for the drawing. */
import { AIRS, type AirKind, type AirName, type Pen } from "./airs.ts";

/** a, b, c, d, e, f, as in a transform of the page. */
export type Matrix = readonly [number, number, number, number, number, number];
/** One step of a transform: move, turn, size or lean, already in numbers. */
export type Step = readonly [kind: "t" | "r" | "s" | "k", x: number, y: number];
export type Frame<T> = Readonly<{ at: number; ease: string; value: T }>;
/** What moves everything that is under it: read from the style of the page, which is still the one that says how each piece moves. */
export type Mover = Readonly<{ up: number; before: Matrix; origin: readonly [number, number]; opacity: number; duration: number; delay: number; way: string; turns?: readonly Frame<readonly Step[]>[]; fades?: readonly Frame<number>[] }>;
export type Shape = Readonly<{ d: string; m: Matrix; under: number; opacity: number; fill: string; fillOpacity: number; rule: "nonzero" | "evenodd"; stroke: string; strokeOpacity: number; width: number; cap: CanvasLineCap; join: CanvasLineJoin; dash: readonly number[] }>;
/** The shapes of one drawing. `clip`: nothing shows out of this box. */
export type Part = Readonly<{ clip: readonly [x: number, y: number, w: number, h: number] | null; under: number; shapes: readonly Shape[] }>;
export type Size = Readonly<{ width: number; height: number; scale: number }>;
export type Order =
  | Readonly<{ do: "air"; id: number; canvas: OffscreenCanvas | HTMLCanvasElement; name: AirName; much: number; pace: number; size: Size; colours: readonly string[] }>
  | Readonly<{ do: "scene"; id: number; canvas?: OffscreenCanvas | HTMLCanvasElement; size: Size; movers: readonly Mover[]; parts: readonly Part[]; /** When it began to move, by the clock of the computer. */ born: number }>
  | Readonly<{ do: "size"; id: number; size: Size }> | Readonly<{ do: "colours"; id: number; colours: readonly string[] }> | Readonly<{ do: "play"; id: number; on: boolean }> | Readonly<{ do: "end"; id: number }>
  /** The person is dragging, scrolling or has just clicked: the drawings take fewer steps, and what the person does goes first. */
  | Readonly<{ do: "yield"; id: 0; on: boolean }>;

const now = () => performance.timeOrigin + performance.now(), ONE: Matrix = [1, 0, 0, 1, 0, 0];
export const times = (p: Matrix, q: Matrix): Matrix => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];

/** The curve of a step of the style, from 0 to 1. */
const CURVES: Readonly<Record<string, readonly [number, number, number, number]>> = { ease: [.25, .1, .25, 1], "ease-in": [.42, 0, 1, 1], "ease-out": [0, 0, .58, 1], "ease-in-out": [.42, 0, .58, 1] };
export function curve(name: string): (x: number) => number {
  const steps = /^steps\((\d+)(?:, ?([\w-]+))?\)$/.exec(name); if (steps) { const n = Number(steps[1]), early = /start/.test(steps[2] ?? "") ? 1 : 0; return x => Math.min(1, (Math.floor(x * n) + early) / n); }
  if (name === "step-end") return x => x < 1 ? 0 : 1;
  const own = /^cubic-bezier\(([^)]+)\)$/.exec(name), [a, b, c, d] = own ? own[1]!.split(",").map(Number) as [number, number, number, number] : CURVES[name] ?? [0, 0, 1, 1];
  if (a === b && c === d) return x => x;
  const point = (p: number, q: number, t: number) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3;
  return x => { if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1; let low = 0, high = 1, t = x; for (let i = 0; i < 14; i++) { if (point(a, c, t) < x) low = t; else high = t; t = (low + high) / 2; } return point(b, d, t); };
}
const one = ([kind, x, y]: Step): Matrix => { if (kind === "t") return [1, 0, 0, 1, x, y]; if (kind === "s") return [x, 0, 0, y, 0, 0]; if (kind === "k") return [1, Math.tan(y), Math.tan(x), 1, 0, 0]; const c = Math.cos(x), s = Math.sin(x); return [c, s, -s, c, 0, 0]; };
const whole = (steps: readonly Step[]) => steps.reduce((m, s) => times(m, one(s)), ONE);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Two moments with different steps meet by where they put things, as the page does. */
const split = ([a, b, c, d, e, f]: Matrix): readonly number[] => { const x = Math.hypot(a, b) || 1, turn = Math.atan2(b, a), lean = (a * c + b * d) / (x * x), y = (a * d - b * c) / x; return [e, f, turn, x, y, lean]; };
const join = ([e, f, turn, x, y, lean]: readonly number[]): Matrix => times(times([1, 0, 0, 1, e!, f!], one(["r", turn!, 0])), [x!, 0, lean! * x!, y!, 0, 0]);
export function blend(from: readonly Step[], to: readonly Step[], k: number): Matrix {
  const rest = (s: Step): Step => [s[0], s[0] === "s" ? 1 : 0, s[0] === "s" ? 1 : 0], a = from.length ? from : to.map(rest), b = to.length ? to : from.map(rest);
  if (a.length === b.length && a.every((s, i) => s[0] === b[i]![0])) return a.reduce((m, s, i) => times(m, one([s[0], mix(s[1], b[i]![1], k), mix(s[2], b[i]![2], k)])), ONE);
  const p = split(whole(a)), q = split(whole(b)); return join(p.map((v, i) => mix(v, q[i]!, k)));
}
type Way<T> = readonly { at: number; ease: (x: number) => number; value: T }[];
const ready = <T>(frames: readonly Frame<T>[] | undefined): Way<T> | null => frames?.length ? frames.map(f => ({ ...f, ease: curve(f.ease) })) : null;
function between<T, R>(way: Way<T>, x: number, mixed: (a: T, b: T, k: number) => R): R {
  let i = way.length - 2; while (i > 0 && way[i]!.at > x) i--;
  const a = way[Math.max(0, i)]!, b = way[Math.max(0, i) + 1] ?? a, far = b.at - a.at;
  return mixed(a.value, b.value, far > 0 ? a.ease(Math.max(0, Math.min(1, (x - a.at) / far))) : 1);
}

type Player = { size: Size; on: boolean; resize(size: Size): void; draw(passed: number): void; colours?(colours: readonly string[]): void };
const fitted = (canvas: OffscreenCanvas | HTMLCanvasElement, { width, height, scale }: Size) => { canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale)); };

function playAir({ canvas, name, much, pace, size, colours }: Extract<Order, { do: "air" }>): Player {
  const pen = canvas.getContext("2d") as Pen, { room, make, paint } = AIRS[name] as AirKind; let items: unknown[] = [];
  return {
    size, on: false,
    resize(next) { this.size = next; const { width, height, scale } = next; fitted(canvas, next); pen.scale(scale, scale); items = Array.from({ length: Math.min([0, 60, 90, 160][much]!, Math.max(8, Math.round(width * height / room * [0, .5, 1, 1.9][much]!))) }, () => make(width, height)); },
    colours(next) { colours = next; },
    draw(passed) { const { width, height } = this.size; pen.clearRect(0, 0, width, height); for (const item of items) paint(pen, item as never, passed * [0, .5, 1, 1.8][pace]!, width, height, colours); },
  };
}

function playScene(canvas: OffscreenCanvas | HTMLCanvasElement, order: Extract<Order, { do: "scene" }>): Player {
  const pen = canvas.getContext("2d") as Pen, { movers, parts, born } = order;
  const all = movers.map(m => ({ ...m, turns: ready(m.turns), fades: ready(m.fades), now: ONE as Matrix, shown: 1 }));
  const made = parts.map(p => ({ ...p, shapes: p.shapes.map(s => ({ ...s, path: new Path2D(s.d) })) }));
  type Made = (typeof made)[number]["shapes"][number];
  const put = (to: Pen, s: Made, m: Matrix, opacity: number) => {
    const { scale } = order.size, shown = opacity * s.opacity; if (shown <= .003) return;
    to.setTransform(scale * m[0], scale * m[1], scale * m[2], scale * m[3], scale * m[4], scale * m[5]);
    if (s.fill) { to.fillStyle = s.fill; to.globalAlpha = shown * s.fillOpacity; to.fill(s.path, s.rule); }
    if (s.stroke) { to.strokeStyle = s.stroke; to.globalAlpha = shown * s.strokeOpacity; to.lineWidth = s.width; to.lineCap = s.cap; to.lineJoin = s.join; to.miterLimit = 4; to.setLineDash(s.dash as number[]); to.stroke(s.path); }
  };
  // What stays still is drawn once. What is over it and moves is drawn again at each step.
  type Do = { still: OffscreenCanvas | HTMLCanvasElement } | { shape: Made } | { clip: NonNullable<Part["clip"]>; under: number } | { end: true };
  let list: Do[] = [];
  const spare = () => { const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1) : document.createElement("canvas"); fitted(c, order.size); return c; };
  const prepare = () => {
    list = [];
    for (const part of made) {
      if (part.clip) list.push({ clip: part.clip, under: part.under });
      let row: Made[] = []; const flush = () => { if (row.length > 3) { const still = spare(), to = still.getContext("2d") as Pen; for (const s of row) put(to, s, s.m, 1); list.push({ still }); } else for (const shape of row) list.push({ shape }); row = []; };
      for (const s of part.shapes) if (s.under < 0) row.push(s); else { flush(); list.push({ shape: s }); }
      flush(); if (part.clip) list.push({ end: true });
    }
  };
  return {
    size: order.size, on: false,
    resize(next) { this.size = next; fitted(canvas, next); prepare(); },
    draw() {
      const past = now() - born, { scale } = order.size;
      for (const m of all) {
        const up = m.up < 0 ? null : all[m.up]!, turn = Math.max(0, past - m.delay) / m.duration, odd = Math.floor(turn) % 2 === 1, x = turn % 1, at = m.way === "reverse" || (m.way === "alternate" && odd) || (m.way === "alternate-reverse" && !odd) ? 1 - x : x;
        let world = up ? times(up.now, m.before) : m.before; if (m.turns) world = times(world, between(m.turns, at, blend));
        m.now = m.origin[0] || m.origin[1] ? times(world, [1, 0, 0, 1, -m.origin[0], -m.origin[1]]) : world; m.shown = (up?.shown ?? 1) * (m.fades ? between(m.fades, at, mix) : m.opacity);
      }
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1; pen.clearRect(0, 0, canvas.width, canvas.height);
      for (const d of list) {
        if ("still" in d) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1; pen.drawImage(d.still, 0, 0); }
        else if ("shape" in d) { const m = d.shape.under < 0 ? null : all[d.shape.under]!; put(pen, d.shape, m ? times(m.now, d.shape.m) : d.shape.m, m?.shown ?? 1); }
        else if ("clip" in d) { pen.save(); const m = d.under < 0 ? ONE : all[d.under]!.now; pen.setTransform(scale * m[0], scale * m[1], scale * m[2], scale * m[3], scale * m[4], scale * m[5]); pen.beginPath(); pen.rect(...d.clip); pen.clip(); }
        else pen.restore();
      }
    },
  };
}

/** The one who draws all of them, in the same moment, so that the window is put together once. `said` tells that a drawing already shows something. */
export function reel(said: (id: number) => void): (order: Order) => void {
  const all = new Map<number, Player>(), canvases = new Map<number, OffscreenCanvas | HTMLCanvasElement>(); let frame = 0, last = 0, drawn = 0, late = 0, given = false;
  /** How long until the next step. A window that takes long to be put together, in a computer without a good video card, gets fewer steps, so that most of its time stays with the person. */
  const pause = () => given ? Math.max(95, Math.min(250, late * 12)) : Math.max(30, Math.min(120, late * 1.5));
  const step = (at: number) => {
    frame = 0; if (![...all.values()].some(p => p.on)) return; frame = requestAnimationFrame(step);
    const time = performance.now(); if (drawn) { late = late * .7 + Math.max(0, time - drawn - 18) * .3; drawn = 0; }
    if (at - last < pause()) return; const passed = Math.min(.15, (at - last) / 1000); last = at; // After a long wait, what is in the air goes on slowly instead of jumping.
    for (const p of all.values()) if (p.on) p.draw(passed);
    drawn = performance.now();
  };
  const wake = () => { if (!frame) { last = performance.now(); drawn = 0; frame = requestAnimationFrame(step); } }, first = (id: number, p: Player) => { p.resize(p.size); p.draw(0); all.set(id, p); said(id); };
  return order => {
    const { id } = order, p = all.get(id);
    if (order.do === "yield") given = order.on;
    else if (order.do === "air") first(id, playAir(order));
    else if (order.do === "scene") { const canvas = order.canvas ?? canvases.get(id); if (!canvas) return; canvases.set(id, canvas); const next = playScene(canvas, order); next.on = p?.on ?? false; first(id, next); }
    else if (order.do === "end") { all.delete(id); canvases.delete(id); }
    else if (!p) return;
    else if (order.do === "size") { p.resize(order.size); p.draw(0); }
    else if (order.do === "colours") { p.colours?.(order.colours); p.draw(0); }
    else { p.on = order.on; if (order.on) wake(); }
  };
}
