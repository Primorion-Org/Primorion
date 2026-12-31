import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reducedEnvironment } from "../execution/supervisor/supervisor.ts";
import { REQUIRED_FLAGS as CLAUDE } from "../execution/claude-code/claude-cli.ts";
import { REQUIRED_FLAGS as CODEX } from "../execution/codex/codex-cli.ts";
import { TOOLS } from "./tools.ts";

const source = readFileSync(new URL("../api/routes/mcp.ts", import.meta.url), "utf8");
const table = source.slice(source.indexOf("const table:"), source.indexOf("/** A line for the record"));

test("the list of tools is closed: these eleven, and only two make an AI work", () => {
  assert.deepEqual(TOOLS.map(t => t.name), ["projetos", "pedidos", "fluxos", "erros", "criar_projeto", "criar_pedido", "acompanhar", "resultado", "o_que_mudou", "comecar", "responder"]);
  assert.deepEqual(TOOLS.filter(t => t.level === "age").map(t => t.name), ["comecar", "responder"]);
  assert.deepEqual(TOOLS.filter(t => t.level === "cria").map(t => t.name), ["criar_projeto", "criar_pedido"]);
  for (const t of TOOLS) {
    assert.match(t.name, /^[a-z_]{1,64}$/);
    assert.ok(t.description.length >= 80 && t.description.length <= 1100, `${t.name}: ${t.description.length}`);
    assert.equal((t.inputSchema as { additionalProperties: boolean }).additionalProperties, false);
    assert.ok(!/—/.test(t.description), "no long dash in a text for the person");
  }
  // The whole list, as an AI receives it, stays small: it is paid in every conversation.
  assert.ok(JSON.stringify(TOOLS).length < 12_000, String(JSON.stringify(TOOLS).length));
});

test("no tool reaches what only the person does: approve, bring, erase, install, accounts, settings, the keys themselves", () => {
  // Every method of the core that the table uses, held against the short list of what an AI may cause.
  const allowed: Record<string, readonly string[]> = {
    runs: ["list", "get", "questions", "waiting", "isWorking", "twin", "create", "events", "going", "used", "stages", "report", "diff", "requireAdvance", "advanceInBackground", "advance", "answerQuestions"],
    catalog: ["projects", "list", "saveProject", "removedAt", "settings", "get"],
    incidents: ["list"],
    keys: [],
  };
  for (const [service, may] of Object.entries(allowed)) {
    const used = [...new Set([...table.matchAll(new RegExp(`\\b${service}\\.(\\w+)`, "g"))].map(m => m[1]!))];
    assert.deepEqual(used.filter(m => !may.includes(m)), [], `${service}: a tool uses something outside the list`);
  }
  for (const never of ["decide", "apply", "approveAndBring", "finish", "cancel", "clean", "reconcile", "resume", "remove", "uninstall", "install", "saveSettings", "setPreference", "setPaused", "restoreBackup", "bringBack", "connections", "environment", "updates", "rules", "edit", "comment", "refresh", "control", "stop"]) {
    assert.ok(!new RegExp(`\\b(runs|catalog|incidents)\\.${never}\\b`).test(table), never);
  }
  // The table is the only thing a call reaches, and the routes of the page are not consulted for it.
  assert.match(source, /await table\[tool\.name\]\(key, input\)/);
  assert.ok(!/routes\b.*\bfor \(const \[method/.test(source.slice(source.indexOf("async function call"), source.indexOf("// --- The screen"))));
  const server = readFileSync(new URL("../api/server.ts", import.meta.url), "utf8"), door = server.indexOf('if (target === "/api/mcp/call")'), page = server.indexOf("timingSafeEqual(supplied, expected)");
  assert.ok(door > 0 && door < page, "the door of the AIs is answered before, and apart from, the key of the page");
});

test("an AI inside an execution never gets the connection: no key in its variables, and none of the MCPs of the person", () => {
  process.env.PRIMORION_CHAVE = "pmcp_0123456789_segredo"; process.env.PRIMORION_DADOS = "/x";
  try { const env = reducedEnvironment(); assert.equal(env.PRIMORION_CHAVE, undefined); assert.equal(env.PRIMORION_DADOS, undefined); }
  finally { delete process.env.PRIMORION_CHAVE; delete process.env.PRIMORION_DADOS; }
  assert.ok(CLAUDE.includes("--strict-mcp-config"), "Claude Code is opened without the MCPs of the person");
  assert.ok(CODEX.includes("--ignore-user-config"), "Codex is opened without the file of the person");
  assert.match(readFileSync(new URL("../execution/gemini/gemini-cli.ts", import.meta.url), "utf8"), /"mcp\(\*\)"/, "Gemini has every MCP denied");
});
