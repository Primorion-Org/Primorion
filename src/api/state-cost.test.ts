import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { RealExecutor } from "../core/runs/real-executor.ts";
import { startServer } from "./server.ts";

test("abrir o Primorion não carrega o motor de pedido antes de alguém executar", () => {
  const code = `import { registerHooks } from "node:module"; let n = 0; registerHooks({ load(url, c, next) { if (url.includes("@langchain")) n++; return next(url, c); } }); await import(${JSON.stringify(new URL("./server.ts", import.meta.url).href)}); console.log("carregados " + n);`;
  const { stdout, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
  assert.match(stdout, /carregados 0\b/, stderr);
});

test("a situação da tela não lê as respostas das IAs de pedidos que não estão paradas, e confere cada IA uma vez", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-custo-"));
  class Counted extends RealExecutor { asked = 0; override availability() { this.asked++; return super.availability(); } }
  const real = new Counted({ evidencePath: path.join(dir, "nenhuma.json"), workspacesPath: path.join(dir, "t"), claude: () => null, codex: () => null });
  const server = await startServer({ port: 0, databasePath: path.join(dir, "a.sqlite"), real });
  const call = async (at: string, body?: unknown): Promise<any> => { const r = await fetch(`${server.url}/api/${at}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }); assert.equal(r.status, 200); return r.json(); };
  try {
    const { agents } = await call("state");
    const project = await call("projects", { name: "P", description: "", rootPath: "", workflowId: "implementacao", team: agents.map((a: any) => a.id) });
    for (let i = 0; i < 5; i++) await call("runs", { projectId: project.id, title: `T${i}`, objective: `O${i}`, criteria: "C", scenario: "success", requireApproval: true });
    const plain = DatabaseSync.prototype.prepare; let reads = 0; real.asked = 0;
    DatabaseSync.prototype.prepare = function (sql: string) { if (/FROM stage_outputs/.test(sql)) reads++; return plain.call(this, sql); };
    try { await call("state"); } finally { DatabaseSync.prototype.prepare = plain; }
    assert.equal(reads, 0);
    assert.equal(real.asked, 1);
  } finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
});
