import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createFolder, lookInside, places } from "./folders.ts";

test("choosing a folder: usual places, what is inside, and a new one only with a safe name", async t => {
  const home = lookInside(mkdtempSync(path.join(tmpdir(), "pastas-"))).path; t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const f of ["OneDrive/Documents", "Documents", "Downloads"]) mkdirSync(path.join(home, f), { recursive: true });
  const found = await places(home);
  assert.equal(found.find(p => p.kind === "documents")!.path, path.join(home, "OneDrive", "Documents"));
  assert.equal(found.find(p => p.kind === "desktop"), undefined);
  assert.ok(found.some(p => p.kind === "disk"));
  const made = createFolder(home, " Minha loja ");
  assert.equal(made, path.join(home, "Minha loja"));
  assert.deepEqual(lookInside(home).folders.map(f => f.name), ["Documents", "Downloads", "Minha loja", "OneDrive"]);
  assert.throws(() => createFolder(home, "Minha loja"), /Já existe/);
  for (const bad of ["..", "a/b", "a\\b", "C:", "nul", "COM1 .x", "lpt²", "fim.", ".oculta", " "]) assert.throws(() => createFolder(home, bad), /outro nome/, bad);
  assert.equal(lookInside(path.parse(home).root).whole, true);
  assert.equal(lookInside(home).whole, false);
  assert.throws(() => lookInside(path.join(home, "nada")), /não encontrada/);
});
