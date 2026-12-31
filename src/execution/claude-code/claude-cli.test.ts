import assert from "node:assert/strict";
import { test } from "node:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { artifactSigns, askClaude, bridgeConfig, claudeArguments, claudeEnvironment, interpretReply, REQUIRED_FLAGS } from "./claude-cli.ts";

const base = { schema: { type: "object" }, writes: false, model: null, budgetUsd: 1 };
const exited = (line: object, exitCode = 1) => interpretReply({ status: "exited", exitCode, stdout: `{"type":"system"}\n${JSON.stringify({ type: "result", ...line })}\n`, stderr: "", treeEnded: true, leftovers: 0, elapsedMs: 1 });

test("every start keeps the locks, whatever is asked on top of them", () => {
  for (const more of [{}, { effort: "low" as const, tools: false as const }, { bridge: { name: "p", command: "/usr/bin/node", args: [], tools: ["a"] } }, { writes: true }]) { const args = claudeArguments({ ...base, ...more }, "bridge" in more ? "/tmp/x/p.json" : undefined); for (const flag of REQUIRED_FLAGS) assert.ok(args.includes(flag), flag); assert.equal(args[args.indexOf("--permission-prompts") + 1], "none"); assert.equal(args[args.indexOf("--output-format") + 1], "stream-json"); }
  assert.equal(claudeArguments(base).includes("--effort"), false); assert.equal(claudeArguments(base)[claudeArguments(base).indexOf("--tools") + 1], "Read,Glob,Grep");
  assert.equal(claudeArguments({ ...base, tools: false })[claudeArguments({ ...base, tools: false }).indexOf("--tools") + 1], ""); assert.equal(claudeArguments({ ...base, writes: true, tools: false })[claudeArguments({ ...base, writes: true, tools: false }).indexOf("--tools") + 1], "Read,Glob,Grep,Edit,Write", "writing never loses its tools by this way");
});
const BRIDGE = { name: "primorion-banco", command: "/usr/bin/node", args: ["/opt/ponte.mjs"], env: { PONTE_SENHA: "segredo-da-chamada" }, tools: ["list_tables", "select_data"] };
test("the bridge is off by itself; with it there is one server, the exact tools, and no tool of the AI's own", () => {
  assert.equal(claudeArguments(base).includes("--mcp-config"), false); assert.equal(claudeArguments(base).includes("--allowedTools"), false);
  const args = claudeArguments({ ...base, bridge: BRIDGE }, "/tmp/x/ponte.json");
  assert.deepEqual(args.slice(args.indexOf("--mcp-config"), args.indexOf("--mcp-config") + 5), ["--mcp-config", "/tmp/x/ponte.json", "--allowedTools", "mcp__primorion-banco__list_tables", "mcp__primorion-banco__select_data"]);
  assert.ok(args.includes("--strict-mcp-config") && args.includes("--restricted") && args.includes("--safe-mode")); assert.equal(args[args.indexOf("--tools") + 1], "", "neither a terminal nor a file to read"); assert.equal(args[args.indexOf("--permission-mode") + 1], "dontAsk");
  assert.doesNotMatch(args.join(" "), /segredo-da-chamada|ponte\.mjs/, "what the bridge needs goes in the file, never in an argument");
  assert.deepEqual(bridgeConfig(BRIDGE), { mcpServers: { "primorion-banco": { type: "stdio", command: "/usr/bin/node", args: ["/opt/ponte.mjs"], env: { PONTE_SENHA: "segredo-da-chamada" } } } });
  const bad = (more: object, file = "/tmp/x/ponte.json", writes = false) => assert.throws(() => claudeArguments({ ...base, writes, bridge: { ...BRIDGE, ...more } }, file), /Invalid bridge/, JSON.stringify(more));
  for (const tools of [[], ["*"], ["list_*"], ["mcp__x__y z"], ["a", "a"], ["Bash(rm)"], ["--dangerously-skip-permissions x"]]) bad({ tools });
  bad({ name: "Primorion Banco" }); bad({ name: "a__b" }); bad({ command: "node" }); bad({ env: { "A B": "x" } }); bad({}, "ponte.json"); bad({}, "/tmp/x/ponte.json", true);
  assert.throws(() => claudeArguments({ ...base, bridge: BRIDGE }), /Invalid bridge/, "never without its file"); assert.throws(() => claudeArguments(base, "/tmp/x/ponte.json"), /Invalid bridge/);
});
test("by the real way: the file of the bridge is read by the program, only by this user, and leaves at the end", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-ponte-teste-")), fake = path.join(dir, "claude"), seen = path.join(dir, "visto.json");
  writeFileSync(fake, `#!${process.execPath}\nconst fs = require("fs"), a = process.argv.slice(2), f = a[a.indexOf("--mcp-config") + 1];\nfs.writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ file: f, mode: fs.statSync(f).mode & 0o777, body: JSON.parse(fs.readFileSync(f, "utf8")), args: a }));\nconsole.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { ok: true }, usage: {} }));`); chmodSync(fake, 0o755);
  const ask = (more: object) => askClaude({ executable: fake, cwd: dir, prompt: "oi", schema: { type: "object" }, writes: false, model: null, budgetUsd: 1, timeoutMs: 20_000, ...more });
  const reply = await ask({ bridge: BRIDGE }), was = JSON.parse(readFileSync(seen, "utf8"));
  assert.equal(reply.outcome, "answered"); assert.equal(was.mode, 0o600); assert.deepEqual(was.body, bridgeConfig(BRIDGE)); assert.equal(existsSync(was.file), false, "it leaves at the end"); assert.doesNotMatch(was.args.join(" "), /segredo-da-chamada/);
  await assert.rejects(ask({ bridge: BRIDGE, writes: true }), /Invalid bridge/);
});
test("only what speaks of the account is the account (achados/claude-conta.md)", () => {
  for (const said of ["API Error: Request blocked before it reached Anthropic's API (HTTP 403)", "Authentication error · This may be a temporary network issue", "Could not refresh your login because another Claude Code process is refreshing it"]) assert.equal(exited({ subtype: "error", is_error: true, result: said }).outcome, "transient", said);
  for (const said of ["You are not authorized to use this model", "The author field is missing", "Error while logging the session", "catalog index not found", "Assigning the tool failed"]) assert.equal(exited({ subtype: "error", is_error: true, result: said }).outcome, "invalid", said);
  for (const said of ["Not logged in · Please run /login", "Login expired · Please run /login", "OAuth token revoked", "API Error: 401 Invalid authentication credentials", "Invalid API key"]) { const r = exited({ subtype: "error", is_error: true, result: said }); assert.equal(r.outcome, "credential", said); assert.match(r.detail, /^Falta entrar na conta do Claude Code\. Em Configurações, IAs/); assert.doesNotMatch(r.detail, /terminal/); }
  assert.equal(exited({ subtype: "success", is_error: false, structured_output: { a: 1 }, usage: { input_tokens: 2, output_tokens: 3 } }, 0).tokens, 5);
});

test("nothing besides the request leaves: telemetry and artifacts are off in every start, whatever the person had set", () => {
  const was = { ...process.env }; Object.assign(process.env, { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "0", DATABASE_URL: "postgres://u:p@h/db", ANTHROPIC_BASE_URL: "https://exemplo.test", DISABLE_TELEMETRY: "1" });
  try { const env = claudeEnvironment(); assert.equal(env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, "1"); assert.equal(env.CLAUDE_CODE_DISABLE_ARTIFACT, "1"); assert.equal(env.DATABASE_URL, undefined); assert.equal(env.DISABLE_TELEMETRY, "1", "what the person had switched off stays off"); assert.equal(env.ANTHROPIC_BASE_URL, "https://exemplo.test", "what the person set for their own account still goes"); }
  finally { for (const k of Object.keys(process.env)) if (!(k in was)) delete process.env[k]; Object.assign(process.env, was); }
});
test("the proof of activation sees a tool of artifacts and a published one", () => {
  const init = (tools: string[], servers: string[] = []) => JSON.stringify({ type: "system", subtype: "init", tools, mcp_servers: servers.map(name => ({ name, status: "connected" })) });
  assert.deepEqual(artifactSigns(`${init(["Read", "Glob"])}\n{"type":"result"}`), { tool: false, published: false });
  assert.equal(artifactSigns(init(["Read", "Artifact"])).tool, true); assert.equal(artifactSigns(init(["Read"], ["claude-artifacts"])).tool, true);
  assert.equal(artifactSigns('{"type":"result"}').tool, null, "without the list nothing is said by that way");
  assert.equal(artifactSigns('{"type":"result","result":"Publiquei em https://claude.ai/code/artifact/5fbea6f3-1111-2222"}').published, true); assert.equal(artifactSigns('{"x":"https://abc.claudeusercontent.com/p"}').published, true);
  assert.equal(artifactSigns('{"type":"result","result":"Não consigo publicar artefatos aqui."}').published, false);
});
