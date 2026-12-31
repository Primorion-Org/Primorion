import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { snapshotFolder } from "./folder.ts";
import { gitBytes, initializeRepository, inspectRepository, locateGit, Workspaces } from "./workspace.ts";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const place = (t: TestContext) => { const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "harness-senhas-"))); t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 })); return dir; };
const put = (root: string, files: Record<string, string>) => { for (const [name, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), text); } };
const SECRET = { ".env.production": "A=MARCA", ".npmrc": "MARCA", "certs/servidor.pem": "MARCA", "secrets.json": "MARCA", "a b/credentials.json": "MARCA" };
const everything = (root: string) => git(root, "cat-file", "--batch-check", "--batch-all-objects").split("\n").filter(l => / blob /.test(l)).map(l => git(root, "cat-file", "blob", l.split(" ")[0]!));

test("a project with Git: files of credentials never reach the copy, the person is told, and the result keeps them", async t => {
  const dir = place(t), root = path.join(dir, "projeto");
  put(root, { ...SECRET, "app.js": "1\n", ".env.example": "A=\n" }); git(root, "init", "-qb", "main"); git(root, "add", "-Af"); git(root, "commit", "-qm", "x");
  assert.deepEqual([...(await inspectRepository(root)).secrets!].sort(), Object.keys(SECRET).sort());
  const copies = new Workspaces(path.join(dir, "trabalho")), made = await copies.create(root, "c", "harness/r"), copy = { folder: made.path, root, branch: "harness/r" };
  const absent = (when: string) => { for (const f of Object.keys(SECRET)) assert.ok(!existsSync(path.join(made.path, f)), `${f}, ${when}`); };
  assert.deepEqual([...made.secrets].sort(), Object.keys(SECRET).sort());
  absent("new"); assert.ok(existsSync(path.join(made.path, "app.js")) && existsSync(path.join(made.path, ".env.example")));
  assert.equal(await copies.dirty(copy), false, "what is missing on purpose is not a change");
  put(made.path, { "app.js": "2\n", ".npmrc": "da IA" });
  const { id: commit, dropped } = await copies.commit(copy, "trabalho");
  assert.deepEqual(dropped, [".npmrc"]); absent("after a commit");
  assert.deepEqual((await copies.diff(copy, made.base)).files, ["M\tapp.js"]);
  assert.equal(git(root, "show", `${commit}:.npmrc`), "MARCA", "the project does not lose it when the result comes in");
  for (const again of ["pristine", "restore"] as const) { await copies[again](copy); absent(again); }
  await copies.rewind(copy, made.base); absent("rewind"); assert.equal(readFileSync(path.join(made.path, "app.js"), "utf8"), "1\n");
  const seen = await copies.create(root, "so-leitura", null); for (const f of Object.keys(SECRET)) assert.ok(!existsSync(path.join(seen.path, f)), f);
});

test("kept work and the current folder of the project also come without them, and nothing is lost in the project", async t => {
  const dir = place(t), root = path.join(dir, "projeto");
  put(root, { ...SECRET, "app.js": "1\n" }); git(root, "init", "-qb", "main"); git(root, "add", "-Af"); git(root, "commit", "-qm", "x");
  const copies = new Workspaces(path.join(dir, "trabalho")), made = await copies.create(root, "c", "harness/r"), copy = { folder: made.path, root, branch: "harness/r" };
  const absent = (when: string) => { for (const f of [...Object.keys(SECRET), ".env"]) assert.ok(!existsSync(path.join(made.path, f)), `${f}, ${when}`); };
  put(made.path, { "app.js": "2\n" });
  const kept = (await copies.keep(copy, made.base, "R-001-x"))!; assert.equal(kept.files, 1);
  assert.equal(git(root, "show", `${kept.commit}:.npmrc`), "MARCA");
  await copies.pristine(copy); absent("undone"); await copies.take(copy, kept.commit); absent("taken back"); assert.equal(readFileSync(path.join(made.path, "app.js"), "utf8"), "2\n");
  const { id } = await copies.commit(copy, "trabalho"); assert.equal(git(root, "show", `${id}:.npmrc`), "MARCA");
  put(root, { ".env": "MARCA", ".npmrc": "OUTRA", "novo.js": "n\n" }); git(root, "add", "-Af"); git(root, "commit", "-qm", "y");
  assert.deepEqual(await copies.bring(copy, git(root, "rev-parse", "HEAD")), []); absent("after what the project has now");
  assert.ok(existsSync(path.join(made.path, "novo.js"))); assert.equal(await copies.dirty(copy), false);
  assert.equal(git(made.path, "show", "HEAD:.npmrc"), "OUTRA"); assert.equal(git(made.path, "show", "HEAD:.env"), "MARCA");
});

test("a plain folder: they are neither recorded nor left loose, and the person is told", async t => {
  const dir = place(t), root = path.join(dir, "pasta"), store = path.join(dir, "guardado");
  put(root, { ...SECRET, ".env": "MARCA", "app.js": "1\n", ".gitignore": "!.env\n!.npmrc\n" });
  assert.deepEqual([...await snapshotFolder(root, store)].sort(), [".env", ...Object.keys(SECRET)].sort());
  assert.deepEqual(git(store, "ls-tree", "-r", "--name-only", "HEAD").split("\n"), [".gitignore", "app.js"]);
  assert.ok(!everything(store).some(b => b.includes("MARCA")));
  assert.equal((await snapshotFolder(root, store)).length, 6, "told again when nothing changed");
});

test("the first commit leaves them out, writes the .gitignore and says which", async t => {
  const root = path.join(place(t), "novo");
  put(root, { ...SECRET, ".env": "MARCA", "id_rsa": "MARCA", "app.js": "1", ".gitignore": "dist/", "api/.gitignore": "!.env\n", "api/.env": "MARCA", "estranho [1]#!.key": "MARCA" }); git(root, "init", "-qb", "main");
  const left = await initializeRepository(root);
  assert.deepEqual([...left].sort(), [...Object.keys(SECRET), ".env", "id_rsa", "api/.env", "estranho [1]#!.key"].sort());
  assert.deepEqual(git(root, "ls-files").split("\n"), [".gitignore", "api/.gitignore", "app.js"]);
  assert.match(readFileSync(path.join(root, ".gitignore"), "utf8"), /^dist\/\n\n# Podem guardar senhas/);
  assert.equal(readFileSync(path.join(root, ".env"), "utf8"), "MARCA", "the files of the person stay where they are");
  assert.ok(!git(root, "log", "-p", "--all").includes("MARCA"));
  assert.equal((await inspectRepository(root)).status, "ready");
});

test("a Git that is inside the project is never the one that runs", { skip: process.platform === "win32" }, async t => {
  const dir = place(t), root = path.join(dir, "projeto"), ran = path.join(dir, "rodou"), old = process.env.PATH;
  t.after(() => { process.env.PATH = old; });
  put(root, { git: `#!/bin/sh\ntouch "${ran}"\n`, "git.exe": "x" }); chmodSync(path.join(root, "git"), 0o755); git(root, "init", "-q");
  process.env.PATH = `${root}:${old}`;
  await gitBytes(root, ["status"]);
  assert.ok(!existsSync(ran)); assert.ok(path.isAbsolute(locateGit(root)!) && !locateGit(root)!.startsWith(root));
  assert.equal(process.env.NoDefaultCurrentDirectoryInExePath, "1", "Windows does not look in the folder of the project first");
});

test("a filter written in the settings of the project does not run; Git LFS stays", { skip: process.platform === "win32" }, async t => {
  const dir = place(t), root = path.join(dir, "projeto"), ran = path.join(dir, "rodou");
  put(root, { "a.txt": "oi\n", "b.bin": "x\n", ".gitattributes": "*.txt filter=um=dois\n*.bin filter=lfs\n" }); git(root, "init", "-qb", "main"); git(root, "add", "-A"); git(root, "commit", "-qm", "x");
  const bad = `sh -c 'touch "${ran}"; cat'`;
  for (const kind of ["clean", "smudge"]) git(root, "config", `filter.um=dois.${kind}`, bad);
  git(root, "config", "filter.um=dois.required", "true");
  await new Promise(r => setTimeout(r, 1100)); writeFileSync(path.join(root, "a.txt"), "eu\n");
  assert.equal((await inspectRepository(root)).dirty, true);
  const copies = new Workspaces(path.join(dir, "trabalho")), made = await copies.create(root, "c", "harness/r"), copy = { folder: made.path, root, branch: "harness/r" };
  writeFileSync(path.join(made.path, "a.txt"), "ia\n"); assert.ok(await copies.commit(copy, "x")); await copies.pristine(copy);
  // Out of sight, through another file.
  git(root, "config", "--remove-section", "filter.um=dois"); writeFileSync(path.join(root, ".git", "mais"), `[filter "um=dois"]\n\tclean = ${JSON.stringify(bad)}\n`); git(root, "config", "include.path", "mais");
  writeFileSync(path.join(root, "a.txt"), "nu\n"); await inspectRepository(root);
  assert.ok(!existsSync(ran), "no program of the project ran");
  const shown = (await gitBytes(root, ["config", "--get-regexp", "^filter"])).toString(); assert.match(shown, /um=dois/, "the settings of the person are not changed");
});
