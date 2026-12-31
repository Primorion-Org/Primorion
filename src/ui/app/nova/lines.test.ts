import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_WORKFLOW } from "../../../workflows/definition.ts";
import { foldLimits } from "../../../workflows/limits.ts";
import { boxOf } from "./board/model.ts";
import { drawLines, type Line } from "./lines.ts";

const { nodes, lines } = foldLimits(DEFAULT_WORKFLOW), wanted = lines.map(l => ({ key: l.key, from: l.from, to: l.to, label: 90, tall: 24 }));
/** Every step goes to every side, a little at a time, as a hand takes it. How many times a label jumped, and what each frame cost. */
function drag(sticky: boolean) {
  let jumps = 0, frames = 0;
  for (const n of nodes) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1]] as const) {
    const still = drawLines(nodes.map(boxOf), wanted), mine = wanted.filter(l => l.from === n.id || l.to === n.id), rest = wanted.filter(l => !mine.includes(l)); let now: ReadonlyMap<string, Line> = still;
    for (let k = 1; k <= 40; k++) {
      const boxes = nodes.map(x => boxOf(x.id === n.id ? { ...x, x: x.x + dx * k * 6, y: x.y + dy * k * 6 } : x)), next = sticky ? drawLines(boxes, mine, now, rest.map(l => [still.get(l.key)!, l.label, l.tall] as const)) : drawLines(boxes, wanted);
      for (const l of mine) { const a = now.get(l.key), b = next.get(l.key); if (a && b && Math.hypot(a.label[0] - b.label[0], a.label[1] - b.label[1]) > 40) jumps++; } frames++; now = next;
    }
  }
  return { jumps, frames };
}
test("while a step is dragged its lines go on by the way they were in, and the others do not move", () => {
  const all = drag(false), held = drag(true); assert.equal(all.frames, held.frames); assert.ok(held.jumps * 3 <= all.jumps, `${held.jumps} de antes ${all.jumps}`);
});
test("a line leaves its way when a step is in it, and without memory the drawing is always the same", () => {
  const two = [{ id: "a", x: 0, y: 0, w: 200, h: 100 }, { id: "b", x: 600, y: 0, w: 200, h: 100 }], want = [{ key: "l", from: "a", to: "b", label: 0 }], free = drawLines(two, want), wall = [...two, { id: "c", x: 300, y: 0, w: 200, h: 100 }];
  assert.notDeepEqual(drawLines(wall, want, free).get("l")!.points, free.get("l")!.points); assert.equal(drawLines(two, want, free).get("l")!.way, free.get("l")!.way); assert.deepEqual(drawLines(wall, want), drawLines(wall, want));
});
