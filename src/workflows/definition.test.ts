import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_WORKFLOW, activeWorkflow, type Workflow, type WorkflowEdge, validateWorkflow } from "./definition.ts";

const agents = new Set(["planejamento", "engenharia", "qualidade", "revisao"]);
const problems = (workflow: Workflow) => validateWorkflow(workflow, agents).map(p => p.message).join(" ");
const edges = (map: (e: WorkflowEdge) => WorkflowEdge | null): Workflow =>
  ({ ...DEFAULT_WORKFLOW, edges: DEFAULT_WORKFLOW.edges.flatMap(e => { const n = map(e); return n ? [n] : []; }) });

test("the default workflow is valid", () => assert.deepEqual(validateWorkflow(DEFAULT_WORKFLOW, agents), []));

test("unsafe or broken graphs are refused", () => {
  assert.match(problems(edges(e => e.from === "testes" && e.on === "failure" ? null : e)), /para onde ir quando não passa/);
  assert.match(problems(edges(e => e.from === "testes" && e.on === "success" ? { ...e, to: "concluir" } : e)), /sem outra IA conferir: .*“Concluir”/);
  assert.match(problems(edges(e => e.from === "implementar" ? { ...e, to: "revisao" } : e)), /sem passar pelos testes: “Planejamento” → “Implementar” → “Revisão independente”/);
  assert.match(problems(edges(e => e.from === "testes" && e.on === "failure" ? { ...e, to: "implementar" } : e)), /“Não passou” de “Testes” volta para “Implementar” sem limite/);
  assert.match(problems(edges(e => e.from === "plano" ? { ...e, to: "fantasma" } : e)), /etapa que não existe/);
  assert.match(problems({ ...DEFAULT_WORKFLOW, start: "x" }), /primeira etapa/);
  assert.match(problems({ ...DEFAULT_WORKFLOW, nodes: DEFAULT_WORKFLOW.nodes.map(n => n.id === "revisao" ? { ...n, agentId: "engenharia" } : n) }), /Ninguém confere o próprio trabalho/);
  assert.match(problems({ ...DEFAULT_WORKFLOW, nodes: DEFAULT_WORKFLOW.nodes.map(n => n.id === "retry" ? { ...n, retries: 0 } : n) }), /entre 1 e 5/);
});

test("switched-off steps are bypassed and their leftovers disappear", () => {
  const off = (...ids: string[]) => ({ ...DEFAULT_WORKFLOW, nodes: DEFAULT_WORKFLOW.nodes.map(n => ids.includes(n.id) ? { ...n, off: true } : n) });
  const ids = (w: typeof DEFAULT_WORKFLOW) => w.nodes.map(n => n.id).sort().join();
  const go = (w: typeof DEFAULT_WORKFLOW, from: string, on: "success" | "failure" | "human") => w.edges.find(e => e.from === from && e.on === on)?.to;
  const agents = new Set(["planejamento", "engenharia", "qualidade", "revisao"]);
  for (const list of [["retry"], ["revisao"], ["testes"], ["plano"], ["aprovacao"], ["plano", "testes", "retry", "revisao", "aprovacao"]]) assert.deepEqual(validateWorkflow(off(...list), agents), []);
  assert.equal(go(activeWorkflow(off("retry")), "testes", "failure"), "pausar");
  assert.equal(go(activeWorkflow(off("revisao")), "testes", "success"), "aprovacao", "a person still decides");
  const noTests = activeWorkflow(off("testes"));
  assert.equal(go(noTests, "implementar", "success"), "revisao");
  assert.ok(!noTests.nodes.some(n => n.id === "retry"), "retry only made sense after a failed test");
  assert.equal(activeWorkflow(off("plano")).start, "implementar");
  assert.equal(ids(activeWorkflow(off("plano", "testes", "retry", "revisao", "aprovacao"))), "concluir,implementar");
  assert.ok(validateWorkflow(off("concluir"), agents).length && validateWorkflow(off("plano", "implementar"), agents).length);
  assert.equal(activeWorkflow(DEFAULT_WORKFLOW), DEFAULT_WORKFLOW);
});

test("a flow without tests is one of documents, a person may send back without a limit, and the attempts do not begin again by themselves", () => {
  const n = (id: string, kind: any, agentId: string | null = null) => ({ id, name: id, kind, description: "", agentId, timeoutS: 60, retries: kind === "retry" ? 2 : 0, x: 0, y: 0 });
  const flow = (...edges: [string, string, "success" | "failure" | "human"][]): Workflow => ({ name: "x", description: "", start: "plano", nodes: [n("plano", "agent", "planejamento"), n("texto", "agent", "engenharia"), n("revisao", "review", "revisao"), n("voce", "approval"), n("limite", "retry"), n("pausar", "pause"), n("fim", "finish")], edges: edges.map(([from, to, on]) => ({ from, to, on })) });
  const base: [string, string, "success" | "failure" | "human"][] = [["plano", "texto", "success"], ["texto", "revisao", "success"], ["revisao", "fim", "success"], ["revisao", "voce", "human"], ["voce", "fim", "success"], ["limite", "texto", "success"]];
  assert.deepEqual(validateWorkflow(flow(...base, ["revisao", "limite", "failure"], ["limite", "pausar", "failure"], ["voce", "plano", "failure"]), agents), []);
  // Drawn by the person on 27/12/2026: the review goes straight back, and the end of the attempts begins again.
  const [loop, again] = validateWorkflow(flow(...base, ["revisao", "plano", "failure"], ["voce", "pausar", "failure"], ["plano", "limite", "failure"], ["limite", "plano", "failure"]), agents);
  assert.match(loop!.message, /“Não passou” de “revisao” volta para “plano” sem limite: “plano” → “texto” → “revisao” → “plano”/); assert.deepEqual(loop!.fix, { label: "Colocar o limite", kind: "limit", from: "revisao", on: "failure" });
  assert.match(again!.message, /tentativas acabam, o trabalho vai para “plano”/); assert.equal(again!.fix!.kind, "pause");
});
