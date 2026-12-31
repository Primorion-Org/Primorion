/** The state that did not change does not travel again, and everything that changed does. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { RealExecutor } from "../core/runs/real-executor.ts";
import { startServer } from "./server.ts";

test("estado: sem novidade vem só a hora; qualquer mudança traz tudo na pergunta seguinte", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-estado-")), real = new RealExecutor({ evidencePath: path.join(dir, "n.json"), workspacesPath: path.join(dir, "t"), claude: () => null, codex: () => null });
  let now = 1_800_000_000_000; const server = await startServer({ port: 0, databasePath: path.join(dir, "b.sqlite"), real, clock: () => now });
  try {
    const headers = { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ask = (mark = "") => fetch(`${server.url}/api/state`, { headers: { ...headers, ...(mark ? { "X-Primorion-Tenho": mark } : {}) } }), send = (at: string, body: unknown) => fetch(`${server.url}/api/${at}`, { method: "POST", headers, body: JSON.stringify(body) });
    // While the computer is still being looked at, the state changes by itself: it settles in a moment.
    let mark = "", same: Response; const end = Date.now() + 60_000;
    for (;;) { const first = await ask(); assert.equal(first.status, 200); mark = first.headers.get("x-primorion-marca")!; assert.ok(mark); assert.equal((await first.json() as { now: number }).now, now); now += 5000; same = await ask(mark); if (same.status === 304 || Date.now() > end) break; await same.text(); await new Promise(r => setTimeout(r, 300)); }
    assert.deepEqual([same.status, same.headers.get("x-primorion-agora"), await same.text()], [304, String(now), ""]);
    assert.equal((await send("settings", { theme: "dark" })).status, 200);
    const next = await ask(mark), told = await next.json() as { settings: { theme: string } }; assert.deepEqual([next.status, told.settings.theme], [200, "dark"]); assert.notEqual(next.headers.get("x-primorion-marca"), mark);
    // Who does not say what it has, as an older page, receives it whole.
    assert.equal((await ask()).status, 200);
  } finally { await server.close(); }
});
