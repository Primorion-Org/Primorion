/** Shared by the tests of real execution: a project in a temporary folder and stand-ins for the AIs and for FigCraft. */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import { Catalog } from "../../catalog/registry.ts";
import { initializeRepository } from "../../integrations/git/workspace.ts";
import { Incidents } from "../../learning/incidents.ts";
import { fakeFigcraft } from "../../integrations/figcraft/fake.ts";
import { openDatabase } from "../../persistence/database.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "./real-executor.ts";
import { RunService } from "./run-service.ts";

// The stand-in for Claude Code is a script, which Windows cannot start as a program.
export const options = { skip: process.platform === "win32" };
export const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "harness-real-")));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

const proof = (kind: keyof typeof PROOFS) => PROOFS[kind].map(name => ({ name, passed: true, detail: "" }));
/** `behavior` is JavaScript with `task`, `prompt`, `round` and `answer(body)` in scope; cwd is the workspace. */
export async function setup(behavior: string, checks = ["node teste.mjs"], plain = false, codexBehavior: string | null = null) {
  const dir = path.join(root, String(++n));
  const project = path.join(dir, "projeto");
  mkdirSync(project, { recursive: true });
  writeFileSync(path.join(project, "README.md"), "# Soma\n");
  const claude = path.join(dir, "claude");
  writeFileSync(claude, `#!${process.execPath}
const fs = require("fs"); const prompt = fs.readFileSync(0, "utf8"); const args = process.argv.slice(2);
const schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
const task = schema.properties.passos ? "plan" : schema.properties.decisao ? "review" : "work";
const log = ${JSON.stringify(path.join(dir, "chamadas.jsonl"))};
fs.appendFileSync(log, JSON.stringify({ task, args, prompt }) + "\\n");
const round = fs.readFileSync(log, "utf8").trim().split("\\n").filter(l => JSON.parse(l).task === task).length;
const reply = extra => { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0.1, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: { "modelo-x": {} }, permission_denials: [], ...extra })); process.exit(extra.is_error ? 1 : 0); };
const answer = body => reply({ structured_output: body });
const defaults = () => answer(task === "plan" ? { resumo: "plano", passos: ["criar soma"], riscos: [], pendencias: [] } : task === "review" ? { decisao: "aprovado", resumo: "ok", achados: [] } : { resumo: "feito", pendencias: ["publicar"] });
${behavior}
defaults();
`);
  chmodSync(claude, 0o755);
  const codex = path.join(dir, "codex");
  writeFileSync(codex, `#!${process.execPath}
const fs = require("fs"); const prompt = fs.readFileSync(0, "utf8"); const args = process.argv.slice(2);
const schema = JSON.parse(fs.readFileSync(args[args.indexOf("--output-schema") + 1], "utf8"));
const task = schema.properties.passos ? "plan" : schema.properties.decisao ? "review" : "work";
fs.appendFileSync(${JSON.stringify(path.join(dir, "codex.jsonl"))}, JSON.stringify({ task, args, prompt }) + "\\n");
const event = e => console.log(JSON.stringify(e));
const fail = message => { event({ type: "turn.failed", error: { message } }); process.exit(1); };
const answer = body => { event({ type: "thread.started", thread_id: "x" }); event({ type: "item.completed", item: { type: "agent_message", text: "pensando" } }); event({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify(body) } }); event({ type: "turn.completed", usage: { input_tokens: 7, output_tokens: 3 } }); process.exit(0); };
${codexBehavior ?? ""}
answer(task === "plan" ? { resumo: "plano", passos: ["x"], riscos: [], pendencias: [] } : task === "review" ? { decisao: "aprovado", resumo: "ok", achados: [] } : { resumo: "feito pelo codex", pendencias: [] });
`);
  chmodSync(codex, 0o755);
  const figcraft: { file: string | null } = { file: fakeFigcraft(dir) };
  const evidencePath = path.join(dir, "evidencia.json");
  if (codexBehavior !== null) writeFileSync(path.join(dir, "verificacao-codex.json"), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: 1, supervisor: codexDigest(), claudeVersion: "codex-cli 0.172.0", program: programIdentity(codex), cases: proof("codex") }));
  const evidence = { schema: 1, host: hostname(), platform: process.platform, checkedAt: 1, supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: proof("claude") };
  writeFileSync(evidencePath, JSON.stringify(evidence));
  const db = openDatabase(":memory:");
  let now = Date.now();
  const clock = () => (now = Math.max(now + 1, Date.now()));
  const catalog = new Catalog(db, clock);
  catalog.seed();
  const real = new RealExecutor({ workspacesPath: path.join(dir, "trabalho"), evidencePath, claude: () => claude, codex: () => codex, figcraft: () => figcraft.file });
  const incidents = new Incidents(db, clock), runs = new RunService(db, catalog, incidents, clock, real);
  if (!plain) await initializeRepository(project);
  const saved = catalog.saveProject(null, { name: "Soma", description: "", rootPath: project, workflowId: "implementacao", team: catalog.list("agent").map(a => a.id), allowAgents: true, checks });
  const input = { projectId: saved.id, title: "Criar soma", objective: "Somar", criteria: "2+2=4", scenario: "success", requireApproval: false, mode: "real", budgetUsd: 2 };
  const calls = () => readFileSync(path.join(dir, "chamadas.jsonl"), "utf8").trim().split("\n").map(l => JSON.parse(l));
  const approve = (id: string) => runs.decide(id, { decision: "approved", reason: "ok", fingerprint: runs.fingerprint(runs.get(id)) });
  return { db, clock, incidents, figcraft, dir, project, catalog, runs, saved, input, calls, approve, evidencePath, evidence, real };
}
export const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
export const WRITE = (test: string) => `if (task === "work") { fs.writeFileSync("soma.mjs", "export const soma = (a, b) => a + b;"); fs.writeFileSync("teste.mjs", ${JSON.stringify(test)}); }`;
export const GOOD = 'import { soma } from "./soma.mjs"; if (soma(2, 2) !== 4) process.exit(1); console.log("ok");';

export const SCREENS = (name = "Login") => JSON.stringify([{ type: "frame", name, width: 1440, height: 900, props: { fill: "#fff" }, children: [{ type: "text", text: "Entrar" }] }]);
/** `drawing` is what the designer does; the other stages work as usual. */
export const DESIGN = (drawing: string) => `const design = /você só desenha/.test(prompt); if (design) { fs.mkdirSync("design", { recursive: true }); const draw = (text, notes = "# Telas") => { fs.writeFileSync("design/telas.json", text); fs.writeFileSync("design/especificacao.md", notes); }; ${drawing} } else ${WRITE(GOOD)}`;
export const withDesign = async (behavior: string) => {
  const s = await setup(behavior);
  const project = s.catalog.saveProject(s.saved.id, { ...s.saved, workflowId: "implementacao-com-design", team: s.catalog.list("agent").map(a => a.id) });
  return { ...s, input: { ...s.input, projectId: project.id } };
};
/** Approves and goes on until there is nothing else to decide. */
export const drive = async (s: Awaited<ReturnType<typeof setup>>, id: string) => {
  let run = s.runs.get(id);
  for (let n = 0; n < 20 && !["COMPLETED", "BLOCKED"].includes(run.state); n++) {
    if (run.state === "AWAITING_APPROVAL") { await s.approve(id); run = s.runs.get(id); }
    if (!["COMPLETED", "BLOCKED"].includes(run.state)) run = await s.runs.advance(id, true);
  }
  return run;
};
