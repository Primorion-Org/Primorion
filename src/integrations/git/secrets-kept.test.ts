/** The file of credentials of the person survives whatever an agent does in the copy, and every way back to the project. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { applyToFolders, previewFolder, snapshotFolder } from "./folder.ts";
import { mergeResults, previewMerge } from "./landing.ts";
import { Workspaces } from "./workspace.ts";
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const put = (root: string, files: Record<string, string>) => { for (const [n, x] of Object.entries(files)) { mkdirSync(path.dirname(path.join(root, n)), { recursive: true }); writeFileSync(path.join(root, n), x); } };
const S = { ".env": "MARCA", "certs/servidor.pem": "MARCA", "a [b]/credentials.json": "MARCA" };
async function start(t: TestContext) {
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "harness-guarda-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, "p"); put(root, { ...S, "app.js": "1\n" }); git(root, "init", "-qb", "main"); git(root, "add", "-Af"); git(root, "commit", "-qm", "x");
  const c = new Workspaces(path.join(dir, "t")), made = await c.create(root, "c", "harness/r"), copy = { folder: made.path, root, branch: "harness/r" };
  const land = async (id: string) => { await mergeResults([{ root, candidate: id, message: "m" }]); };
  const safe = () => { for (const f of Object.keys(S)) assert.ok(existsSync(path.join(root, f)) && readFileSync(path.join(root, f), "utf8") === "MARCA", `projeto perdeu ${f}`); };
  return { dir, root, c, made, copy, land, safe };
}
const cases: Record<string, (f: string, root: string) => void> = {
  "taken out of Git": f => { git(f, "update-index", "--force-remove", ".env"); put(f, { "app.js": "2" }); },
  "taken out in a commit of the agent": f => { git(f, "update-index", "--force-remove", ".env"); git(f, "commit", "-qm", "ia"); put(f, { "app.js": "2" }); },
  "the marks removed and everything added": f => { git(f, "update-index", "--no-skip-worktree", ".env", "certs/servidor.pem"); git(f, "add", "-A"); put(f, { "app.js": "2" }); },
  "a file where the folder was": f => { put(f, { certs: "oi", "app.js": "2" }); },
  "a folder where the file was": f => { put(f, { ".env/leia.md": "oi", "app.js": "2" }); },
  "a link to the folder of the project": (f, root) => { symlinkSync(path.join(root, "certs"), path.join(f, "certs"), "junction"); put(f, { "app.js": "2" }); },
  "the marks lost": f => { git(f, "read-tree", "--empty"); git(f, "read-tree", "HEAD"); put(f, { "app.js": "2" }); },
  "a new .gitignore": f => { put(f, { ".gitignore": ".env\ncerts/\n", "app.js": "2" }); },
};
for (const [name, act] of Object.entries(cases)) test(name, async t => {
  const { c, made, copy, root, land, safe } = await start(t);
  act(made.path, root);
  const { id } = await c.commit(copy, "x");
  safe(); await land(id!); safe(); assert.match(readFileSync(path.join(root, "app.js"), "utf8"), /^2/);
});
for (const how of ["pristine", "restore", "rewind", "keep"] as const) test(`a link to the project and ${how}`, async t => {
  const { c, made, copy, root, safe } = await start(t);
  symlinkSync(path.join(root, "certs"), path.join(made.path, "certs"), "junction"); put(made.path, { "app.js": "2" });
  if (how === "rewind") await c.rewind(copy, made.base);
  else if (how === "keep") {
    const kept = await c.keep(copy, made.base, "R-1-x"); safe();
    await c.restore(copy); await c.take(copy, kept!.commit); safe();
    await mergeResults([{ root, candidate: (await c.commit(copy, "z")).id!, message: "m" }]);
  } else await c[how](copy);
  safe();
});
test("kept work comes back and lands", async t => {
  const { c, copy, made, land, safe } = await start(t);
  put(made.path, { "app.js": "2", "novo.txt": "n", ".env": "ia", "[x].js": "s" });
  const k = await c.keep(copy, made.base, "R-1-x"); await c.restore(copy); await c.take(copy, k!.commit); const { id } = await c.commit(copy, "z"); await land(id!); safe();
});
test("the project changed, removed and created files of credentials meanwhile", async t => {
  const { c, copy, made, root, land } = await start(t);
  put(made.path, { "app.js": "2\n" }); await c.commit(copy, "x");
  put(root, { ".env": "NOVA", "certs/outro.key": "K", "app.js": "3\n" }); git(root, "rm", "-q", "a [b]/credentials.json"); git(root, "add", "-Af"); git(root, "commit", "-qm", "y");
  assert.deepEqual(await c.bring(copy, git(root, "rev-parse", "HEAD")), ["app.js"]);
  put(made.path, { "app.js": "4\n" }); const { id } = await c.commit(copy, "r"); await land(id!);
  assert.equal(readFileSync(path.join(root, ".env"), "utf8"), "NOVA"); assert.equal(readFileSync(path.join(root, "certs/outro.key"), "utf8"), "K"); assert.equal(readFileSync(path.join(root, "certs/servidor.pem"), "utf8"), "MARCA");
  for (const f of [".env", "certs/outro.key"]) assert.ok(!existsSync(path.join(made.path, f)));
  await c.rewind(copy, made.base); assert.ok(!existsSync(path.join(made.path, ".env")));
});
test("a program that joins files, or a filter, written in the settings of the project does not run", async t => {
  const { c, copy, made, root, dir } = await start(t), ran = path.join(dir, "rodou");
  put(root, { ".gitattributes": "app.js merge=x\nn.txt filter=y\n" }); git(root, "add", "-A"); git(root, "commit", "-qm", "a");
  await c.bring(copy, git(root, "rev-parse", "HEAD"));
  git(root, "config", "merge.x.driver", `touch "${ran}-merge"; exit 1`); git(root, "config", "filter.y.smudge", `sh -c 'touch "${ran}-smudge"; cat'`);
  put(made.path, { "app.js": "2\n", "n.txt": "n\n" }); const k = await c.keep(copy, git(made.path, "rev-parse", "HEAD"), "R-1-k"); await c.restore(copy); await c.take(copy, k!.commit); const { id } = await c.commit(copy, "x");
  const smudge = existsSync(`${ran}-smudge`);
  put(root, { "app.js": "3\n" }); git(root, "commit", "-qam", "b");
  const p = await previewMerge({ root, candidate: id!, message: "" }); const merge = existsSync(`${ran}-merge`);
  assert.deepEqual({ smudge, merge, c: p.conflicts }, { smudge: false, merge: false, c: ["app.js"] });
});

test("a result of an older version that takes one away is refused, with Git and without, and the current folder repairs it", async t => {
  const { c, copy, made, root, dir, safe } = await start(t);
  put(made.path, { "app.js": "2\n" }); git(made.path, "update-index", "--force-remove", ".env"); git(made.path, "commit", "-qam", "antiga");
  const old = git(made.path, "rev-parse", "HEAD");
  assert.deepEqual((await previewMerge({ root, candidate: old, message: "" })).conflicts, [".env"]);
  await assert.rejects(mergeResults([{ root, candidate: old, message: "m" }]), /\.env/); safe();
  assert.deepEqual(await c.bring(copy, git(root, "rev-parse", "HEAD")), []);
  await mergeResults([{ root, candidate: await c.head(copy), message: "m" }]); safe();
  // A plain folder: the older record had the file.
  const folder = path.join(dir, "pasta"), repository = path.join(dir, "registro"); put(folder, { "a.txt": "1", "secrets.json": "MARCA" }); await snapshotFolder(folder, repository);
  put(repository, { "a.txt": "1", "secrets.json": "MARCA" }); git(repository, "add", "-Af"); git(repository, "commit", "-qm", "antigo"); const base = git(repository, "rev-parse", "HEAD");
  put(repository, { "a.txt": "2" }); git(repository, "rm", "-qf", "secrets.json"); git(repository, "add", "-A"); git(repository, "commit", "-qm", "ia");
  const result = { root: folder, repository, base, candidate: git(repository, "rev-parse", "HEAD") };
  assert.deepEqual((await previewFolder(result)).conflicts, ["secrets.json"]);
  await applyToFolders([result], true); assert.equal(readFileSync(path.join(folder, "secrets.json"), "utf8"), "MARCA"); assert.equal(readFileSync(path.join(folder, "a.txt"), "utf8"), "2");
});
test("a file of the project that became a folder is not a conflict", async t => {
  const { c, copy, made, root } = await start(t);
  rmSync(path.join(made.path, "app.js")); put(made.path, { "app.js/index.js": "2" }); const { id } = await c.commit(copy, "x");
  assert.deepEqual((await previewMerge({ root, candidate: id!, message: "" })).conflicts, []);
  await mergeResults([{ root, candidate: id!, message: "m" }]); assert.equal(readFileSync(path.join(root, "app.js/index.js"), "utf8"), "2");
});
test("what Git was told to ignore is still of the person: a file under a new folder, and one marked to be overlooked", async t => {
  const { c, copy, made, root } = await start(t);
  put(made.path, { "app.js": "2\n", "dados/novo.txt": "n" }); const { id } = await c.commit(copy, "x");
  put(root, { ".git/info/exclude": "dados\n", dados: "da pessoa" });
  const conflicts = async () => (await previewMerge({ root, candidate: id!, message: "" })).conflicts;
  assert.deepEqual(await conflicts(), ["dados/novo.txt"]); await assert.rejects(mergeResults([{ root, candidate: id!, message: "m" }]));
  assert.equal(readFileSync(path.join(root, "dados"), "utf8"), "da pessoa"); rmSync(path.join(root, "dados"));
  git(root, "update-index", "--assume-unchanged", "app.js"); put(root, { "app.js": "da pessoa\n" });
  assert.deepEqual(await conflicts(), ["app.js"]); await assert.rejects(mergeResults([{ root, candidate: id!, message: "m" }]));
  assert.equal(readFileSync(path.join(root, "app.js"), "utf8"), "da pessoa\n");
});
