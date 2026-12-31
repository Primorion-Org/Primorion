import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../persistence/database.ts";
import { createBackup, restoreBackup } from "./backup.ts";
import { exportItem, readItem, type ItemKind } from "./items.ts";
import { Catalog } from "./registry.ts";
import { SITE } from "./signature.ts";

test("every file of ours ends by saying what it is and where to get the Primorion, and it opens as before", () => {
  const db = openDatabase(":memory:"), catalog = new Catalog(db, () => 1); catalog.seed(); catalog.install("tema-floresta");
  for (const [kind, id] of [["theme", "floresta"], ["agent", "revisao"], ["skill", catalog.list("skill")[0]!.id], ["workflow", "implementacao"]] as [ItemKind, string][]) {
    const { content } = exportItem(catalog, kind, id, "1.0.0"), file = JSON.parse(content); assert.equal(Object.keys(file).at(-1), "primorion", kind); assert.equal(file.primorion.site, SITE); assert.match(content.split("\n").slice(-6).join("\n"), /feito com o Primorion/); assert.equal(readItem(catalog, content).kind, kind);
    // The files of before, without it, open too.
    delete file.primorion; assert.equal(readItem(catalog, JSON.stringify(file)).kind, kind);
  }
  const backup = createBackup(catalog, "1.0.0", 1); assert.equal(Object.keys(backup).at(-1), "primorion"); restoreBackup(db, catalog, JSON.parse(JSON.stringify(backup)));
});
