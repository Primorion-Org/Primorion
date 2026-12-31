import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { launchOf, McpConnections } from "./connections.ts";
import { McpVault } from "./secrets.ts";

const own = (target: string, transport: "stdio" | "http" = "stdio") => ({ id: "x", name: "X", transport, target });
test("o que está escrito vira um programa, sem passar por um terminal", () => {
  assert.deepEqual(launchOf(own('"C:\\Program Files\\DBFlux\\dbflux.exe" mcp --client-id ia')), { transport: "program", program: "C:\\Program Files\\DBFlux\\dbflux.exe", args: ["mcp", "--client-id", "ia"] });
  assert.deepEqual(launchOf(own("cmd /c npx -y @playwright/mcp --headless")), { transport: "npx", package: "@playwright/mcp", args: ["--headless"], node: "18" });
  assert.deepEqual(launchOf(own("programa a&calc")), { transport: "program", program: "programa", args: ["a&calc"] });
  assert.deepEqual(launchOf(own("https://mcp.exemplo.com/mcp", "http")), { transport: "http", url: "https://mcp.exemplo.com/mcp" });
  assert.match(String(launchOf(own("http://mcp.exemplo.com", "http"))), /https/);
  assert.match(String(launchOf(own("npx algo --token •••"))), /não lê chaves/);
});
test("o teste de um MCP da pessoa fica guardado, e desinstalar apaga", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "mcp-own-")), seal = { seal: async (t: string) => t, open: async (t: string) => t };
  const c = new McpConnections({ vault: new McpVault(folder, seal), clock: () => 5, paused: () => false, test: async () => ({ ok: true, at: 5, server: "X", tools: [], problem: null }) });
  assert.deepEqual(c.own([own("x")]), {}); assert.equal((await c.tryOwn(own("x"))).ok, true); assert.equal(c.own([own("x")]).x?.ok, true);
  c.forgetOwn("x"); assert.deepEqual(c.own([own("x")]), {}); rmSync(folder, { recursive: true, force: true });
  const stopped = new McpConnections({ vault: new McpVault(folder, seal), clock: () => 5, paused: () => true }); await assert.rejects(stopped.tryOwn(own("x")));
});
