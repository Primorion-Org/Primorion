import assert from "node:assert/strict";
import { test } from "node:test";
import { FLOWS } from "../catalog/flows.ts";
import { DEFAULT_WORKFLOW, DESIGN_WORKFLOW, validateWorkflow, type EdgeCondition, type NodeKind, type Workflow } from "./definition.ts";
import { addLimit, connect, cutLine, foldLimits, limitOf, moveLine, ownLimit, pieceOf, putPiece, removeSteps, setLimit } from "./limits.ts";

const n = (id: string, kind: NodeKind, agentId: string | null = null) => ({ id, name: id, kind, description: "", agentId, timeoutS: 60, retries: 0, x: 0, y: 0 });
const plain: Workflow = { name: "x", description: "", start: "plano", nodes: [n("plano", "agent", "planejamento"), n("fazer", "agent", "engenharia"), n("testes", "gate", "qualidade"), n("rever", "review", "revisao"), n("fim", "finish")], edges: [["plano", "fazer"], ["fazer", "testes"], ["testes", "rever"], ["rever", "fim"]].map(([from, to]) => ({ from: from!, to: to!, on: "success" as EdgeCondition })) };
const lines = (w: Workflow) => foldLimits(w).lines.map(l => `${l.from} ${l.on} ${l.to}${l.limit ? ` ${l.limit.times}x ${l.limit.then}` : ""}`).sort(), all = new Set(["planejamento", "engenharia", "qualidade", "revisao"]);
const exits = () => ["success", "failure"] as const;

test("every flow of the Primorion and of the Loja is drawn without a step of attempts, and nothing of what is saved changes", () => {
  for (const w of [DEFAULT_WORKFLOW, DESIGN_WORKFLOW, ...Object.values(FLOWS)] as Workflow[]) {
    const before = JSON.stringify(w), f = foldLimits(w); assert.ok(!f.nodes.some(x => x.kind === "retry"), w.name); assert.ok(f.lines.some(l => l.limit), w.name); assert.equal(JSON.stringify(w), before);
    assert.ok(f.lines.every(l => f.nodes.some(x => x.id === l.from) && f.nodes.some(x => x.id === l.to)), w.name);
  }
  assert.deepEqual(limitOf(DEFAULT_WORKFLOW, "testes failure"), { retry: "retry", times: 2, then: "pausar", sharedBy: 1 });
});
test("one that is off, or not wired, stays a step", () => {
  assert.ok(foldLimits({ ...DEFAULT_WORKFLOW, nodes: DEFAULT_WORKFLOW.nodes.map(x => x.id === "retry" ? { ...x, off: true } : x) }).nodes.some(x => x.id === "retry"));
  assert.ok(foldLimits({ ...plain, nodes: [...plain.nodes, n("solto", "retry")] }).nodes.some(x => x.id === "solto"));
});
test("a line that goes back gets its limit and a place to stop, in whatever order the lines are drawn", () => {
  const back = connect(connect(plain, "testes", "failure", "fazer"), "rever", "failure", "fazer");
  assert.deepEqual(lines(back).filter(l => l.includes("failure")), ["rever failure fazer 2x no-6", "testes failure fazer 2x no-6"]);
  assert.equal(back.nodes.find(x => x.id === "no-6")!.kind, "pause"); assert.deepEqual(validateWorkflow(back, all), []);
  const first = connect(cutLine(plain, "fazer success"), "testes", "failure", "fazer"); assert.equal(limitOf(first, "testes failure"), undefined);
  const closed = connect(first, "fazer", "success", "testes"); assert.equal(limitOf(closed, "testes failure")!.times, 2); assert.equal(limitOf(closed, "fazer success"), undefined);
});
test("the person sends back without a limit, and a line forward has none", () => {
  const w = connect({ ...plain, nodes: [...plain.nodes, n("voce", "approval")] }, "rever", "human", "voce"); assert.equal(limitOf(connect(w, "voce", "failure", "plano"), "voce failure"), undefined); assert.equal(limitOf(w, "rever human"), undefined);
});
test("the number stays between 1 and 5, and cutting the line takes the limit away", () => {
  const w = connect(plain, "testes", "failure", "fazer"); assert.equal(limitOf(setLimit(w, "testes failure", { times: 9 }), "testes failure")!.times, 5); assert.equal(limitOf(setLimit(w, "testes failure", { times: 0 }), "testes failure")!.times, 1);
  assert.equal(limitOf(setLimit(w, "testes failure", { then: "" }), "testes failure")!.then, null);
  assert.ok(!cutLine(w, "testes failure").nodes.some(x => x.kind === "retry"));
});
test("two lines may spend the same attempts, and one of them can get its own", () => {
  const w = connect(plain, "testes", "failure", "fazer"), retry = limitOf(w, "testes failure")!.retry, both: Workflow = { ...w, edges: [...w.edges, { from: "rever", to: retry, on: "failure" }] };
  assert.equal(limitOf(both, "rever failure")!.sharedBy, 2); const own = ownLimit(both, "rever failure"); assert.deepEqual([limitOf(own, "rever failure")!.sharedBy, limitOf(own, "testes failure")!.sharedBy], [1, 1]); assert.deepEqual(validateWorkflow(own, all), []);
  assert.ok(foldLimits(cutLine(both, "rever failure")).lines.some(l => l.limit), "the other line keeps it");
});
test("moving an end keeps the number of attempts", () => {
  const w = setLimit(connect(plain, "testes", "failure", "fazer"), "testes failure", { times: 4 }), moved = moveLine(w, "testes failure", { to: "plano" }, exits);
  assert.ok(lines(moved).includes("testes failure plano 4x no-6")); assert.equal(moved.nodes.filter(x => x.kind === "retry").length, 1);
  assert.ok(lines(moveLine(plain, "testes success", { from: "plano" }, exits)).includes("plano success rever"));
  assert.equal(moveLine(plain, "testes success", { to: "testes" }, exits), plain);
});
test("taking a step out mends the way, and the beginning goes on", () => {
  const w = connect(plain, "testes", "failure", "fazer");
  const middle = removeSteps(w, new Set(["fazer"])); assert.deepEqual(lines(middle).filter(l => /plano|testes failure/.test(l)), ["plano success testes", "testes failure plano 2x no-6"]);
  assert.equal(removeSteps(w, new Set(["plano"])).start, "fazer"); assert.deepEqual(removeSteps(w, new Set(w.nodes.map(x => x.id))), { ...w, start: "", nodes: [], edges: [] });
  assert.ok(!removeSteps(w, new Set(["testes"])).nodes.some(x => x.kind === "retry"));
});
test("what did not pass never starts to pass because a step left", () => {
  const w = removeSteps(DEFAULT_WORKFLOW, new Set(["aprovacao"])); assert.ok(!w.edges.some(e => e.to === "concluir" && e.on !== "success"));
  const paused = removeSteps(DEFAULT_WORKFLOW, new Set(["pausar"])); assert.equal(limitOf(paused, "testes failure")!.then, null);
  const straight = connect({ ...plain, nodes: [...plain.nodes, n("voce", "approval")], edges: [...plain.edges, { from: "voce", to: "fim", on: "success" }] }, "testes", "failure", "voce"); assert.ok(!removeSteps(straight, new Set(["voce"])).edges.some(e => e.from === "testes" && e.on === "failure"));
});
test("a step of attempts that nobody uses is used, instead of making another", () => {
  const w = addLimit({ ...plain, nodes: [...plain.nodes, n("solto", "retry")], edges: [...plain.edges, { from: "testes", to: "fazer", on: "failure" }] }, "testes failure"); assert.equal(limitOf(w, "testes failure")!.retry, "solto"); assert.equal(w.nodes.filter(x => x.kind === "retry").length, 1);
});
test("putting a limit on a line that has one changes nothing", () => assert.equal(addLimit(DEFAULT_WORKFLOW, "testes failure"), DEFAULT_WORKFLOW));
test("a part of a flow is repeated with its lines, and each line that goes back has attempts of its own", () => {
  const w = setLimit(connect(plain, "testes", "failure", "fazer"), "testes failure", { times: 4 }), [now, ids] = putPiece(w, pieceOf(w, new Set(["fazer", "testes"])), 0, 200);
  assert.equal(ids.size, 2); const mine = foldLimits(now).lines.filter(l => ids.has(l.from)); assert.equal(mine.length, 2); const back = mine.find(l => l.limit)!; assert.deepEqual([back.limit!.times, back.limit!.sharedBy], [4, 1]); assert.notEqual(back.limit!.retry, limitOf(now, "testes failure")!.retry);
  assert.deepEqual(lines(w).every(l => lines(now).includes(l)), true); assert.equal(new Set(now.nodes.map(x => x.id)).size, now.nodes.length);
  const [alone] = putPiece({ name: "y", description: "", start: "", nodes: [], edges: [] }, pieceOf(w, new Set(["fazer", "testes"])), 0, 0); assert.ok(alone.start); assert.equal(foldLimits(alone).lines.filter(l => l.limit?.then).length, 1);
});
