/** Where the lines of the board go. A line goes around the steps, keeps away from the other lines, takes a place of its own on the side of a step,
 * and its label stays where it covers nothing. What the person arranged by hand is kept. Pure code, made to run at each movement of the mouse:
 * a line is only thought again when something changed near it. */
import { hits, pathOf, type Box, type Point } from "../lines.ts";

export type Side = "r" | "b" | "l" | "t";
export const SIDES: readonly Side[] = ["r", "b", "l", "t"];
/** What the person fixed in a line: the side it leaves by, the side it arrives by, where each stretch passes, and where the label is (0 to 1000, along the line). */
export type Hand = Readonly<{ out?: Side; in?: Side; bends?: readonly number[]; tag?: number }>;
export type Wanted = Readonly<{ key: string; from: string; to: string; /** Width of the label, zero when there is none. */ label: number; tall?: number; hand?: Hand | undefined }>;
export type Routed = Readonly<{ points: readonly Point[]; label: Point; d: string; out: Side; in: Side; /** Which of the ways it took: it stays in it while it is about as good as another. */ sig: string }>;
type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
type Seg = readonly [Point, Point, /** Of which line. */ string];
type Kept = { want: string; r: Routed; region: Rect; /** Where the steps were that stood in the way of a simpler line. */ blocked: readonly Rect[]; /** The room that the line itself takes. */ own: readonly Rect[] };
/** What was drawn last time. With it only the lines near what changed are made again, and each one stays in its way. */
export type Memory = { boxes: Map<string, Rect>; lines: Map<string, Kept>; labels: Map<string, { name: string; at: Point; reach: Rect; size: string }>; /** How many lines were thought again in the last call. */ made: number };
export const memory = (): Memory => ({ boxes: new Map(), lines: new Map(), labels: new Map(), made: 0 });

export const OUT = 18;
const NEAR = 7, LOYAL = 30, PAD = 64;
const DIR: Readonly<Record<Side, Point>> = { r: [1, 0], b: [0, 1], l: [-1, 0], t: [0, -1] };
const flat = (s: Side) => s === "r" || s === "l", facing: Readonly<Record<Side, Side>> = { r: "l", l: "r", b: "t", t: "b" };
/** The places of a side, from the middle out. A low step has less room at the sides. */
const slots = (b: Box, s: Side): readonly number[] => flat(s) ? b.h >= 96 ? [0, 22, -22, 40, -40] : [0, 18, -18] : [0, 34, -34, 68, -68];
const door = (b: Box, s: Side, off: number): Point => s === "r" ? [b.x + b.w, b.y + b.h / 2 + off] : s === "l" ? [b.x, b.y + b.h / 2 + off] : s === "b" ? [b.x + b.w / 2 + off, b.y + b.h] : [b.x + b.w / 2 + off, b.y];
const clean = (points: readonly Point[]): Point[] => {
  const out: Point[] = [];
  for (const p of points) {
    const a = out[out.length - 1]; if (a && a[0] === p[0] && a[1] === p[1]) continue;
    // A point in the middle of a straight stretch leaves. One where the line turns back stays: that stretch is weighed as what it is.
    const z = out[out.length - 2]; if (a && z && (z[0] === a[0] && a[0] === p[0] && (a[1] - z[1]) * (p[1] - a[1]) > 0 || z[1] === a[1] && a[1] === p[1] && (a[0] - z[0]) * (p[0] - a[0]) > 0)) out[out.length - 1] = p; else out.push(p);
  }
  return out;
};
const touch = (a: Rect, b: Rect) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const around = (a: Point, b: Point, room: number): Rect => [Math.min(a[0], b[0]) - room, Math.min(a[1], b[1]) - room, Math.max(a[0], b[0]) + room, Math.max(a[1], b[1]) + room];
/** How much of two stretches would look like one line. */
const shared = (a: Point, b: Point, c: Point, d: Point) => {
  const level = a[1] === b[1]; if (level !== (c[1] === d[1])) return 0;
  const [i, j] = level ? [0, 1] : [1, 0]; if (Math.abs(a[j]! - c[j]!) > NEAR) return 0;
  return Math.max(0, Math.min(Math.max(a[i]!, b[i]!), Math.max(c[i]!, d[i]!)) - Math.max(Math.min(a[i]!, b[i]!), Math.min(c[i]!, d[i]!)));
};
/** Where two stretches cross, one lying and one standing. */
const crossing = (a: Point, b: Point, c: Point, d: Point): Point | null => {
  const level = a[1] === b[1]; if (level === (c[1] === d[1])) return null;
  const x = level ? c[0] : a[0], y = level ? a[1] : c[1], x0 = level ? a[0] : c[0], x1 = level ? b[0] : d[0], y0 = level ? c[1] : a[1], y1 = level ? d[1] : b[1];
  return x > Math.min(x0, x1) + 1 && x < Math.max(x0, x1) - 1 && y > Math.min(y0, y1) + 1 && y < Math.max(y0, y1) - 1 ? [x, y] : null;
};

const crosses = (a: Point, b: Point, c: Point, d: Point): boolean => {
  const level = a[1] === b[1]; if (level === (c[1] === d[1])) return false;
  const x = level ? c[0] : a[0], y = level ? a[1] : c[1], x0 = level ? a[0] : c[0], x1 = level ? b[0] : d[0], y0 = level ? c[1] : a[1], y1 = level ? d[1] : b[1];
  return x > Math.min(x0, x1) + 1 && x < Math.max(x0, x1) - 1 && y > Math.min(y0, y1) + 1 && y < Math.max(y0, y1) - 1;
};
/** The corners that a line by hand passes, from one door to the other. Each number of `bends` is where a stretch stays: the first one across the way out, the next along it, and so on. */
export function byHand(p: Point, out: Side, q: Point, into: Side, bends: readonly number[]): Point[] {
  const points: Point[] = [p], [dx, dy] = DIR[out], [ex, ey] = DIR[into], b: Point = [q[0] + ex * OUT, q[1] + ey * OUT]; let cur: Point = p, level = flat(out);
  bends.forEach((v, i) => {
    // The first stretch always leaves the step, and never goes back into it.
    if (!i) v = level ? (dx > 0 ? Math.max(v, p[0] + OUT) : Math.min(v, p[0] - OUT)) : (dy > 0 ? Math.max(v, p[1] + OUT) : Math.min(v, p[1] - OUT));
    cur = level ? [v, cur[1]] : [cur[0], v]; points.push(cur); level = !level;
  });
  if (!bends.length) { cur = [p[0] + dx * OUT, p[1] + dy * OUT]; points.push(cur); }
  // It arrives across the side: when the stretch before would come along it, there is one more turn.
  if (level === flat(into)) { points.push(level ? [b[0], cur[1]] : [cur[0], b[1]]); points.push(b); }
  else { const last: Point = level ? [q[0], cur[1]] : [cur[0], q[1]], short = flat(into) ? (last[0] - q[0]) * ex < OUT : (last[1] - q[1]) * ey < OUT; if (short) { points.push(level ? [b[0], cur[1]] : [cur[0], b[1]]); points.push(b); } else points.push(last); }
  points.push(q); return clean(points);
}
/** The same line, as numbers that can be changed one by one. */
export function bendsOf(points: readonly Point[], out: Side): number[] {
  const bends: number[] = []; let level = flat(out);
  for (let i = 1; i < points.length - 2; i++) { bends.push(points[i]![level ? 0 : 1]); level = !level; }
  return bends;
}
/** A stretch of a line goes somewhere else. The first and the last, which are on the steps, gain a turn. */
export function pullStretch(r: Pick<Routed, "points" | "out" | "in">, part: number, to: number): number[] {
  const n = r.points.length - 1, bends = bendsOf(r.points, r.out), whole = Math.round(to);
  if (n === 1 || part === 1) { const p = r.points[0]!, [dx, dy] = DIR[r.out]; return [flat(r.out) ? p[0] + dx * OUT : p[1] + dy * OUT, whole, ...(n === 1 ? [] : bends)]; }
  if (part === n) { const q = r.points[n]!, [ex, ey] = DIR[r.in]; return [...bends, whole, flat(r.in) ? q[0] + ex * OUT : q[1] + ey * OUT]; }
  bends[part - 2] = whole; return bends;
}
const lengthOf = (points: readonly Point[]) => { let all = 0; for (let i = 1; i < points.length; i++) all += Math.abs(points[i]![0] - points[i - 1]![0]) + Math.abs(points[i]![1] - points[i - 1]![1]); return all; };
/** The point at a part of the way, from 0 to 1. */
export function along(points: readonly Point[], part: number): Point {
  let left = lengthOf(points) * Math.min(1, Math.max(0, part));
  for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!, long = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]); if (left <= long || i === points.length - 1) { const k = long ? Math.min(1, left / long) : 0; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; } left -= long; }
  return points[0]!;
}
/** Which part of the way is nearest to a point, from 0 to 1000. */
export function partNear(points: readonly Point[], [x, y]: Point): number {
  let best = 0, least = Infinity, done = 0; const all = lengthOf(points) || 1;
  for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!, long = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]), px = Math.min(Math.max(x, Math.min(a[0], b[0])), Math.max(a[0], b[0])), py = Math.min(Math.max(y, Math.min(a[1], b[1])), Math.max(a[1], b[1])), far = Math.hypot(px - x, py - y); if (far < least) { least = far; best = done + Math.abs(px - a[0]) + Math.abs(py - a[1]); } done += long; }
  return Math.round(best / all * 1000);
}
/** The side of a step that is nearest to a point. */
export const sideNear = (b: Box, [x, y]: Point): Side => { const far = { r: Math.abs(x - b.x - b.w), l: Math.abs(x - b.x), b: Math.abs(y - b.y - b.h), t: Math.abs(y - b.y) }; return SIDES.reduce((a, s) => far[s] < far[a] ? s : a, "r" as Side); };

/** `wanted` in the order of who chooses first. `before`: what was drawn last, which is changed here. */
// With `all`, the drawing only depends on the flow: the same flow is always drawn the same, whatever was done before. Without it a line and a label are a little fond of where they are, so that nothing flickers under the hand.
export function route(boxes: readonly Box[], wanted: readonly Wanted[], before: Memory = memory(), /** Every line is thought again, each one still fond of the way it is in. Without it, only the ones near what changed: for the middle of a gesture. */ all = true): Map<string, Routed> {
  const drawn = new Map<string, Routed>(), taken: Seg[] = [], used = new Map<string, number[]>(), dirty: Rect[] = [], fresh: Seg[] = [], moved: Rect[] = [], byId = new Map(boxes.map(b => [b.id, b]));
  // What changed place, where it was and where it is.
  const went = new Map<string, Point>();
  for (const b of boxes) { const now: Rect = [b.x, b.y, b.x + b.w, b.y + b.h], was = before.boxes.get(b.id); if (!was || was.some((v, i) => v !== now[i])) { if (was) { moved.push(was); if (was[2] - was[0] === b.w && was[3] - was[1] === b.h) went.set(b.id, [now[0] - was[0], now[1] - was[1]]); } moved.push(now); before.boxes.set(b.id, now); } }
  for (const [id, was] of before.boxes) if (!byId.has(id)) { moved.push(was); before.boxes.delete(id); }
  for (const key of before.lines.keys()) if (!wanted.some(w => w.key === key)) { for (const s of segments(before.lines.get(key)!.r.points, key)) dirty.push(around(s[0], s[1], NEAR + 2)); before.lines.delete(key); before.labels.delete(key); }
  before.made = 0; const made = new Set<string>();
  for (const w of wanted) {
    const from = byId.get(w.from), to = byId.get(w.to); if (!from || !to || from === to) continue;
    const region: Rect = [Math.min(from.x, to.x) - PAD, Math.min(from.y, to.y) - PAD, Math.max(from.x + from.w, to.x + to.w) + PAD, Math.max(from.y + from.h, to.y + to.h) + PAD];
    const want = `${w.from} ${w.to} ${JSON.stringify(w.hand ?? 0)}`, kept = before.lines.get(w.key);
    let r: Routed; const a = went.get(w.from), z = went.get(w.to);
    const fromAt = before.boxes.get(w.from)!, toAt = before.boxes.get(w.to)!;
    // A step that moved only matters to a line that it touches, or that it was in the way of. Another line that changed matters to all that pass near.
    if (kept && kept.want === want && !moved.includes(fromAt) && !moved.includes(toAt) && !all && !fresh.some(([a, b]) => kept.r.points.some((p, i) => i > 0 && shared(a, b, kept.r.points[i - 1]!, p) > 0)) && !moved.some(m => kept.own.some(o => touch(m, o)) || kept.blocked.some(o => touch(m, o)))) r = kept.r;
    // The two steps of a line went together, in the middle of a gesture: the line goes with them as it is, if nothing is in its way there.
    else if (!all && kept && kept.want === want && a && z && a[0] === z[0] && a[1] === z[1] && carry(kept, a, boxes, from, to)) { r = kept.r; made.add(w.key); for (const s of segments(r.points, w.key)) { dirty.push(around(s[0], s[1], NEAR + 2)); fresh.push(s); } }
    else {
      before.made++; const blocked: Rect[] = []; r = think(w, from, to, region, boxes, taken, used, all ? "" : kept?.r.sig ?? "", blocked);
      if (!kept || kept.r.d !== r.d) { made.add(w.key); if (kept) for (const s of segments(kept.r.points, w.key)) dirty.push(around(s[0], s[1], NEAR + 2)); for (const s of segments(r.points, w.key)) { dirty.push(around(s[0], s[1], NEAR + 2)); fresh.push(s); } }
      before.lines.set(w.key, { want, r, region, blocked, own: segments(r.points, w.key).map(s => around(s[0], s[1], 10)) });
    }
    drawn.set(w.key, r); for (const s of segments(r.points, w.key)) taken.push(s);
    take(used, from, r.out, r.points[0]!); take(used, to, r.in, r.points.at(-1)!);
  }
  return labels(boxes, wanted, drawn, taken, before, all, dirty, moved, made);
}
/** Takes what was kept of a line to another place, whole. False when a step would be under it there. */
function carry(kept: Kept, [dx, dy]: Point, boxes: readonly Box[], from: Box, to: Box): boolean {
  const points = kept.r.points.map(([x, y]): Point => [x + dx, y + dy]), go = (r: Rect): Rect => [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy];
  for (let i = 1; i < points.length; i++) for (const b of boxes) if (b !== from && b !== to && hits(points[i - 1]!, points[i]!, b, 8)) return false;
  kept.r = { ...kept.r, points, label: [kept.r.label[0] + dx, kept.r.label[1] + dy], d: pathOf(points) }; kept.region = go(kept.region); kept.own = kept.own.map(go); kept.blocked = []; return true;
}
const segments = (points: readonly Point[], key: string): Seg[] => points.slice(1).map((p, i) => [points[i]!, p, key]);
const offOf = (b: Box, s: Side, p: Point) => flat(s) ? p[1] - b.y - b.h / 2 : p[0] - b.x - b.w / 2;
const take = (used: Map<string, number[]>, b: Box, s: Side, p: Point) => { const k = `${b.id} ${s}`, all = used.get(k) ?? []; all.push(offOf(b, s, p)); used.set(k, all); };
/** The place on a side that nobody took, the nearest to the middle, on the side of where the line goes. */
function free(used: Map<string, number[]>, b: Box, s: Side, toward: Point): number {
  const all = used.get(`${b.id} ${s}`); if (!all?.length) return 0;
  const sign = (flat(s) ? toward[1] - b.y - b.h / 2 : toward[0] - b.x - b.w / 2) < 0 ? -1 : 1, order = slots(b, s).map(o => o * sign);
  return order.find(o => !all.some(u => Math.abs(u - o) < 12)) ?? 0;
}
/** The best way for one line, among the simple ones. */
function think(w: Wanted, from: Box, to: Box, region: Rect, boxes: readonly Box[], taken: readonly Seg[], used: Map<string, number[]>, loyal: string, blocked: Rect[]): Routed {
  const others = boxes.filter(b => b !== from && b !== to && b.x - 8 <= region[2] && b.x + b.w + 8 >= region[0] && b.y - 8 <= region[3] && b.y + b.h + 8 >= region[1]), near = taken.filter(([a, b]) => Math.min(a[0], b[0]) - NEAR <= region[2] && Math.max(a[0], b[0]) + NEAR >= region[0] && Math.min(a[1], b[1]) - NEAR <= region[3] && Math.max(a[1], b[1]) + NEAR >= region[1]);
  const low = Math.max(from.y + from.h, to.y + to.h) + 26, high = Math.min(from.y, to.y) - 26, left = Math.min(from.x, to.x) - 26, right = Math.max(from.x + from.w, to.x + to.w) + 26, centre: Point = [to.x + to.w / 2, to.y + to.h / 2], home: Point = [from.x + from.w / 2, from.y + from.h / 2];
  let best: Routed | null = null, least = Infinity; const hit = new Set<Box>();
  type Way = { points: Point[]; sig: string; out: Side; into: Side; base: number }; let ways: Way[] = [];
  const offer = (points: Point[], sig: string, out: Side, into: Side, more = 0) => { let base = more + points.length * 34 - (sig === loyal ? LOYAL : 0); for (let i = 1; i < points.length; i++) base += Math.abs(points[i - 1]![0] - points[i]![0]) + Math.abs(points[i - 1]![1] - points[i]![1]); ways.push({ points, sig, out, into, base }); };
  /** The shortest are weighed first, and the weighing stops when no other could be better. */
  const weighAll = (fixed = false) => {
    ways.sort((a, b) => a.base - b.base);
    for (const { points, sig, out, into, base } of ways) {
      if (base >= least && !fixed) break; let cost = base;
      for (let i = 1; i < points.length && (fixed || cost < least); i++) {
        const c = points[i - 1]!, d = points[i]!;
        for (const box of others) if (hits(c, d, box, 8)) { cost += 4000; hit.add(box); }
        // Its own two steps are only touched at the doors.
        if (i > 1 && hits(c, d, from, 0)) cost += 4000; if (i < points.length - 1 && hits(c, d, to, 0)) cost += 4000;
        for (const [e, f] of near) { const same = shared(c, d, e, f); if (same) cost += Math.min(900, 40 + same * 8); else if (crosses(c, d, e, f)) cost += 90; }
      }
      // A line never comes back beside itself.
      if (!fixed && cost < least) for (let i = 3; i < points.length; i++) for (let k = 1; k < i - 1; k++) { const c = points[i - 1]!, d = points[i]!, e = points[k - 1]!, f = points[k]!, level = c[1] === d[1]; if (level === (e[1] === f[1]) && Math.abs(level ? c[1] - e[1] : c[0] - e[0]) < 16 && Math.min(Math.max(c[level ? 0 : 1], d[level ? 0 : 1]), Math.max(e[level ? 0 : 1], f[level ? 0 : 1])) - Math.max(Math.min(c[level ? 0 : 1], d[level ? 0 : 1]), Math.min(e[level ? 0 : 1], f[level ? 0 : 1])) > 0) cost += 3000; }
      // A line with a label wants one stretch where the label fits.
      if (w.label && !fixed && cost < least) { let room = false; for (let i = 1; i < points.length && !room; i++) { const c = points[i - 1]!, d = points[i]!; room = c[1] === d[1] ? Math.abs(c[0] - d[0]) >= w.label + 12 : Math.abs(c[1] - d[1]) >= (w.tall ?? 24) + 24; } if (!room) cost += 500; }
      if (cost < least || fixed) { least = cost; best = { points, label: points[0]!, d: "", out, in: into, sig }; }
    }
    ways = [];
  };
  const done = (): Routed => { const r = best as unknown as Routed; return { ...r, d: pathOf(r.points) }; };
  const hand = w.hand, apartX = to.x >= from.x + from.w ? 1 : to.x + to.w <= from.x ? -1 : 0, apartY = to.y >= from.y + from.h ? 1 : to.y + to.h <= from.y ? -1 : 0;
  // A line does not leave by the side that looks away from where it goes, nor arrives by the far side.
  const outs = hand?.out ? [hand.out] : SIDES.filter(s => !(s === "l" && apartX > 0 || s === "r" && apartX < 0 || s === "t" && apartY > 0 || s === "b" && apartY < 0)), ins = hand?.in ? [hand.in] : SIDES.filter(s => !(s === "r" && apartX > 0 || s === "l" && apartX < 0 || s === "b" && apartY > 0 || s === "t" && apartY < 0));
  const pass = (xs: readonly number[], ys: readonly number[], more: boolean) => {
    for (const out of outs) for (const into of ins) {
      const p = door(from, out, free(used, from, out, centre)), q = door(to, into, free(used, to, into, home)), a: Point = [p[0] + DIR[out][0] * OUT, p[1] + DIR[out][1] * OUT], b: Point = [q[0] + DIR[into][0] * OUT, q[1] + DIR[into][1] * OUT];
      // A side that other lines already use costs a little: the lines of a step spread over its sides before they share one.
      const busy = 70 * ((used.get(`${from.id} ${out}`)?.length ?? 0) + (used.get(`${to.id} ${into}`)?.length ?? 0));
      const go = (turn: Point[], name: string) => offer(clean([p, a, ...turn, b, q]), `${out}${into}${name}`, out, into, busy);
      if (!more) { go([[b[0], a[1]]], "L"); go([[a[0], b[1]]], "J"); }
      // Two steps face to face that are not level: one straight line, where the two sides meet, instead of a line with a step in it.
      if (!more && facing[out] === into && (flat(out) ? p[1] !== q[1] : p[0] !== q[0])) {
        const i = flat(out) ? 1 : 0, lo = Math.max(i ? from.y : from.x, i ? to.y : to.x) + 14, hi = Math.min(i ? from.y + from.h : from.x + from.w, i ? to.y + to.h : to.x + to.w) - 14, small = (i ? from.h <= to.h : from.w <= to.w) ? from : to, mid = i ? small.y + small.h / 2 : small.x + small.w / 2, at = Math.round(Math.min(hi, Math.max(lo, mid)));
        const taken = (b: Box, s: Side) => (used.get(`${b.id} ${s}`) ?? []).some(u => Math.abs(u - (at - (i ? b.y + b.h / 2 : b.x + b.w / 2))) < 12);
        if (lo <= hi && !taken(from, out) && !taken(to, into)) offer(i ? [[p[0], at], [q[0], at]] : [[at, p[1]], [at, q[1]]], `${out}${into}S`, out, into, busy);
      }
      xs.forEach((x, i) => go([[x, a[1]], [x, b[1]]], `${more ? "x" : "X"}${i}`)); ys.forEach((y, i) => go([[a[0], y], [b[0], y]], `${more ? "y" : "Y"}${i}`));
    }
  };
  if (hand?.bends && hand.out && hand.in) { const p = door(from, hand.out, free(used, from, hand.out, centre)), q = door(to, hand.in, free(used, to, hand.in, home)); offer(byHand(p, hand.out, q, hand.in, hand.bends), "hand", hand.out, hand.in); weighAll(true); return done(); }
  const ax = (from.x + from.w / 2 + to.x + to.w / 2) / 2, ay = (from.y + from.h / 2 + to.y + to.h / 2) / 2, gapX = from.x + from.w < to.x ? (from.x + from.w + to.x) / 2 : to.x + to.w < from.x ? (to.x + to.w + from.x) / 2 : ax, gapY = from.y + from.h < to.y ? (from.y + from.h + to.y) / 2 : to.y + to.h < from.y ? (to.y + to.h + from.y) / 2 : ay;
  pass([Math.round(gapX), left, right], [Math.round(gapY), low, high], false); weighAll();
  // Something is in the way of every simple one: the ways that pass beside what is in the way.
  if (least >= 4000 && hit.size) { const some = [...hit].slice(0, 5), inside = (v: number, a: number, z: number) => Math.min(z - 6, Math.max(a + 6, v)); pass(some.flatMap(b => [inside(b.x - 20, region[0], region[2]), inside(b.x + b.w + 20, region[0], region[2])]), some.flatMap(b => [inside(b.y - 20, region[1], region[3]), inside(b.y + b.h + 20, region[1], region[3])]), true); weighAll(); }
  // Still through a step: the way is looked for corner by corner, among all the passages between the steps around.
  if (least >= 3000) {
    const wide: Rect = [region[0] - 140, region[1] - 140, region[2] + 140, region[3] + 140], all = boxes.filter(b => b.x <= wide[2] && b.x + b.w >= wide[0] && b.y <= wide[3] && b.y + b.h >= wide[1]);
    for (const out of outs) { const p = door(from, out, free(used, from, out, centre)), found = maze(p, out, ins.map(into => [into, door(to, into, free(used, to, into, home))] as const), all); for (const [into, points] of found) offer(points, `${out}${into}M`, out, into); }
    for (const b of all) if (b !== from && b !== to) hit.add(b); weighAll();
  }
  for (const b of hit) blocked.push([b.x - 8, b.y - 8, b.x + b.w + 8, b.y + b.h + 8]);
  return done();
}

/** The shortest way with few turns from one door to each of the others, by the passages between the steps. Only for the line that no simple way serves. */
function maze(p: Point, out: Side, ends: readonly (readonly [Side, Point])[], boxes: readonly Box[]): (readonly [Side, Point[]])[] {
  const a: Point = [p[0] + DIR[out][0] * OUT, p[1] + DIR[out][1] * OUT], stubs = ends.map(([s, q]) => [s, q, [q[0] + DIR[s][0] * OUT, q[1] + DIR[s][1] * OUT] as Point] as const);
  const xs = [...new Set([a[0], ...stubs.map(s => s[2][0]), ...boxes.flatMap(b => [b.x - 16, b.x + b.w + 16])])].sort((x, y) => x - y), ys = [...new Set([a[1], ...stubs.map(s => s[2][1]), ...boxes.flatMap(b => [b.y - 16, b.y + b.h + 16])])].sort((x, y) => x - y);
  const nx = xs.length, ny = ys.length, far = new Float64Array(nx * ny * 4).fill(Infinity), back = new Int32Array(nx * ny * 4).fill(-1), open: number[] = [], clear = (c: Point, d: Point) => !boxes.some(b => hits(c, d, b, 7));
  const first = (xs.indexOf(a[0]) * ny + ys.indexOf(a[1])) * 4 + SIDES.indexOf(out); far[first] = 0; open.push(first);
  while (open.length) {
    let at = 0; for (let i = 1; i < open.length; i++) if (far[open[i]!]! < far[open[at]!]!) at = i; const now = open.splice(at, 1)[0]!, dir = now % 4, cell = (now - dir) / 4, ix = Math.floor(cell / ny), iy = cell % ny, here: Point = [xs[ix]!, ys[iy]!];
    for (let d = 0; d < 4; d++) {
      if ((d + 2) % 4 === dir) continue; const [dx, dy] = DIR[SIDES[d]!], jx = ix + dx, jy = iy + dy; if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue;
      const there: Point = [xs[jx]!, ys[jy]!], cost = far[now]! + Math.abs(there[0] - here[0]) + Math.abs(there[1] - here[1]) + (d === dir ? 0 : 34), next = (jx * ny + jy) * 4 + d;
      if (cost < far[next]! && clear(here, there)) { if (far[next] === Infinity) open.push(next); far[next] = cost; back[next] = now; }
    }
  }
  return stubs.flatMap(([side, q, b]) => {
    const cell = xs.indexOf(b[0]) * ny + ys.indexOf(b[1]); let best = -1; for (let d = 0; d < 4; d++) if (far[cell * 4 + d]! < (best < 0 ? Infinity : far[best]!)) best = cell * 4 + d; if (best < 0) return [];
    const points: Point[] = [q, b]; for (let at = back[best]!; at >= 0; at = back[at]!) { const c = (at - at % 4) / 4; points.push([xs[Math.floor(c / ny)]!, ys[c % ny]!]); } points.push(p);
    return [[side, clean(points.reverse())] as const];
  });
}
/** The labels come last, when every line is where it stays: each one on its line, over no step, no other label and no crossing. */
function labels(boxes: readonly Box[], wanted: readonly Wanted[], drawn: Map<string, Routed>, taken: readonly Seg[], before: Memory, all: boolean, dirty: Rect[], moved: readonly Rect[], made: ReadonlySet<string>): Map<string, Routed> {
  const placed: Rect[] = [], lying = taken.map(([a, b, key]) => [around(a, b, 1), key, a, b] as const), solid = boxes.map((b): Rect => [b.x - 4, b.y - 4, b.x + b.w + 4, b.y + b.h + 4]);
  for (const w of wanted) {
    const r = drawn.get(w.key); if (!r) continue; const pts = r.points, tall = w.tall ?? 24;
    if (!w.label) { if (r.label === pts[0]) { const whole = { ...r, label: along(pts, .5) }, kept = before.lines.get(w.key); if (kept?.r === r) kept.r = whole; drawn.set(w.key, whole); } continue; }
    const rect = ([x, y]: Point, room = 0): Rect => [x - w.label / 2 - room, y - tall / 2 - room, x + w.label / 2 + room, y + tall / 2 + room];
    if (w.hand?.tag !== undefined) { const at = along(pts, w.hand.tag / 1000); placed.push(rect(at, 3)); drawn.set(w.key, { ...r, label: at }); continue; }
    const was = all ? undefined : before.labels.get(w.key), size = `${w.label} ${tall}`;
    const mineNow = was && rect(was.at, 6);
    // In the middle of a gesture a label only leaves its place when its line changed, or when something came over it.
    if (was && mineNow && !all && !made.has(w.key) && was.size === size && !dirty.some(d => touch(d, mineNow)) && !moved.some(d => touch(d, mineNow))) { placed.push(rect(was.at, 3)); drawn.set(w.key, { ...r, label: was.at }); continue; }
    let best: Point = along(pts, .5), least = Infinity, name = ""; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), reach: Rect = [Math.min(...xs) - w.label, Math.min(...ys) - 2 * tall, Math.max(...xs) + w.label, Math.max(...ys) + 2 * tall], mine = lying.filter(l => touch(l[0], reach)), crossings: Point[] = [];
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) { if (mine[i]![1] === mine[j]![1]) continue; const at = crossing(mine[i]![2], mine[i]![3], mine[j]![2], mine[j]![3]); if (at) crossings.push(at); }
    const weigh = (at: Point, id: string, base: number) => {
      const me = rect(at, 3); let cost = base - (id === was?.name ? 60 : 0);
      for (const s of solid) if (touch(me, s)) cost += 6000; for (const p of placed) if (touch(me, p)) cost += 6000;
      for (const c of crossings) if (c[0] > me[0] - 5 && c[0] < me[2] + 5 && c[1] > me[1] - 5 && c[1] < me[3] + 5) cost += 2500;
      for (const [room, key] of mine) if (key !== w.key && touch(me, room)) cost += 700;
      if (cost < least) { least = cost; best = at; name = id; }
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, long = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), level = a[1] === b[1], fits = long - (level ? w.label : tall) - 14, base = 300 - Math.min(260, long) + (fits < 0 ? 180 : 0);
      for (const [k, extra] of [[.5, 0], [.3, 14], [.7, 14], [.15, 30], [.85, 30]] as const) { if (k !== .5 && fits < 60) continue; weigh([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], `${i} ${k}`, base + extra); }
    }
    // No good place on the line: every little bit of it, and then beside it.
    if (least >= 700) for (let done = 20, whole = lengthOf(pts); done < whole - 10; done += 16) weigh(along(pts, done / whole), `a ${done}`, 420);
    if (least >= 2500) for (let done = 20, whole = lengthOf(pts); done < whole - 10; done += 24) { const [x, y] = along(pts, done / whole); for (const [dx, dy] of [[0, -tall], [0, tall], [w.label / 2 + 14, 0], [-w.label / 2 - 14, 0]] as const) weigh([x + dx, y + dy], `b ${done} ${dx} ${dy}`, 900); }
    if (was && (was.at[0] !== best[0] || was.at[1] !== best[1])) { dirty.push(rect(was.at, 3)); dirty.push(rect(best, 3)); }
    before.labels.set(w.key, { name, at: best, reach, size }); placed.push(rect(best, 3)); drawn.set(w.key, { ...r, label: best });
  }
  return drawn;
}
/** What a drawing still has that the eye does not like: for the tests, and for whoever wants to compare two ways of drawing. */
export function faults(boxes: readonly Box[], wanted: readonly Wanted[], drawn: ReadonlyMap<string, Routed>): string[] {
  const out: string[] = [], all = wanted.flatMap(w => { const r = drawn.get(w.key); return r ? [[w, r] as const] : []; }), rectOf = (w: Wanted, r: Routed): Rect => [r.label[0] - w.label / 2, r.label[1] - (w.tall ?? 24) / 2, r.label[0] + w.label / 2, r.label[1] + (w.tall ?? 24) / 2];
  all.forEach(([w, r], i) => {
    for (const b of boxes) { for (let k = 1; k < r.points.length; k++) if (hits(r.points[k - 1]!, r.points[k]!, b, 0) && !(b.id === w.from && k === 1) && !(b.id === w.to && k === r.points.length - 1) && !(b.id === w.from && b.id === w.to)) out.push(`${w.key} passa por cima de ${b.id}`); if (w.label && touch(rectOf(w, r), [b.x, b.y, b.x + b.w, b.y + b.h])) out.push(`a etiqueta de ${w.key} cobre ${b.id}`); }
    all.slice(i + 1).forEach(([o, s]) => {
      if (w.label && o.label && touch(rectOf(w, r), rectOf(o, s))) out.push(`as etiquetas de ${w.key} e ${o.key} se cobrem`);
      for (let k = 1; k < r.points.length; k++) for (let m = 1; m < s.points.length; m++) { const same = shared(r.points[k - 1]!, r.points[k]!, s.points[m - 1]!, s.points[m]!); if (same > 12) out.push(`${w.key} e ${o.key} andam juntas por ${Math.round(same)}`); const at = crossing(r.points[k - 1]!, r.points[k]!, s.points[m - 1]!, s.points[m]!); if (at) for (const [x, y] of [[w, r], [o, s]] as const) if (x.label) { const q = rectOf(x, y); if (at[0] > q[0] && at[0] < q[2] && at[1] > q[1] && at[1] < q[3]) out.push(`a etiqueta de ${x.key} cobre um cruzamento`); } }
    });
  });
  return [...new Set(out)];
}
