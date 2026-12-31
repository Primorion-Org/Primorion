import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { interpretReply } from "../../execution/claude-code/claude-cli.ts";
import { Accounts, understood } from "./accounts.ts";
import { drive, GOOD, setup, WRITE } from "./real-fixture.ts";

const claude = (result: string) => understood("claude-code", interpretReply({ status: "exited", exitCode: 1, stdout: JSON.stringify({ type: "result", subtype: "success", is_error: true, result }), stderr: "", elapsedMs: 1, treeEnded: true } as never));

test("only what speaks of the account asks the person to sign in", () => {
  // From code.claude.com/docs/en/errors.
  for (const said of ["Not logged in · Please run /login", "Login expired · Please run /login", "Failed to authenticate: OAuth session expired and could not be refreshed", "API Error: 401 Invalid authentication credentials", "OAuth token revoked", "Your account does not have access to Claude. Please login again or contact your administrator."]) {
    const reply = claude(said); assert.equal(reply.outcome, "credential", said); assert.match(reply.detail, /Falta entrar na conta do Claude Code.*“Entrar na conta”/); assert.doesNotMatch(reply.detail, /terminal/);
  }
  // Signing in again does not solve these.
  for (const said of ["API Error: Request blocked before it reached Anthropic's API (HTTP 403)", "Authentication error · This may be a temporary network issue", "Could not refresh your login because another Claude Code process is refreshing it"]) assert.equal(claude(said).outcome, "transient", said);
  for (const said of ["The author field is missing", "You are not authorized to use this model", "Error while logging the session", "catalog index not found", "Assigning the tool failed"]) assert.equal(claude(said).outcome, "invalid", said);
  assert.equal(claude("You've hit your weekly limit").outcome, "limit");
});

test("what is remembered: a use without an account, after closing too, until a good one or a new sign-in", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "contas-")), file = path.join(dir, "contas-ias.json"); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let now = 10; const a = new Accounts(), clock = () => now, reply = (outcome: string, detail = "") => ({ outcome, detail }) as never; a.keepIn(file, clock);
  a.saw("codex", reply("credential"), 9); assert.equal(a.since("codex"), 10); assert.equal(a.since("claude-code"), null);
  const later = new Accounts(); later.keepIn(file, clock); assert.equal(later.since("codex"), 10, "closing does not forget");
  for (const outcome of ["transient", "invalid", "stopped"]) { a.saw("codex", reply(outcome), now); assert.equal(a.since("codex"), 10, outcome); }
  a.saw("codex", reply("answered"), now); assert.equal(a.since("codex"), null); assert.equal(readFileSync(file, "utf8"), "{}");
  now = 20; a.enter("codex"); a.saw("codex", reply("credential"), 15); assert.equal(a.since("codex"), null, "it was asked before signing in");
  now = 30; a.saw("codex", reply("credential"), 25); assert.equal(a.since("codex"), 30);
  a.saw("opencode", reply("credential"), now); assert.equal(a.since("opencode"), null, "it has no account");
  a.saw("gemini", reply("credential", "O Google bloqueou o acesso desta conta ao Antigravity."), now); assert.equal(a.since("gemini"), null, "signing in does not solve it");
});

test("a run whose AI is without an account remembers it, and neither the choice nor the activation changes", { skip: process.platform === "win32" }, async () => {
  const s = await setup(`if (!fs.existsSync(${JSON.stringify(path.join(tmpdir(), "nunca-existe"))})) { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Login expired · Please run /login" })); process.exit(1); } ${WRITE(GOOD)}`);
  const { id } = s.runs.create(s.input), run = await drive(s, id);
  assert.equal(run.state, "BLOCKED"); assert.match(run.blockedReason!, /Claude Code/); assert.ok(s.real.accounts.since("claude-code"));
  assert.deepEqual(s.real.engines(), ["claude-code"], "it is still the one that was chosen, and a new use is tried");
  const reply = await s.real.ask("claude-code", { cwd: s.dir, prompt: "x", schema: { type: "object", properties: {} }, budgetUsd: 1, timeoutMs: 20_000, signal: new AbortController().signal });
  assert.equal(reply.outcome, "credential"); s.db.close();
});
