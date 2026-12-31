import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../persistence/database.ts";
import { Incidents } from "./incidents.ts";

test("usar uma regra é um passo só, sem dizer que um teste passou, e mudar o texto muda a mesma regra", () => {
  const db = openDatabase(":memory:");
  try {
    const all = new Incidents(db, () => 1_000), { id } = all.report({ title: "Botão sem ação", detail: "x", projectId: "", severity: "medium" });
    assert.throws(() => all.act(id, { action: "use", rule: "", scope: "todos" })); assert.throws(() => all.act(id, { action: "use", rule: "x", scope: "projeto" }), /não é de um projeto/); assert.equal(all.rules.list().length, 0);
    const now = all.act(id, { action: "use", rule: "Todo botão novo precisa de um teste que clica nele.", scope: "todos" });
    assert.equal(now.proposal?.state, "approved"); assert.equal(now.regression?.result, "not-run"); assert.equal(now.state, "triage");
    all.act(id, { action: "use", rule: "Outra frase.", scope: "todos" });
    assert.deepEqual(all.rules.list().map(r => [r.text, r.on, r.scope]), [["Outra frase.", true, "todos"]]);
  } finally { db.close(); }
});
