import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { OURS, sweepLeftovers } from "./leftovers.ts";

test("at the start, only the old temporary folders of the Primorion leave, and never one whose program is alive", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-sobras-")), old = new Date(Date.now() - 3 * 24 * 60 * 60_000);
  const make = (name: string, files: Record<string, string> = { stdin: "o pedido da pessoa" }, aged = true) => { const at = path.join(dir, name); mkdirSync(at); for (const [f, body] of Object.entries(files)) { writeFileSync(path.join(at, f), body); if (aged) utimesSync(path.join(at, f), old, old); } if (aged) utimesSync(at, old, old); return at; };
  const left = make("agent-harness-Ab12Cd"), codex = make("harness-codex-Zz9900"), bridge = make("harness-ponte-aaaaaa"), mcp = make("primorion-mcp-bbbbbb");
  const fresh = make("agent-harness-Fresco", undefined, false), working = make("agent-harness-Vivo00", { stdin: "x", "spec.json": JSON.stringify({ owner: process.pid }) });
  const dead = make("agent-harness-Morto0", { stdin: "x", "spec.json": JSON.stringify({ owner: 2 ** 22 + 12345 }), "started.json": JSON.stringify({ pid: 2 ** 22 + 12346 }) });
  const others = [make("outra-coisa-Ab12Cd"), make("agent-harness-"), make("agent-harness-Ab12Cd-copia"), make("harness-real-Ab12Cd"), make("minha-pasta")];
  const mine = path.join(dir, "documentos"); mkdirSync(mine); writeFileSync(path.join(mine, "importante.txt"), "x"); symlinkSync(mine, path.join(dir, "agent-harness-Link00")); utimesSync(mine, old, old);
  const gone = await sweepLeftovers(Date.now(), dir);
  assert.deepEqual([...gone].sort(), ["agent-harness-Ab12Cd", "agent-harness-Morto0", "harness-codex-Zz9900", "harness-ponte-aaaaaa", "primorion-mcp-bbbbbb"]);
  for (const at of [left, codex, bridge, mcp, dead]) assert.equal(existsSync(at), false, at);
  for (const at of [fresh, working, ...others, path.join(mine, "importante.txt")]) assert.equal(existsSync(at), true, at);
  assert.deepEqual(await sweepLeftovers(Date.now(), path.join(dir, "nao-existe")), []);
  for (const name of ["agent-harness-../x", "agent-harness-abc", "x-agent-harness-Ab12Cd", "harness-telas-Ab12Cd"]) assert.equal(OURS.test(name), false, name);
});
