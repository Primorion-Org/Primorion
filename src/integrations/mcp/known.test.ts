import assert from "node:assert/strict";
import { test } from "node:test";
import { describeMcp, groupMcps, programOf } from "./known.ts";

const at = (name: string, source: string, target: string) => ({ name, source, target, transport: "stdio" as const, variables: [] });
test("the same server in two programs is one, and different ones stay apart", () => {
  const figcraft = String.raw`"C:\Program Files\ArtCraft\FigCraft\figcraft-cli.exe" mcp`;
  const groups = groupMcps([at("figcraft", "Claude Code", figcraft), at("figcraft", "Codex", `${figcraft} --headless`), at("fotos", "Codex", "npx -y @modelcontextprotocol/server-filesystem C:/Fotos"), at("notas", "Codex", "npx -y @modelcontextprotocol/server-filesystem C:/Notas")]);
  assert.deepEqual(groups.map(g => [g.name, g.sources]), [["figcraft", ["Claude Code", "Codex"]], ["fotos", ["Codex"]], ["notas", ["Codex"]]]);
  assert.equal(groups[0]!.ways.length, 2);
});
test("says what a server is without its command", () => {
  assert.equal(programOf("npx -y @playwright/mcp@latest --headless"), "@playwright/mcp");
  assert.equal(programOf(String.raw`cmd /c npx.cmd some-mcp`), "some-mcp");
  assert.equal(describeMcp("figcraft", "x").title, "FigCraft");
  assert.equal(describeMcp("telas", "npx -y @playwright/mcp").title, "Playwright");
  assert.equal(describeMcp("node_repl", String.raw`C:\Users\Ana\AppData\Local\OpenAI\Codex\runtimes\cua_node\1\bin\node_repl.exe`).inner, true);
  assert.deepEqual(describeMcp("coisa", "npx coisa-minha"), { title: "coisa", about: "Programa que os agentes poderão usar." });
});
