/** Where the lines of a flow go: around the steps, and not over them, whenever there is a simple way. Pure code. */
export type Box = Readonly<{ id: string; x: number; y: number; w: number; h: number }>;
export type Point = readonly [x: number, y: number];
/** `way`: which of the ways it took, and `part`: the stretch that has the label. With them the line can go on by the same way while a step is dragged. */
export type Line = Readonly<{ points: readonly Point[]; label: Point; way?: number; part?: number }>;
type Wanted = Readonly<{ key: string; from: string; to: string; /** Width of the label, zero when there is none. */ label: number; tall?: number }>;

const OUT = 18, NEAR = 7;
/** A side of a box, the point where the line touches it and the way it goes. */
const doors = (b: Box): readonly (readonly [Point, Point])[] => {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return [[[b.x + b.w, cy], [1, 0]], [[cx, b.y + b.h], [0, 1]], [[b.x, cy], [-1, 0]], [[cx, b.y], [0, -1]], [[cx + 34, b.y + b.h], [0, 1]], [[cx - 34, b.y + b.h], [0, 1]], [[cx + 34, b.y], [0, -1]], [[cx - 34, b.y], [0, -1]]];
};
const clean = (points: readonly Point[]): Point[] => points.filter((p, i) => !i || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1]).filter((p, i, all) => { const a = all[i - 1], b = all[i + 1]; return !a || !b || !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1])); });
/** A stretch of the line touches a box, with a little room around it. */
export const hits = (a: Point, b: Point, box: Box, room: number) => Math.max(a[0], b[0]) > box.x - room && Math.min(a[0], b[0]) < box.x + box.w + room && Math.max(a[1], b[1]) > box.y - room && Math.min(a[1], b[1]) < box.y + box.h + room;
/** Two stretches that would look like one line. */
const shared = (a: Point, b: Point, c: Point, d: Point) => {
  const flat = a[1] === b[1], other = c[1] === d[1]; if (flat !== other) return 0;
  const [i, j] = flat ? [0, 1] : [1, 0]; if (Math.abs(a[j]! - c[j]!) > NEAR) return 0;
  return Math.max(0, Math.min(Math.max(a[i]!, b[i]!), Math.max(c[i]!, d[i]!)) - Math.max(Math.min(a[i]!, b[i]!), Math.min(c[i]!, d[i]!)));
};
const long = (points: readonly Point[], i: number) => Math.abs(points[i - 1]![0] - points[i]![0]) * 1.15 + Math.abs(points[i - 1]![1] - points[i]![1]);
/** The stretch where the label goes: the longest, or the one of before while it has room. */
const partOf = (points: readonly Point[], before = 0): number => { let best = 1; for (let i = 2; i < points.length; i++) if (long(points, i) > long(points, best)) best = i; return before && before < points.length && long(points, before) > 46 ? before : best; };
const middle = (points: readonly Point[], i: number): Point => [(points[i - 1]![0] + points[i]![0]) / 2, (points[i - 1]![1] + points[i]![1]) / 2];
/** How much better another way has to be for a line to leave the one it is in, while a step is dragged. */
const LOYAL = 600;
/** `before`: how the lines were a moment ago. `still`: the ones that stay as they are, that the others go around. */
export function drawLines(boxes: readonly Box[], wanted: readonly Wanted[], before?: ReadonlyMap<string, Line>, still: readonly (readonly [Line, number, number])[] = []): Map<string, Line> {
  const drawn = new Map<string, Line>(), taken: (readonly [Point, Point])[] = [], labels: Box[] = [];
  for (const [l, wide, tall] of still) { for (let i = 1; i < l.points.length; i++) taken.push([l.points[i - 1]!, l.points[i]!]); if (wide) labels.push({ id: "", x: l.label[0] - wide / 2, y: l.label[1] - tall / 2, w: wide, h: tall }); }
  for (const w of wanted) {
    const from = boxes.find(b => b.id === w.from), to = boxes.find(b => b.id === w.to); if (!from || !to || from === to) continue;
    const tall = w.tall ?? 20, others = boxes.filter(b => b !== from && b !== to), low = Math.max(from.y + from.h, to.y + to.h) + 26, high = Math.min(from.y, to.y) - 26, left = Math.min(from.x, to.x) - 26, right = Math.max(from.x + from.w, to.x + to.w) + 26;
    let best: Line | null = null, least = Infinity, way = -1; const old = before?.get(w.key);
    for (const [p, [px, py]] of doors(from)) for (const [q, [qx, qy]] of doors(to)) {
      const a: Point = [p[0] + px * OUT, p[1] + py * OUT], b: Point = [q[0] + qx * OUT, q[1] + qy * OUT], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const ways: Point[][] = [[[b[0], a[1]]], [[a[0], b[1]]], ...[mx, left, right].map((x): Point[] => [[x, a[1]], [x, b[1]]]), ...[my, low, high].map((y): Point[] => [[a[0], y], [b[0], y]])];
      for (const turn of ways) {
        way++; const points = clean([p, a, ...turn, b, q]), same = !!old && old.way === way;
        let cost = points.length * 34 - (same ? LOYAL : 0);
        for (let i = 1; i < points.length && cost < least; i++) {
          const c = points[i - 1]!, d = points[i]!;
          cost += Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]);
          for (const box of others) if (hits(c, d, box, 8)) cost += 4000;
          // Its own two boxes are only touched at the doors.
          if (i > 1 && hits(c, d, from, 0)) cost += 4000;
          if (i < points.length - 1 && hits(c, d, to, 0)) cost += 4000;
          for (const [e, f] of taken) cost += Math.min(400, shared(c, d, e, f) * 5);
          for (const l of labels) if (hits(c, d, l, 2)) cost += 260;
        }
        if (cost >= least) continue;
        const part = partOf(points, same && old!.points.length === points.length ? old!.part : 0), label = middle(points, part);
        if (w.label) { const box: Box = { id: "", x: label[0] - w.label / 2, y: label[1] - tall / 2, w: w.label, h: tall }; for (const o of [...boxes, ...labels]) if (hits([box.x, box.y], [box.x + box.w, box.y + box.h], o, 0)) cost += 320; }
        if (cost < least) { least = cost; best = { points, label, way, part }; }
      }
    }
    if (!best) continue;
    drawn.set(w.key, best); for (let i = 1; i < best.points.length; i++) taken.push([best.points[i - 1]!, best.points[i]!]);
    if (w.label) labels.push({ id: "", x: best.label[0] - w.label / 2, y: best.label[1] - tall / 2, w: w.label, h: tall });
  }
  return drawn;
}
/** The corners are round. */
export function pathOf(points: readonly Point[], r = 9): string {
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!, next = points[i + 1], before = points[i - 1]!; if (!next) { d += `L${p[0]} ${p[1]}`; break; }
    const cut = (o: Point) => { const long = Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]), k = Math.min(r, long / 2) / (long || 1); return `${p[0] + (o[0] - p[0]) * k} ${p[1] + (o[1] - p[1]) * k}`; };
    d += `L${cut(before)}Q${p[0]} ${p[1]} ${cut(next)}`;
  }
  return d;
}
export const nearLine = (points: readonly Point[], [x, y]: Point, room: number) => points.some((p, i) => i > 0 && hits(points[i - 1]!, p, { id: "", x, y, w: 0, h: 0 }, room));
