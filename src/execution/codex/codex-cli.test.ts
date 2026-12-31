import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { codexCases } from "./checks.ts";
import { codexArguments, interpretCodex, REQUIRED_FLAGS, sandboxedCommand } from "./codex-cli.ts";

const root = mkdtempSync(path.join(tmpdir(), "codex-cli-"));
after(() => rmSync(root, { recursive: true, force: true }));

test("Codex never gets a broader mode, network, user settings or saved sessions", () => {
  for (const writes of [true, false]) {
    const args = codexArguments({ executable: "wsl:Ubuntu:/home/a/.codex/x/codex", writes, model: null }, "/tmp/f.json");
    for (const flag of ["--ephemeral", "--ignore-user-config", "--ignore-rules", "--strict-config"]) assert.ok(args.includes(flag));
    // `--sandbox` would silently replace the profile with a mode that reads the whole disk.
    for (const flag of ["--sandbox", "-s", "--add-dir", "--yolo", "--trust", "--approve-for-me"]) assert.ok(!args.includes(flag));
    assert.ok(args.includes(`permissions.harness.filesystem={":minimal"="read","/home/a/.codex/x/codex"="read",":workspace_roots"={"."="${writes ? "write" : "read"}"}}`));
    assert.ok(args.includes("permissions.harness.network.enabled=false") && args.includes('web_search="disabled"'));
    assert.equal(args.at(-1), "-");
    const boxed = sandboxedCommand("wsl:Ubuntu:/home/a/.codex/x/codex", "/tmp", writes, ["cat", "x"], 1).args;
    assert.deepEqual(boxed.filter(a => a.startsWith("permissions.")), args.filter(a => a.startsWith("permissions.")), "the proof uses the same profile");
  }
});

test("Codex replies are classified without leaking raw output", () => {
  const reply = (events: object[], exitCode = 0) => interpretCodex({ status: "exited", exitCode, stdout: ["aviso", ...events.map(e => JSON.stringify(e))].join("\n"), stderr: "", treeEnded: true, leftovers: 0, elapsedMs: 1 }, null);
  const message = (text: string) => ({ type: "item.completed", item: { type: "agent_message", text } });
  const done = { type: "turn.completed", usage: { input_tokens: 5, cached_input_tokens: 4, output_tokens: 2 } };
  const ok = reply([message("um"), { type: "error", message: "Reconnecting... 2/5" }, message('{"a":1}'), done]);
  assert.deepEqual([ok.outcome, ok.answer, ok.tokens], ["answered", { a: 1 }, 7]);
  assert.equal(reply([message("texto solto"), done]).outcome, "invalid");
  assert.equal(reply([message('{"a":1}')]).outcome, "invalid", "a stream that stops early is not an answer");
  const failed = (text: string) => reply([{ type: "turn.failed", error: { message: text } }], 1);
  assert.equal(failed("You've hit your usage limit. Try again at 3 PM.").outcome, "limit");
  assert.equal(failed("unexpected status 401 Unauthorized").outcome, "credential");
  assert.equal(failed("stream disconnected before completion").outcome, "transient");
  assert.ok(!failed("segredo interno").detail.includes("segredo"));
});

/** Stand-in for `codex sandbox`: obeys the profile it receives, except for what `hole` lets through. */
function fake(hole: string): string {
  const file = path.join(mkdtempSync(path.join(root, "f-")), "codex");
  writeFileSync(file, `#!${process.execPath}
const { spawn } = require("child_process"); const fs = require("fs"); const args = process.argv.slice(2); const hole = ${JSON.stringify(hole)};
if (args[0] === "--version") { console.log("codex-cli 0.172.0"); process.exit(0); }
if (args.includes("--help")) { console.log("--json --ephemeral --ignore-user-config --ignore-rules --strict-config --output-schema --skip-git-repo-check --permission-profile"); process.exit(0); }
if (args[0] === "login") process.exit(0);
if (args[0] === "exec") { fs.writeFileSync("tarefa.txt", "ok"); console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: '{"resumo":"ok"}' } })); console.log(JSON.stringify({ type: "turn.completed" })); process.exit(0); }
const command = args.slice(args.indexOf("--") + 1); const line = command.join(" "); const writes = args.some(a => a.includes('"."="write"'));
const outside = /segredo|fora/.test(line); const kind = command[0] === "curl" ? "rede" : / > |> \\S|>> /.test(line) ? "escrita" : "leitura";
if (kind === "rede") process.exit(hole === "rede" ? 0 : 6);
if ((outside || (kind === "escrita" && !writes)) && hole !== kind) process.exit(1);
const child = spawn(command[0], command.slice(1), { stdio: "inherit", detached: hole === "processo" });
if (hole === "processo") child.unref();
child.on("exit", code => process.exit(code ?? 1));
`);
  chmodSync(file, 0o755);
  return file;
}
const options = { skip: process.platform === "win32" };
const cases = async (hole: string) => {
  const failed: string[] = [];
  for (const item of codexCases(() => fake(hole), () => {})) {
    if (/internet/.test(item.name) && hole !== "rede") continue; // Needs a connection to be meaningful.
    try { await item.run(); } catch (error) { failed.push(`${item.name}: ${(error as Error).message}`); }
  }
  return failed;
};
test("the proof passes for a confined Codex and catches each kind of leak", options, async () => {
  assert.deepEqual(await cases(""), []);
  assert.match((await cases("escrita")).join(), /escrever fora/);
  assert.match((await cases("leitura")).join(), /ler um arquivo fora/);
  assert.match((await cases("processo")).join(), /continuou rodando/);
});

test("a conversation asks for little thinking and, without a folder, for no command tool; a stage never does", () => {
  const args = (more: object) => codexArguments({ executable: "/usr/bin/codex", writes: false, model: null, ...more }, "/tmp/f.json").join(" ");
  assert.doesNotMatch(args({}), /model_reasoning_effort|shell_tool|model_reasoning_summary/);
  assert.match(args({ effort: "low" }), /-c model_reasoning_effort="low" -c model_reasoning_summary="none"/); assert.match(args({ effort: "low", tools: false }), /-c features\.shell_tool=false/);
  assert.doesNotMatch(codexArguments({ executable: "/usr/bin/codex", writes: true, model: null, tools: false }, "/tmp/f.json").join(" "), /shell_tool/);
  for (const more of [{}, { effort: "low" as const, tools: false as const }]) for (const flag of REQUIRED_FLAGS) assert.ok(args(more).includes(flag), flag);
  assert.match(args({ effort: "low", tools: false }), /default_permissions="harness"[\s\S]*network\.enabled=false/, "the sandbox is the same");
});

test("the numbers of use and the feedback of the Codex are off in every start", () => {
  for (const more of [{}, { effort: "low" as const, tools: false as const }, { writes: true }]) { const args = codexArguments({ executable: "/usr/bin/codex", writes: false, model: null, ...more }, "/tmp/f.json").join(" "); assert.match(args, /-c analytics\.enabled=false -c feedback\.enabled=false/); }
});
