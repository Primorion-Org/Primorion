import assert from "node:assert/strict";
import { test } from "node:test";
import { blockOn, blockStart, isGap, items, recaret, reshape, shapeOf, tokens } from "./docs-shape.ts";

test("the shape kept at each letter is the one that the whole text would have", () => {
  const parts = ["texto", "", "", "# T", "- a", "  - b", "1. c", "```sql", "```", "~~~", "> q", "> [!NOTE]", "| a |", "| - |", "---", "<!-- x", "-->", "  mais", "x: 1", "- [ ] t"]; let seed = 7;
  const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  for (let round = 0; round < 300; round++) {
    let shape = shapeOf(Array.from({ length: any(30) + 1 }, () => parts[any(parts.length)]!), -1);
    for (let n = 0; n < 12; n++) {
      const from = any(shape.lines.length), to = Math.min(shape.lines.length, from + any(4)), put = Array.from({ length: any(4) + (from === 0 && to === shape.lines.length ? 1 : 0) }, () => parts[any(parts.length)]!), was = shape; shape = reshape(shape, from, to, put);
      assert.deepEqual(shape, shapeOf(shape.lines), JSON.stringify([was.lines, from, to, put]));
    }
  }
});
test("three marks still being written do not take what is under them", () => {
  const lines = ["a", "", "```sq", "", "b", "", "```", "c", "```"], shape = shapeOf(lines, 2); assert.deepEqual(shape.blocks.map(b => b.kind), ["text", "text", "text", "code"]);
  assert.deepEqual(recaret(shape, 0).blocks.map(b => b.kind), ["text", "code", "text", "code"]); assert.deepEqual(recaret(shapeOf(lines), 2).blocks.length, 4); assert.equal(blockOn(shape, 3), null); assert.equal(blockOn(shape, 7)?.kind, "code");
});
test("one empty line between two blocks is a space, and the others are places to write", () => {
  const gaps = (text: string) => { const shape = shapeOf(text.split("\n")); return shape.lines.map((l, i) => l.trim() ? l : isGap(shape, i) ? "-" : "_").join(""); };
  assert.equal(gaps("a\n\nb"), "a-b"); assert.equal(gaps("a\n\n\nb"), "a_-b"); assert.equal(gaps("a\n\n\n\n\nb"), "a-__-b"); assert.equal(gaps("a\n"), "a_"); assert.equal(gaps("a\n\n"), "a-_"); assert.equal(gaps("a\n\n\n"), "a-__"); assert.equal(gaps("\na"), "-a"); assert.equal(gaps(""), "_"); assert.equal(gaps("\n\n"), "___"); assert.equal(gaps("```\n\nx\n```"), "```_x```");
});
test("the block of a place begins where its first line does", () => {
  const text = "# T\n\num\ndois\n\n\n- a\n- b\n"; assert.deepEqual([0, 2, 4, 6, 9, 13, 15, 18, 30].map(at => blockStart(text, at)), [0, 0, 5, 5, 5, 15, 15, 15, 30]);
});
test("each piece of a line knows its marks, also one inside the other", () => {
  const cut = (text: string) => tokens(text).map(t => `${t.kind}:${text.slice(t.from + t.open, t.to - t.close)}${t.target ? `>${t.target}` : ""}`);
  assert.deepEqual(cut("um **dois** e *três* `a*b*` ~~x~~ ==y== _z_ a*b*c"), ["strong:dois", "em:três", "code:a*b*", "del:x", "mark:y", "em:z"]); assert.deepEqual(cut("***os dois***"), ["strong:*os dois*", "em:os dois"]); assert.deepEqual(cut("**a *b* c**"), ["strong:a *b* c", "em:b"]);
  assert.deepEqual(cut("[casa](x/y.md) ![foto](f.png) [[a/b]] [[a|nome]] <b>k</b>"), ["link:casa>x/y.md", "link:foto>f.png", "link:b>a/b", "link:nome>a", "tag:", "tag:"]);
});
test("a list says how deep each item is, its number and where its text begins", () => {
  assert.deepEqual(items(["3. a", "3. b", "   - c", "     mais", "- d", "- [x] e"]).map(i => [i.kind, i.depth, i.number, i.x, i.mark]), [["number", 0, 3, 22, 3], ["number", 0, 4, 22, 3], ["dot", 1, 0, 44, 5], [null, 1, 0, 44, 5], ["number", 0, 5, 22, 2], ["task", 0, 6, 2, 6]]);
  assert.equal(items(["- [X] a"])[0]!.done, true); assert.equal(items(["- [ ] a"])[0]!.done, false);
});
