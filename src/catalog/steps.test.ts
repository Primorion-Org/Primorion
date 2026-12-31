import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../persistence/database.ts";
import { Catalog } from "./registry.ts";

test("the old names of the steps change once, and a name that the person writes later stays", () => {
  const db = openDatabase(":memory:"), catalog = new Catalog(db, () => 1); catalog.seed();
  const now = () => catalog.get("workflow", "implementacao"), old: Record<string, string> = { plano: "Plano", retry: "Retry", aprovacao: "Aprovação humana" };
  assert.deepEqual(["plano", "retry", "aprovacao"].map(id => now().body.nodes.find(n => n.id === id)!.name), ["Planejamento", "Tentar de novo", "Sua aprovação"]);
  // As an earlier version left it.
  catalog.save("workflow", "implementacao", now().version, { ...now().body, nodes: now().body.nodes.map(n => ({ ...n, name: old[n.id] ?? n.name })) });
  db.prepare("DELETE FROM settings WHERE key='steps-named'").run();
  catalog.seed(); assert.equal(now().body.nodes.find(n => n.id === "plano")!.name, "Planejamento"); assert.equal(now().body.nodes.find(n => n.id === "retry")!.name, "Tentar de novo");
  const version = now().version; catalog.seed(); assert.equal(now().version, version);
  catalog.save("workflow", "implementacao", version, { ...now().body, nodes: now().body.nodes.map(n => n.id === "plano" ? { ...n, name: "Plano" } : n) });
  catalog.seed(); assert.equal(now().body.nodes.find(n => n.id === "plano")!.name, "Plano");
});
test("a draft keeps what is missing, never reaches an execution, and leaves with the version or with the flow", () => {
  const db = openDatabase(":memory:"), catalog = new Catalog(db, () => 1); catalog.seed(); const flow = catalog.get("workflow", "implementacao").body, half = { ...flow, edges: flow.edges.slice(1) };
  assert.throws(() => catalog.save("workflow", "implementacao", 1, half)); assert.equal(catalog.saveDraft("implementacao", 1, half).id, "implementacao"); assert.deepEqual(catalog.get("workflow", "implementacao").body, flow); assert.equal(catalog.drafts()[0]!.body.edges.length, half.edges.length);
  catalog.publish("implementacao", 1, { ...flow, description: "outra" }, "implementacao"); assert.equal(catalog.drafts().length, 0);
  const fresh = catalog.saveDraft(null, 0, { name: "", description: "", start: "", nodes: [], edges: [] }); assert.equal(fresh.id, "rascunho-1"); assert.equal(catalog.saveDraft(null, 0, { ...flow, name: "Meu" }).id, "rascunho-2"); assert.ok(!catalog.list("workflow").some(w => w.id.startsWith("rascunho")));
  const saved = catalog.publish(null, 0, { ...flow, name: "Meu" }, "rascunho-2"); assert.equal(saved.id, "meu"); assert.deepEqual(catalog.drafts().map(d => d.id), ["rascunho-1"]);
  // A version that is refused keeps the draft.
  assert.throws(() => catalog.publish(null, 0, half, "rascunho-1")); assert.equal(catalog.drafts().length, 1);
  catalog.saveDraft("meu", 1, half); catalog.uninstall("workflow", "meu"); assert.deepEqual(catalog.drafts().map(d => d.id), ["rascunho-1"]);
  assert.throws(() => catalog.saveDraft("meu", 1, half), /Salvar como novo/); assert.throws(() => catalog.saveDraft(null, 0, { ...flow, description: "AKIA" + "IOSFODNN7EXAMPLE" }), /credencial/);
});

test("a new flow never takes the place of a draft of another, nor the address of the new one", () => {
  const db = openDatabase(":memory:"), catalog = new Catalog(db, () => 1); catalog.seed(); const flow = catalog.get("workflow", "implementacao").body;
  const kept = catalog.saveDraft(null, 0, { ...flow, name: "O que eu ainda desenho", edges: flow.edges.slice(1) }); assert.equal(kept.id, "rascunho-1");
  const saved = catalog.publish(null, 0, { ...flow, name: "Rascunho 1" }, null); assert.notEqual(saved.id, "rascunho-1");
  assert.deepEqual(catalog.drafts().map(d => [d.id, d.body.name]), [["rascunho-1", "O que eu ainda desenho"]]);
  assert.notEqual(catalog.save("workflow", null, 0, { ...flow, name: "Novo" }).id, "novo");
  // The draft that becomes a version with its own name still leaves.
  assert.equal(catalog.publish(null, 0, { ...flow, name: "Rascunho 1" }, "rascunho-1").id, "rascunho-1-3"); assert.deepEqual(catalog.drafts(), []);
});
