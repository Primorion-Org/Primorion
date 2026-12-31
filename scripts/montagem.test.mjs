import assert from "node:assert/strict";
import test from "node:test";
import { fileName, forInstaller, refused, sha256 } from "./montagem.mjs";

const at = "2026-12-27T22:40:00.000Z", exe = Buffer.from("x"), good = { version: "1.0.0", teste: 0, commit: "a".repeat(40), clean: true, at, sha256: sha256(exe), source: "codigo" };
test("a build for tests never has the name of the published one", () => {
  assert.equal(fileName(good), "Primorion_1.0.0_x64-setup.exe");
  assert.equal(fileName({ ...good, teste: 2 }), "Primorion-TESTE-1.0.0-teste2-aaaaaaa.exe");
  assert.match(fileName({ ...good, teste: 2, clean: false }), /-mudado\.exe$/);
  assert.match(forInstaller({ ...good, teste: 2 }), /!define TESTE "2"/); assert.doesNotMatch(forInstaller(good), /TESTE/);
});
test("only the installer of this same code is published", () => {
  const same = "codigo";
  assert.equal(refused(good, "1.0.0", exe, same), null);
  for (const [note, says] of [[null, /Falta a nota/], [{ ...good, teste: 1 }, /de teste/], [{ ...good, version: "0.9.0" }, /da 0\.9\.0/], [{ ...good, sha256: "0" }, /mudou depois de guardado/], [{ ...good, clean: false }, /não estavam em um commit/]]) assert.match(refused(note, "1.0.0", exe, same), says);
  assert.match(refused(good, "1.0.0", exe, "outro"), /mudou depois que este instalador/);
});
