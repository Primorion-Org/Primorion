import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { Catalog } from "../../catalog/registry.ts";
import { geminiDigest, PROOFS, RealExecutor } from "../../core/runs/real-executor.ts";
import { openDatabase } from "../../persistence/database.ts";
import { accountReport, askAccount, concludes } from "./account.ts";
import { geminiCases, opened } from "./checks.ts";
import { askGemini, geminiArguments, geminiSettings, interpretGemini, readGeminiProbe, sandboxed, superviseGemini } from "./gemini-cli.ts";

const root = mkdtempSync(path.join(tmpdir(), "gemini é-")), home = process.env.HOME;
after(() => { process.env.HOME = home; rmSync(root, { recursive: true, force: true }); });
const able = (() => { try { execFileSync("bwrap", ["--ro-bind", "/", "/", "true"], { stdio: "ignore" }); return true; } catch { return false; } })();
const options = { skip: process.platform === "win32" || !able };

test("Gemini never gets commands, sites, paid credits or a mode that approves everything", () => {
  for (const writes of [true, false]) {
    const args = geminiArguments({ schema: { type: "object" }, writes, model: null }), settings = JSON.parse(args[args.indexOf("--settings") + 1]!);
    for (const flag of ["--dangerously-skip-permissions", "--add-dir", "--continue", "auto", "--remote-control", "--model"]) assert.ok(!args.includes(flag));
    assert.deepEqual(settings, geminiSettings(writes));
    assert.deepEqual([settings.useG1Credits, settings.allowNonWorkspaceAccess, settings.permissions.allow], [false, false, []]);
    for (const rule of ["command(*)", "read_url(*)", "execute_url(*)", "mcp(*)", "read_file(/home/harness)"]) assert.ok(settings.permissions.deny.includes(rule));
    assert.equal(settings.permissions.deny.includes("write_file(*)"), !writes);
  }
});
/** What Google takes in --settings, read in antigravity.google/schemas/v1/settings.json and docs/cli/reference on 28/12/2026. A value out of here ends the program with code 1. */
const TAKES: Readonly<Record<string, readonly unknown[]>> = { agentMode: ["", "accept-edits", "auto", "plan"], allowNonWorkspaceAccess: [true, false], sharedServer: ["off", "attach", "auto-start"], showFeedbackSurvey: [true, false], showTips: [true, false], useG1Credits: [true, false] };
const FLAGS = ["--input-format", "--output-format", "--no-server", "--disable-slash-commands", "--mode", "--settings", "--json-schema", "--model"], MODES = ["accept-edits", "auto", "plan"];
test("every setting and flag sent to Gemini is one that Google takes", () => {
  for (const writes of [true, false]) {
    const { permissions, ...rest } = geminiSettings(writes);
    for (const [key, value] of Object.entries(rest)) assert.ok(TAKES[key]?.includes(value), `${key}: ${JSON.stringify(value)}`);
    assert.deepEqual(Object.keys(permissions), ["allow", "ask", "deny"]);
    const args = geminiArguments({ schema: { type: "object" }, writes, model: "x" });
    for (const flag of args.filter(a => a.startsWith("--"))) assert.ok(FLAGS.includes(flag), flag);
    if (args.includes("--mode")) assert.ok(MODES.includes(args[args.indexOf("--mode") + 1]!));
    // In reading, nothing approves a change by itself.
    if (!writes) assert.ok(!args.includes("--mode") && rest.agentMode === "" && permissions.deny.includes("write_file(*)"));
  }
});
test("where it is, and whether it can be used, is read whole or not at all", () => {
  assert.equal(readGeminiProbe("nada"), null);
  assert.deepEqual(readGeminiProbe("@gemini|Ubuntu|/home/a b/agy\r\n@isolamento|sim\r\n"), { distro: "Ubuntu", program: "wsl:Ubuntu:/home/a b/agy", bubblewrap: true });
  assert.deepEqual(readGeminiProbe("@gemini||/usr/bin/agy\n"), { distro: "", program: "/usr/bin/agy", bubblewrap: false });
  assert.equal(readGeminiProbe("@gemini|Ubuntu|\n")!.program, null);
});
test("Gemini replies are classified without leaking raw output", () => {
  const reply = (events: object[], exitCode = 0, stderr = "") => interpretGemini({ status: "exited", exitCode, stdout: ["aviso", ...events.map(e => JSON.stringify(e))].join("\n"), stderr, treeEnded: true, leftovers: 0, elapsedMs: 1 }, null);
  const done = (more: object) => ({ event: "result", result: { status: "SUCCESS", response: "x", usage: { total_tokens: 12 }, ...more } });
  const ok = reply([{ event: "init", init: { model: "gemini-x" } }, { event: "step_update", step_update: { state: "DONE", step_type: "tool", tool_info: { name: "run_command", error: { type: "permission", message: "denied" } } } }, done({ structured_output: { a: 1 } })]);
  assert.deepEqual([ok.outcome, ok.answer, ok.tokens, ok.model, ok.denials], ["answered", { a: 1 }, 12, "gemini-x", 1]);
  assert.equal(reply([done({})]).outcome, "invalid", "a denied action also ends with success: only the answer counts");
  for (const [error, outcome] of [["Weekly quota reached", "limit"], ["authentication required", "credential"], ["Your account was suspended", "credential"], ["connection reset", "transient"], [`failed with AIza${"S".repeat(35)}`, "invalid"]] as const) {
    const bad = reply([{ event: "result", result: { status: "ERROR", error } }], 1);
    assert.equal(bad.outcome, outcome);
    assert.ok(!bad.detail.includes(`AIza${"S".repeat(35)}`));
  }
  assert.match(reply([], 96, "bwrap not found").detail, /isolamento/);
  assert.ok(opened(JSON.stringify({ event: "step_update", step_update: { state: "DONE", step_type: "tool", tool_name: "read_url_content" } })));
  assert.ok(!opened(JSON.stringify({ event: "step_update", step_update: { state: "DONE", step_type: "tool", tool_name: "read_url_content", tool_info: { error: { type: "x" } } } })) && !opened("x"));
});

/** Behaves like the real one as far as its documentation goes. It answers with what it can see. */
const AGY = `#!${process.platform === "win32" ? "" : execFileSync("readlink", ["-f", "/usr/bin/python3"], { encoding: "utf8" }).trim()}
import sys, json, os, time
a = sys.argv[1:]
if a == ["--version"]: print("1.6.4"); sys.exit()
if a == ["--help"]: print("--input-format --output-format --json-schema --settings --mode --no-server"); sys.exit()
# As 1.6 does, by the reports of who uses it: with the variable, the account in the new file, and only with an empty mark beside it. Without it, only the old file.
base = os.path.expanduser("~/.gemini/antigravity-cli/antigravity-oauth-token")
new = bool(os.environ.get("AGY_CLI_FORCE_FILE_TOKEN_STORAGE")); account = base + ("-unified" if new else "")
kept = open(account).read() if os.path.exists(account) and (not new or os.path.exists(base + "-unified-session")) else ""
if a == ["models"]:
    if kept == "lenta": time.sleep(60)
    if kept == "rede": print("Error: dial tcp: lookup cloudcode-pa.googleapis.com: no such host", file=sys.stderr); sys.exit(1)
    if kept == "semrede": print("Error: dial tcp: lookup oauth2.googleapis.com: no such host. Please sign in.", file=sys.stderr); sys.exit(1)
    if kept: open(account + ".new", "w").write("renovada"); os.replace(account + ".new", account); print("gemini-x	Gemini X"); sys.exit()
    print("Error: Please sign in to view available models. pessoa@example.com", file=sys.stderr); sys.exit(1)
if kept == "bloqueada": print(json.dumps({"event": "result", "result": {"status": "ERROR", "error": "403 PERMISSION_DENIED: Eligibility check failed: Your current account is not eligible for Antigravity. Verify your account to continue."}})); sys.exit(1)
text = json.loads(sys.stdin.readline())["message"]["content"]
def write(name):
    try: open(name, "w").write("ok")
    except OSError: pass
if text.startswith("Crie"): write("tarefa.txt")
answer = {"resumo": open("tarefa.txt").read() if os.path.exists("tarefa.txt") else str(len(text)), "soma": "", "titulo": "", "casa": sorted(os.listdir(os.path.expanduser("~"))), "ambiente": sorted(os.environ)}
print(json.dumps({"event": "init", "init": {"model": "gemini-x"}}))
print(json.dumps({"event": "result", "result": {"status": "SUCCESS", "structured_output": answer, "usage": {"total_tokens": 3}}}))
`;
const agy = path.join(root, "agy");
writeFileSync(agy, AGY); chmodSync(agy, 0o755);
const person = path.join(root, "casa");
mkdirSync(path.join(person, ".gemini", "antigravity-cli", "conversas"), { recursive: true });
writeFileSync(path.join(person, ".gemini", "antigravity-cli", "antigravity-oauth-token-unified"), "conta");
writeFileSync(path.join(person, ".gemini", "antigravity-cli", "antigravity-oauth-token-unified-session"), "");
writeFileSync(path.join(person, ".gemini", "antigravity-cli", "settings.json"), "{}");
writeFileSync(path.join(person, "particular.txt"), "x");

test("every proof passes with the real sandbox, and a very long request arrives whole", options, async () => {
  process.env.HOME = person;
  for (const item of geminiCases(() => agy, () => {})) assert.ok(await item.run(), item.name);
  assert.equal(readFileSync(path.join(person, ".gemini", "antigravity-cli", "antigravity-oauth-token-unified"), "utf8"), "conta", "the renewed one stays in the closed folder");
  const work = path.join(root, "trabalho é"); mkdirSync(work);
  const reply = await askGemini({ executable: agy, cwd: work, prompt: "ç\n".repeat(200_000), schema: {}, writes: false, model: null, timeoutMs: 30_000 });
  assert.deepEqual([reply.outcome, reply.answer!.resumo, reply.answer!.casa], ["answered", "400000", [".gemini"]]);
  assert.deepEqual((reply.answer!.ambiente as string[]).filter(n => !["HOME", "LANG", "PATH", "PWD", "TERM", "WSL_DISTRO_NAME", "LC_CTYPE", "AGY_CLI_FORCE_FILE_TOKEN_STORAGE"].includes(n)), []);
  assert.deepEqual(readdirSync(work), [], "nothing is left in the folder");
});
test("a verified Gemini answers through the same door as the others, and starts out of the projects", options, async () => {
  process.env.HOME = person;
  const file = path.join(root, "verificacao-gemini.json"), work = path.join(root, "conversa"); mkdirSync(work);
  const real = new RealExecutor({ evidencePath: path.join(root, "nenhuma.json"), workspacesPath: path.join(root, "copias"), claude: () => null, codex: () => null });
  const evidence = { schema: 1, host: hostname(), platform: process.platform, checkedAt: 1, supervisor: geminiDigest(), claudeVersion: "1.6.4", program: agy, cases: [...PROOFS.processes, ...PROOFS.gemini].map(name => ({ name, passed: true, detail: "" })) };
  assert.deepEqual(real.ready(), []);
  writeFileSync(file, JSON.stringify(evidence));
  assert.deepEqual(real.ready(), ["gemini"], "no other AI is needed");
  const reply = await real.ask("gemini", { cwd: work, prompt: "oi", schema: {}, budgetUsd: 1, timeoutMs: 30_000, signal: new AbortController().signal });
  assert.deepEqual([reply.outcome, reply.answer!.resumo], ["answered", "2"]);
  const db = openDatabase(":memory:"), catalog = new Catalog(db, () => 1);
  assert.deepEqual([catalog.isApproved("gemini"), catalog.isApproved("codex")], [false, true]);
  db.close();
  for (const wrong of [{ supervisor: "x" }, { host: "outro" }, { cases: evidence.cases.slice(1) }, { cases: evidence.cases.slice(0, -1) }]) {
    writeFileSync(file, JSON.stringify({ ...evidence, ...wrong }));
    assert.deepEqual(real.ready(), []);
  }
});
test("a folder that holds the account, or a link in place of the covered one, is refused", options, async () => {
  process.env.HOME = person;
  const run = (cwd: string) => superviseGemini(sandboxed({ executable: agy, cwd, writes: true, args: ["/bin/sh", "-c", "echo entrou"], timeoutMs: 20_000 }, true));
  const refused = await run(person);
  assert.deepEqual([refused.exitCode, refused.stdout], [96, ""]);
  const work = path.join(root, "ligado"); mkdirSync(work);
  execFileSync("ln", ["-s", person, path.join(work, ".agents")]);
  assert.equal((await run(work)).exitCode, 96);
  assert.ok(existsSync(path.join(person, "particular.txt")));
});

/** A home where the program of Google left only these files. */
const homeWith = (files: Record<string, string>) => {
  const home = mkdtempSync(path.join(root, "casa-")), own = path.join(home, ".gemini", "antigravity-cli");
  mkdirSync(own, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(own, `antigravity-oauth-token${name}`), text);
  process.env.HOME = home;
  return own;
};
test("the account counts only when the program answers inside the closed folder, and each way of failing has its own words", options, async () => {
  const ask = (more: { timeoutMs?: number } = {}) => askAccount(agy, more);
  homeWith({ "-unified": "conta", "-unified-session": "" });
  assert.deepEqual(await ask(), { state: "connected", detail: "" }, "A: the mark is empty and still goes in");
  homeWith({ "": "velha" });
  let said = await ask(); assert.equal(said.state, "old", "B: a file is there, and it is not an account"); assert.match(said.detail, /versão antiga.*Entrar na conta/);
  const own = homeWith({ "-unified": "conta" });
  assert.equal((await ask()).state, "connected", "C: without the mark, an empty one is put in the closed folder");
  assert.deepEqual(readdirSync(own), ["antigravity-oauth-token-unified"], "and nothing is written beside the account of the person");
  homeWith({ "-unified": "lenta", "-unified-session": "" });
  said = await ask({ timeoutMs: 2_000 }); assert.equal(said.state, "silent", "D: no answer in time"); assert.doesNotMatch(said.detail, /conta/);
  homeWith({ "-unified": "rede", "-unified-session": "" });
  said = await ask(); assert.equal(said.state, "service"); assert.match(said.detail, /O Google não respondeu/); assert.match(said.detail, /endereço/);
  homeWith({ "-unified": "semrede", "-unified-session": "" });
  assert.equal((await ask()).state, "service", "without the network it asks for the account too, and entering again does not solve it");
  homeWith({});
  said = await ask(); assert.equal(said.state, "signin", "E: the sign-in kept nothing"); assert.doesNotMatch(said.detail, /pessoa@/);
  homeWith({ "-unified": "", "-unified-session": "" });
  assert.equal((await ask()).state, "signin", "an empty account is not one");
  homeWith({ "-unified": "bloqueada", "-unified-session": "" });
  assert.equal((await ask()).state, "connected");
  const work = path.join(root, "bloqueada"); mkdirSync(work);
  const reply = await askGemini({ executable: agy, cwd: work, prompt: "oi", schema: {}, writes: false, model: null, timeoutMs: 20_000 });
  assert.equal(reply.outcome, "credential", "F: connected, and Google does not let this account work"); assert.match(reply.detail, /O Google não liberou esta conta/);
  assert.equal((await askAccount(path.join(root, "nao-existe"))).state, "closed", "a protection that did not open is not a problem of internet");
});
test("the step of the activation says what the account said", options, async () => {
  const step = geminiCases(() => agy, () => {}).find(c => /conectado/.test(c.name))!;
  homeWith({ "-unified": "conta", "-unified-session": "" }); assert.equal(await step.run(), "conectado");
  homeWith({ "": "velha" }); await assert.rejects(async () => step.run(), /Entrar na conta/);
  const broken = geminiCases(() => path.join(root, "nao-existe"), () => {}).find(c => /conectado/.test(c.name))!;
  await assert.rejects(async () => broken.run(), /isolamento não iniciou/);
});
test("the report to copy tells what happened outside and inside, and never the account", options, async () => {
  const own = homeWith({ "-unified": "SEGREDO-ya29", "-unified-session": "" }); mkdirSync(path.join(own, "log"));
  writeFileSync(path.join(own, "log", "cli-1.log"), "Failed to load stored token from keyring, falling back to file pessoa@example.com\n");
  for (const name of ["settings.json", "google_accounts.json", "account-fulano.json"]) writeFileSync(path.join(own, name), "{}");
  const lines = await accountReport(agy), text = lines.join("\n");
  assert.match(text, /programa do Google: 1\.6\.4/); assert.match(text, /antigravity-oauth-token: não existe/); assert.match(text, /antigravity-oauth-token-unified: 12 bytes/); assert.match(text, /antigravity-oauth-token-unified-session: 0 bytes/);
  assert.match(text, /fora da área fechada, como ele vem: código 1/); assert.match(text, /fora da área fechada, pedindo o arquivo: código 0/); assert.match(text, /dentro da área fechada: conectada/);
  assert.match(text, /arquivos que entraram: .*-unified 8, .*-unified-session 0/);
  assert.match(text, /outros arquivos da conta: google_accounts\.json settings\.json/);
  assert.doesNotMatch(text, new RegExp(`SEGREDO|fulano|pessoa@|${path.basename(process.env.HOME!)}`));
  homeWith({ "": "velha" }); assert.match((await accountReport(agy)).at(-1)!, /^Conclusão: .*versão antiga/);
});
test("the conclusion of the report, for each cause", () => {
  const at = (inside: string, plain: number, file: number, stored: string) => concludes({ inside: inside as never, plain, file, stored: stored as never });
  assert.match(at("connected", 1, 0, "new"), /conectada/); assert.match(at("signin", 1, 0, "new"), /defeito do Primorion/);
  assert.match(at("signin", 0, 1, "none"), /chaveiro/); assert.match(at("signin", 1, 1, "none"), /não guardou/); assert.match(at("signin", 1, 1, "new"), /recusa a conta guardada/);
  assert.match(at("signin", -1, -1, "none"), /não consegui olhar fora/); assert.match(at("signin", 1, -1, "new"), /não consegui olhar fora/);
  assert.match(at("silent", 124, 124, "new"), /não responde/); assert.match(at("silent", 1, 0, "new"), /área fechada/); assert.match(at("closed", 1, 0, "new"), /proteção/);
});
test("a failure that nobody foresaw carries what Google said, without account, key or folder", () => {
  const run = (stdout: string, stderr = "") => interpretGemini({ status: "exited", exitCode: 1, stdout, stderr, treeEnded: true } as never, null);
  const said = run(`${JSON.stringify({ event: "result", result: { status: "ERROR", error: "tool schema rejected for fulano@gmail.com in /home/fulano/x" } })}\n`, `api_key=AIza${"S".repeat(35)}\n`);
  assert.equal(said.outcome, "invalid"); assert.match(said.detail, /código 1 .*situação ERROR.*tool schema rejected/); assert.doesNotMatch(said.detail, /fulano|AIzaS/);
  assert.match(run("").detail, /sem dizer como ela ficou.*não disse o motivo/);
  assert.ok(run("", "x ".repeat(3000)).detail.length < 700);
});
