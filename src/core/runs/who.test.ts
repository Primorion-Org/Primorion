/** Each AI alone takes a request from the beginning to the end, and none takes the place of another by itself. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { AI_IDS, type ProviderName } from "../../catalog/ais.ts";
import { FACTORY_AGENTS } from "../../catalog/factory.ts";
import { STORE } from "../../catalog/store.ts";
import { AGENT_MODELS, DESIGN_AGENT } from "../../catalog/templates.ts";
import { drive, GOOD, options, setup, WRITE } from "./real-fixture.ts";
import { geminiDigest, opencodeDigest, programIdentity, PROOFS } from "./real-executor.ts";
import { RunService } from "./run-service.ts";
import { whoWorks } from "./who.ts";

test("no agent of the program or of the Loja depends on Claude or Codex, and what a person chose is respected", () => {
  const all = [...FACTORY_AGENTS, DESIGN_AGENT, ...AGENT_MODELS.map(m => m[1]), ...STORE.flatMap(i => i.kind === "agent" ? [i.body] : [])]; assert.ok(all.length > 10);
  for (const agent of all) for (const ai of AI_IDS) assert.deepEqual(whoWorks(agent.bindings, [ai]).map(b => b.provider), [ai], `${agent.name} com ${ai}`);
  const mine = [{ provider: "gemini", model: "x" }] as const;
  assert.deepEqual(whoWorks(mine, ["claude-code", "codex"]), []); assert.deepEqual(whoWorks(mine, ["codex"], "codex"), [{ provider: "codex", model: "" }]); assert.deepEqual(whoWorks(mine, ["codex"], "gemini"), []);
  assert.deepEqual(whoWorks([{ provider: "claude-code", model: "opus" }, { provider: "codex", model: "" }], ["opencode"]), [], "a model written by hand is a choice");
});

/** Speaks as `agy` and as `opencode` do. It runs in the real closed folder of each one. */
const PYTHON = (kind: "gemini" | "opencode") => `#!${execFileSync("readlink", ["-f", "/usr/bin/python3"], { encoding: "utf8" }).trim()}
import sys, json
text = sys.stdin.read()
task = "plan" if '"passos"' in text or "passos" in " ".join(sys.argv) else "review" if '"decisao"' in text and '"achados"' in text or "achados" in " ".join(sys.argv) else "work"
if task == "work":
    open("soma.mjs", "w").write("export const soma = (a, b) => a + b;")
    open("teste.mjs", "w").write(${JSON.stringify(GOOD)})
answer = {"resumo": "plano", "passos": ["x"], "riscos": [], "pendencias": [], "perguntas": []} if task == "plan" else {"decisao": "aprovado", "resumo": "ok", "achados": []} if task == "review" else {"resumo": "feito", "pendencias": [], "perguntas": []}
${kind === "gemini" ? 'print(json.dumps({"event": "init", "init": {"model": "gemini-x"}}))\nprint(json.dumps({"event": "result", "result": {"status": "SUCCESS", "structured_output": answer, "usage": {"total_tokens": 3}}}))' : 'print(json.dumps({"type": "text", "part": {"id": "1", "text": json.dumps(answer)}}))'}
`;
async function four() {
  const s = await setup(WRITE(GOOD), undefined, false, WRITE(GOOD)), home = path.join(s.dir, "casa"), account = path.join(home, ".gemini", "antigravity-cli"); mkdirSync(account, { recursive: true });
  writeFileSync(path.join(account, "antigravity-oauth-token-unified"), "conta"); writeFileSync(path.join(account, "antigravity-oauth-token-unified-session"), ""); writeFileSync(path.join(account, "settings.json"), "{}");
  const program = (kind: "gemini" | "opencode", supervisor: string) => {
    const file = path.join(s.dir, kind === "gemini" ? "agy" : "opencode"); writeFileSync(file, PYTHON(kind)); chmodSync(file, 0o755);
    writeFileSync(path.join(s.dir, `verificacao-${kind}.json`), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: 1, supervisor, claudeVersion: "1.0.0", program: programIdentity(file), cases: [...PROOFS.processes, ...PROOFS[kind]].map(name => ({ name, passed: true, detail: "" })) }));
  };
  program("gemini", geminiDigest()); program("opencode", opencodeDigest());
  const allowed = new Set<ProviderName>(); s.real.isApproved = ai => allowed.has(ai);
  return { ...s, home, allow: (...ais: ProviderName[]) => { allowed.clear(); for (const ai of ais) allowed.add(ai); } };
}
for (const ai of AI_IDS) test(`${ai} alone does the whole request, with the agents as they come`, options, async t => {
  const s = await four(), before = process.env.HOME; process.env.HOME = s.home; t.after(() => { process.env.HOME = before; });
  s.allow(ai); assert.deepEqual([s.real.ready().length, s.real.engines()], [4, [ai]]);
  const { id } = s.runs.create(s.input); s.runs.requireAdvance(id);
  const run = await drive(s, id); assert.equal(run.state, "COMPLETED", run.blockedReason ?? "");
  assert.deepEqual([...new Set(s.runs.stages(id).filter(x => x.kind === "agent" || x.kind === "review").map(x => x.provider))], [ai]);
  assert.ok(s.runs.events({ runId: id }).some(e => /não há revisão por outra IA/.test(e.message)), "it is said that the same AI reviews");
});

test("who is missing is said with the agent and the AI, and the request may be given to one of them", options, async t => {
  const s = await four(), before = process.env.HOME; process.env.HOME = s.home; t.after(() => { process.env.HOME = before; });
  const writer = s.catalog.get("agent", "engenharia"); s.catalog.save("agent", writer.id, writer.version, { ...writer.body, bindings: [{ provider: "opencode", model: "" }] });
  s.allow("codex");
  assert.throws(() => s.runs.create(s.input), /Engenharia usa opencode\. opencode está pronta, mas só para conversar.*Usar também nos projetos/);
  assert.throws(() => s.runs.create({ ...s.input, ai: "gemini" }), /usa Gemini.*só para conversar/); assert.throws(() => s.runs.create({ ...s.input, ai: "outra" }), /inválid/);
  const all = s.runs.create({ ...s.input, ai: "codex" }).id; s.runs.requireAdvance(all); assert.equal((await drive(s, all)).state, "COMPLETED");
  assert.deepEqual([...new Set(s.runs.stages(all).flatMap(x => x.kind === "agent" || x.kind === "review" ? [x.provider] : []))], ["codex"]);
  // Released when it was made, and not any more when it starts: the same screen solves it.
  s.allow("codex", "opencode"); const { id } = s.runs.create(s.input); s.allow("codex");
  assert.throws(() => s.runs.requireAdvance(id), /Engenharia usa opencode/); assert.deepEqual([s.runs.detail(id).chooser!.agent, s.runs.detail(id).chooser!.provider], ["Engenharia", null]);
  assert.throws(() => s.runs.chooseAi(id, { ai: "opencode" }), /só para conversar/);
  s.runs.chooseAi(id, { ai: "codex", node: s.runs.detail(id).chooser!.node }); s.runs.requireAdvance(id); assert.equal(s.runs.detail(id).chooser, null);
  // And in the middle of the work.
  s.allow("codex", "opencode"); const late = s.runs.create(s.input).id; await s.runs.advance(late, false); s.allow("codex");
  const run = await s.runs.advance(late, true); assert.equal(run.state, "BLOCKED"); assert.match(run.blockedReason!, /Engenharia usa opencode/); assert.equal(s.runs.detail(late).chooser!.name, s.runs.stages(late).at(-1)!.name);
});

test("an account that left stops the step with a question, and the other AI goes on only when the person says so", options, async () => {
  const s = await setup(`if (task === "plan") reply({ subtype: "success", is_error: true, result: "Not logged in · Please run /login" }); ${WRITE(GOOD)}`, undefined, false, WRITE(GOOD));
  const { id } = s.runs.create({ ...s.input, pace: "fim" }); let run = await s.runs.advance(id, true);
  assert.equal(run.state, "BLOCKED"); assert.match(run.blockedReason!, /Falta entrar na conta do Claude Code/); assert.deepEqual(s.runs.stages(id).map(x => x.provider), ["claude-code"]);
  s.runs.chooseAi(id, { ai: "codex" }); await s.runs.resume(id, { reason: "", checkpoint: null }); run = await drive(s, id);
  assert.equal(run.state, "COMPLETED", run.blockedReason ?? ""); assert.deepEqual(s.runs.stages(id).filter(x => x.kind === "review" || x.kind === "agent").slice(1).map(x => x.provider), ["codex", "codex", "codex"]);
  // The choice is of the file, so closing the Primorion does not lose it.
  assert.equal(new RunService(s.db, s.catalog, s.incidents, s.clock, s.real).decisions(id).filter(d => d.kind === "ai").length, 1);
});
