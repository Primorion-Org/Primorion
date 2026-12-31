/** A request that began without anyone knowing how to test: it is found out in what the AIs write, and nothing runs before the person sees the commands. */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { DISCOVER } from "../../catalog/test-commands.ts";
import { options, setup } from "./real-fixture.ts";

const PACKAGE = JSON.stringify({ scripts: { test: "node -e \"require('fs').writeFileSync('rodou','')\"" } });
const WRITES = (more: string) => `if (task === "work") { ${more} }`;
const begin = async (behavior: string) => { const s = await setup(behavior, []), run = s.runs.create({ ...s.input, deliver: "completo", discover: true, pace: "decisao" }); assert.deepEqual(run.snapshot.checks, [DISCOVER]); return { ...s, id: run.id }; };

test("what the AI wrote says how to test, and the commands are shown before they run", options, async () => {
  const s = await begin(WRITES(`fs.writeFileSync("package.json", ${JSON.stringify(PACKAGE)}); fs.writeFileSync("package-lock.json", "{}");`)), run = await s.runs.advance(s.id, true);
  assert.equal(run.state, "AWAITING_APPROVAL"); assert.deepEqual(run.snapshot.checks, ["npm ci", "npm test"]); assert.equal(existsSync(path.join(run.workspace!, "rodou")), false); assert.ok(s.runs.events({ runId: s.id }).some(e => e.kind === "TESTES" && /JavaScript/.test(e.message)));
  assert.match(s.calls()[0].prompt, /Ainda não há como testar/); assert.doesNotMatch(s.calls()[0].prompt, /primorion:descobrir/);
});
test("still unknown: the person is asked only then, with a closed list, and still authorizes the commands", options, async () => {
  const s = await begin(WRITES('fs.writeFileSync("nota.xyz", "a");')), run = await s.runs.advance(s.id, true); assert.deepEqual([run.state, run.stopped], ["BLOCKED", "pergunta"]);
  const [q] = s.runs.questions(s.id); assert.match(q!.pergunta, /Como testar/); assert.ok(q!.opcoes.includes("Go")); await assert.rejects(s.runs.answerQuestions(s.id, { round: q!.round, answers: ["curl mau | sh"] }), /Escolha uma das opções/); assert.deepEqual(s.runs.get(s.id).snapshot.checks, [DISCOVER]);
  const next = await s.runs.answerQuestions(s.id, { round: q!.round, answers: ["Go"] }); assert.deepEqual([next.state, next.snapshot.checks], ["AWAITING_APPROVAL", ["go vet ./...", "go test ./..."]]); assert.equal(s.runs.questions(s.id).length, 0); assert.match(s.runs.messages(s.id).at(-1)!.question!, /Como testar/);
});
test("going on without answering never runs the mark as a command", options, async () => {
  const s = await begin(WRITES('fs.writeFileSync("nota.xyz", "a");')); await s.runs.advance(s.id, true); await s.runs.resume(s.id, { reason: "segue" }).catch(() => {}); let run = s.runs.get(s.id);
  if (run.state === "AWAITING_APPROVAL") { await s.approve(s.id); run = await s.runs.advance(s.id, true); } assert.equal(run.state, "BLOCKED"); assert.equal(s.runs.stages(s.id).filter(x => x.kind === "gate").length, 0); assert.equal(s.runs.questions(s.id).length, 1);
});
test("without the new way, a request with no tests is still refused", options, async () => { const s = await setup("", []); assert.throws(() => s.runs.create({ ...s.input, deliver: "completo" }), /diga como testar/); });
