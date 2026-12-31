import assert from "node:assert/strict";
import { test } from "node:test";
import { Steps, code, codeBox, compare, enter, indent, join, lineKind, lines, link, places, room, rule, table, type Spot, wrap } from "./docs-text.ts";
import { linked } from "./docs-place.ts";

/** `[` and `]` show what is chosen; `|`, the cursor. */
const at = (s: string): Spot => s.includes("|") ? { text: s.replace("|", ""), start: s.indexOf("|"), end: s.indexOf("|") } : { text: s.replace("‹", "").replace("›", ""), start: s.indexOf("‹"), end: s.indexOf("›") - 1 };
const show = (s: Spot | null) => s && (s.start === s.end ? `${s.text.slice(0, s.start)}|${s.text.slice(s.start)}` : `${s.text.slice(0, s.start)}‹${s.text.slice(s.start, s.end)}›${s.text.slice(s.end)}`);

test("strong, slanted and code go in and out, by word, by choice and by many lines", () => {
  assert.equal(show(wrap(at("um do|is três"), "**")), "um **‹dois›** três"); assert.equal(show(wrap(at("um **‹dois›** três"), "**")), "um ‹dois› três"); assert.equal(show(wrap(at("um ‹**dois**› três"), "**")), "um ‹dois› três");
  assert.equal(show(wrap(at("um **‹dois›**"), "*")), "um ***‹dois›***"); assert.equal(show(wrap(at("um ***‹dois›***"), "*")), "um **‹dois›**"); assert.equal(show(wrap(at("um ***‹dois›***"), "**")), "um *‹dois›*");
  assert.equal(show(wrap(at("um | três"), "**")), "um **|** três"); assert.equal(show(wrap(at("um **|** três"), "**")), "um | três"); assert.equal(show(wrap(at("‹ação ›x"), "*")), "*‹ação›* x");
  // The same key goes in and out of what is being written.
  assert.equal(show(wrap(at("um **dois três|** x"), "**")), "um **dois três**| x"); assert.equal(show(wrap(at("- `a|`"), "`")), "- `a`|"); assert.equal(show(wrap(at("***a|***"), "*")), "***a*|**"); assert.equal(show(wrap(at("**d|ois**"), "**")), "‹dois›");
  const both = wrap(at("‹- um\n- dois\n\ntrês›"), "**"); assert.equal(both.text, "- **um**\n- **dois**\n\n**três**"); assert.equal(both.text.slice(both.start, both.end), "um**\n- **dois**\n\n**três"); assert.equal(wrap(both, "**").text, "- um\n- dois\n\ntrês");
  assert.equal(show(code(at("rode ‹npm test›"))), "rode `‹npm test›`"); assert.equal(code(at("‹a\nb›")).text, "```\na\nb\n```"); assert.equal(code(code(at("‹a\nb›"))).text, "a\nb");
});
test("titles, lists and quotes change the whole line, and the same button takes them away", () => {
  assert.equal(show(lines(at("Tít|ulo"), "h1")), "# Tít|ulo"); assert.equal(show(lines(at("# Tít|ulo"), "h2")), "## Tít|ulo"); assert.equal(show(lines(at("## Tít|ulo"), "h2")), "Tít|ulo"); assert.equal(show(lines(at("## Tít|ulo"), "text")), "Tít|ulo");
  assert.equal(lines(at("‹a\n\nb\n›c"), "numbers").text, "1. a\n\n2. b\nc"); assert.equal(lines(at("‹1. a\n2. b›"), "list").text, "- a\n- b"); assert.equal(lines(at("‹- a\n- b›"), "list").text, "a\nb"); assert.equal(lines(at("- a|"), "task").text, "- [ ] a"); assert.equal(lines(at("|"), "list").text, "- "); assert.equal(lines(at("‹- a\n- b›"), "quote").text, "> - a\n> - b");
  assert.deepEqual(["# a|", "#### a|", "- [x] a|", "* a|", "3) a|", "> a|", "a|", "x\n- a|\ny"].map(s => lineKind(at(s))), ["h1", "h3", "task", "list", "numbers", "quote", "text", "list"]);
});
test("Enter goes on with the list and ends it, and Tab moves only what is in a list", () => {
  assert.equal(show(enter(at("- a|"))), "- a\n- |"); assert.equal(show(enter(at("  9. a|b"))), "  9. a\n  10. |b"); assert.equal(show(enter(at("- [x] a|"))), "- [x] a\n- [ ] |"); assert.equal(show(enter(at("> a|"))), "> a\n> |"); assert.equal(show(enter(at("- a\n- |"))), "- a\n|"); assert.equal(enter(at("texto|")), null); assert.equal(enter(at("|- a")), null); assert.equal(enter(at("**a**|")), null);
  assert.equal(show(indent(at("- a|"), false)), "  - a|"); assert.equal(show(indent(at("  - a|"), true)), "- a|"); assert.equal(indent(at("‹- a\n- b›"), false)!.text, "  - a\n  - b"); assert.equal(indent(at("texto|"), false), null);
});
test("a link never breaks what is around it, and leads to another document of the project", () => {
  assert.equal(link(at("ver ‹site› já"), "site", " https://a.com/x (1) ").text, "ver [site](https://a.com/x%20%281%29) já"); assert.equal(link(at("|"), "", "https://a.com").text, "[https://a.com](https://a.com)");
  assert.equal(linked("docs/a.md", "../README.md#uso"), "README.md"); assert.equal(linked("docs/a.md", "b%20c.md"), "docs/b c.md"); assert.equal(linked("a.md", "/docs/x.md"), "docs/x.md"); assert.equal(linked("a.md", "../fora.md"), null); assert.equal(linked("a.md", "https://a.com/x.md"), null); assert.equal(linked("a.md", "#uso"), null); assert.equal(linked("a.md", "javascript:alert(1)"), null); assert.equal(linked("a.md", "%E0%A4.md"), "%E0%A4.md");
});
test("each word typed is one step back, and forward it is the same text", () => {
  const steps = new Steps(); let text = "", now = 0;
  for (const c of "um dois\naa") { const next = text + c; steps.add(text, next, [text.length, text.length], [next.length, next.length], now += 100); text = next; }
  const seen = [text]; for (let s = steps.undo(text); s; s = steps.undo(text)) seen.push(text = s.text); assert.deepEqual(seen, ["um dois\naa", "um dois\n", "um dois", "um ", ""]);
  for (let s = steps.redo(text); s; s = steps.redo(text)) text = s.text; assert.equal(text, "um dois\naa");
  // Erased letter by letter, it comes back at once; and in the middle of equal letters the cursor goes back to its place.
  steps.clear(); now = 0; for (let n = 3; n > 0; n--) { steps.add("aaab".slice(4 - n - 1), "aaab".slice(4 - n), [1, 1], [0, 0], now += 100); } assert.deepEqual(steps.undo("b"), { text: "aaab", start: 1, end: 1 });
  steps.clear(); steps.add("xaay", "xaaay", [1, 1], [2, 2], 1); assert.deepEqual(steps.undo("xaaay"), { text: "xaay", start: 1, end: 1 }); steps.add("xaay", "z", [0, 4], [1, 1], 2); assert.equal(steps.canRedo, false); assert.deepEqual(steps.undo("z"), { text: "xaay", start: 0, end: 4 });
});
test("a new piece has its room, and two of them become one without breaking what is around", () => {
  assert.deepEqual(room("# a\n", 4), { text: "# a\n\n", at: 5 }); assert.deepEqual(room("a\n\n\n\nb", 3), { text: "a\n\n\n\nb", at: 3 }); assert.deepEqual(room("```\n```", 7), { text: "```\n```\n\n", at: 9 }); assert.deepEqual(room("", 0), { text: "", at: 0 }); assert.deepEqual(room("a\n\nb", 2), { text: "a\n\n\n\nb", at: 3 });
  const glue = (a: string, b: string, back = true, kinds = ["text", "text"]) => { const text = `${a}\n\n${b}`, made = join({ kind: kinds[0]!, end: a.length }, { kind: kinds[1]!, start: a.length + 2, text: b.split("\n")[0]! }, back); return typeof made === "number" ? show({ text, start: made, end: made }) : show({ text: text.slice(0, made[0]) + text.slice(made[1]), start: made[0], end: made[0] }); };
  assert.equal(glue("um", "dois"), "um|dois"); assert.equal(glue("um", "- dois\n- três", true, ["text", "list"]), "um|dois\n- três"); assert.equal(glue("um", "## dois", false, ["text", "title"]), "um|dois");
  // A box of code keeps its last line: only the cursor goes to it.
  assert.equal(glue("```\nx\n```", "a", true, ["code", "text"]), "```\nx\n```|\n\na"); assert.equal(glue("a", "---", false, ["text", "rule"]), "a\n\n|---");
});
test("the two versions are compared line by line", () => {
  assert.deepEqual(compare("a\nb\nc\nd", "a\nx\nc\nd\ne").map(l => `${{ same: " ", mine: "-", file: "+" }[l.kind]}${l.text}`), [" a", "-b", "+x", " c", " d", "+e"]); assert.deepEqual(compare("", "").map(l => l.kind), ["same"]);
  const long = Array.from({ length: 3000 }, (_, i) => `m${i}`).join("\n"); assert.equal(compare(long, long.replaceAll("m", "f")).length, 6000);
});
test("a caixa de código, a tabela e a linha ficam separadas do resto, e Enter depois de três marcas fecha a caixa", () => {
  const cut = (s: { text: string; start: number; end: number }) => s.text.slice(s.start, s.end), at = (text: string) => { const start = text.indexOf("|"), clean = text.replace("|", ""); return { text: clean, start, end: start }; };
  const made = codeBox({ text: "antes select 1 depois", start: 6, end: 14 }, "sql"); assert.equal(made.text, "antes\n\n```sql\nselect 1\n```\n\n depois"); assert.equal(cut(made), "select 1");
  assert.equal(codeBox({ text: "", start: 0, end: 0 }, "").text, "```\n\n```\n"); assert.match(codeBox({ text: "a ``` b", start: 0, end: 7 }, "").text, /^````\n/);
  assert.equal(cut(table({ text: "x", start: 1, end: 1 })), "Coluna 1"); assert.equal(rule({ text: "x", start: 1, end: 1 }).text, "x\n\n---\n");
  assert.equal(enter(at("oi\n```sql|"))!.text, "oi\n```sql\n\n```"); assert.equal(enter(at("```sql\nselect 1\n```|")), null, "this one closes"); assert.equal(enter(at("```|\nselect\n```")), null, "already closed");
});
test("the search finds the words with or without accents, and says where they are in the text", () => {
  const text = "Relatório (1)\nrelatorio **RELATÓRIO**"; assert.deepEqual(places(text, "relatorio").map(([a, b]) => text.slice(a, b)), ["Relatório", "relatorio", "RELATÓRIO"]); assert.deepEqual(places(text, "(1)"), [[10, 13]]); assert.deepEqual(places(text, ""), []); assert.deepEqual(places("a.c abc", "a.c"), [[0, 3]]); assert.equal(places("a".repeat(5000), "a").length, 1000);
});
