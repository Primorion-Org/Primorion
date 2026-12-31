/** The documents of a project, by the API itself: what a page could send, also one that lies. */
import assert from "node:assert/strict";
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { RealExecutor } from "../core/runs/real-executor.ts";
import { decode, keepEndings, MAX_DOCUMENT } from "../integrations/documents.ts";
import { startServer } from "./server.ts";

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "harness-documentos-"))), root = path.join(dir, "projeto"), extra = path.join(dir, "site"), outside = path.join(dir, "fora");
let server: Awaited<ReturnType<typeof startServer>>, project = "";
const at = (...p: string[]) => path.join(root, ...p), put = (file: string, content: string | Uint8Array) => { mkdirSync(path.dirname(at(file)), { recursive: true }); writeFileSync(at(file), content); };
const send = async (route: string, body?: unknown, status = 200) => {
  const response = await fetch(`${server.url}/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), value = await response.json() as any;
  assert.equal(response.status, status, `${route}: ${JSON.stringify(value).slice(0, 300)}`);
  return value;
};
const docs = (action: string, body: object, status = 200) => send(`projects/${project}/documents/${action}`, body, status), list = () => send(`projects/${project}/documents`);
/** Nothing half written stays in the project. */
const leftovers = () => readdirSync(root, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".tmp"));

before(async () => {
  for (const folder of [root, extra, outside]) mkdirSync(folder);
  put("README.md", "# Olá\n"); writeFileSync(path.join(extra, "LEIA.md"), "site"); writeFileSync(path.join(outside, "fora.md"), "de outro");
  server = await startServer({ port: 0, databasePath: path.join(dir, "dados", "t.sqlite"), real: new RealExecutor({ evidencePath: path.join(dir, "nenhuma.json"), workspacesPath: path.join(dir, "trabalho") }) });
  // No permission for agents: the person writes in what belongs to them.
  project = (await send("projects", { name: "P", description: "", rootPath: root, workflowId: "implementacao", team: [], allowAgents: false, checks: [], mainKind: "completo", parts: [{ id: "site", name: "Site", kind: "front", path: extra, checks: [] }] })).id;
});
after(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); });

test("the list has the texts of the project and of its extra folder, and nothing of tools, credentials or links", async () => {
  put("docs/guia/Início rápido.md", "a"); put("LICENSE", "MIT"); put("notas.txt", "a"); put(".github/CONTRIBUTING.md", "a");
  for (const no of ["node_modules/x/README.md", ".git/description.md", ".claude/x.md", "dist/a.md", "app.ts", "foto.png", "secrets.txt", "credentials.txt", ".env"]) put(no, "x");
  symlinkSync(path.join(outside, "fora.md"), at("atalho.md")); symlinkSync(outside, at("pasta"));
  const found = await list();
  assert.deepEqual(found.documents.map((d: any) => `${d.part}:${d.path}`).sort(), ["principal:.github/CONTRIBUTING.md", "principal:LICENSE", "principal:README.md", "principal:docs/guia/Início rápido.md", "principal:notas.txt", found.documents.find((d: any) => d.path === "LEIA.md").part + ":LEIA.md"].sort());
  assert.equal(found.cut, false);
});

test("no path leaves the folder, follows a link, reaches a file of credentials or something that is not a text", async () => {
  put(".env.md/x.md", "x"); put("senha.key", "x");
  for (const bad of ["../fora/fora.md", "docs/../../fora/fora.md", "/etc/hostname", path.join(outside, "fora.md"), "C:\\x.md", "..\\fora\\fora.md", "atalho.md", "pasta/fora.md", "secrets.txt", "credentials.txt", ".env", "senha.key", "app.ts", "foto.png", ".git/description.md", "node_modules/x/README.md", ".claude/x.md", "README.md:x.md", "README.md.", "README.md ", "./README.md", "docs//x.md", "con.md", "COM1 .md", "COM¹.md", "conin$.md", "", "a\0.md", "docs", 7, null]) {
    for (const action of ["open", "save", "undo", "rename", "erase"]) {
      const response = await fetch(`${server.url}/api/projects/${project}/documents/${action}`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ path: bad, version: "x", text: "INVADIU", name: "y.md" }) }), said = await response.json() as any;
      assert.ok([400, 404].includes(response.status), `${action} ${String(bad)}: ${response.status}`); assert.ok(said.error && !("text" in said));
    }
    if (bad !== "docs//x.md") await docs("create", { path: bad, text: "INVADIU" }, ["atalho.md", "pasta/fora.md"].includes(bad as string) ? 409 : 400);
  }
  for (const to of ["../x.md", "secrets.txt", ".env", "x.exe", "a/b.md"]) { const { version } = await docs("open", { path: "README.md" }); await docs("rename", { path: "README.md", version, name: to }, 400); }
  // Something new, by a folder that is a link: nothing is made at the other side.
  await docs("create", { path: "pasta/novo.md", text: "INVADIU" }, 409); await docs("create", { path: "pasta/nova/novo.md", text: "INVADIU" }, 409);
  assert.equal(readFileSync(path.join(outside, "fora.md"), "utf8"), "de outro"); assert.deepEqual(readdirSync(outside), ["fora.md"]); assert.equal(readFileSync(at("app.ts"), "utf8"), "x");
  await docs("open", { path: "README.md", part: "nao-existe" }, 404); await docs("delete", {}, 404);
  assert.equal((await fetch(`${server.url}/api/projects/${project}/documents`)).status, 401);
});

test("saving writes the file whole, keeps the way it was written and never goes over a newer one", async () => {
  put("a.md", "\uFEFF# Título\r\nção\r\n"); chmodSync(at("a.md"), 0o640);
  const first = await docs("open", { path: "a.md" }); assert.deepEqual([first.text, first.bom, first.eol, first.readOnly, first.back], ["# Título\nção\n", true, "crlf", false, null]);
  assert.deepEqual(await docs("open", { path: "a.md", known: first.version }), { same: true });
  const saved = await docs("save", { path: "a.md", version: first.version, text: "# Título\nção é ótimo 😀\n\nfim" });
  assert.equal(readFileSync(at("a.md"), "utf8"), "\uFEFF# Título\r\nção é ótimo 😀\r\n\r\nfim"); assert.equal(statSync(at("a.md")).mode & 0o777, 0o640); assert.ok(saved.back);
  // The version that the page had is old now, and so is the one of before a change made outside.
  const refused = await docs("save", { path: "a.md", version: first.version, text: "x" }, 409); assert.equal(refused.changed, true); assert.equal(refused.now.version, saved.version); assert.match(refused.now.text, /ótimo/);
  writeFileSync(at("a.md"), "do VS Code"); await docs("save", { path: "a.md", version: saved.version, text: "x" }, 409); await docs("undo", { path: "a.md", version: saved.version }, 409); await docs("erase", { path: "a.md", version: saved.version }, 409); await docs("rename", { path: "a.md", version: saved.version, name: "b.md" }, 409);
  await docs("save", { path: "a.md", text: "x" }, 400); await docs("save", { path: "a.md", version: 1, text: "x" }, 400);
  assert.equal(readFileSync(at("a.md"), "utf8"), "do VS Code"); assert.equal((await docs("open", { path: "a.md" })).back, null);
  // Over it only with its own version, and then what was there can come back.
  const now = await docs("open", { path: "a.md" }), over = await docs("save", { path: "a.md", version: now.version, text: "o meu" }); await docs("undo", { path: "a.md", version: over.version }); assert.equal(readFileSync(at("a.md"), "utf8"), "do VS Code");
  assert.deepEqual(leftovers(), []);
});

test("what was saved is taken back, step by step and to the byte, and done again", async () => {
  put("h.md", Buffer.from("um\r\ndois\ntres", "utf8")); let now = await docs("open", { path: "h.md" }); assert.equal(now.eol, "mixed");
  for (const text of ["um\ndois\ntres\nquatro", "cinco"]) now = await docs("save", { path: "h.md", version: now.version, text });
  now = await docs("undo", { path: "h.md", version: now.version }); assert.equal(readFileSync(at("h.md"), "utf8"), "um\r\ndois\ntres\nquatro"); assert.ok(now.forward && now.back);
  now = await docs("undo", { path: "h.md", version: now.version }); assert.equal(readFileSync(at("h.md"), "utf8"), "um\r\ndois\ntres"); assert.equal(now.back, null); await docs("undo", { path: "h.md", version: now.version }, 409);
  now = await docs("undo", { path: "h.md", version: now.version, again: true }); now = await docs("undo", { path: "h.md", version: now.version, again: true }); assert.equal(now.text, "cinco"); assert.equal(now.forward, null);
  now = await docs("undo", { path: "h.md", version: now.version }); now = await docs("save", { path: "h.md", version: now.version, text: "outro caminho" }); assert.equal(now.forward, null); assert.ok(now.back);
  // It follows the document to its new name.
  now = await docs("rename", { path: "h.md", version: now.version, name: "história" }); assert.equal(now.path, "história.md"); now = await docs("undo", { path: "história.md", version: now.version }); assert.equal(now.text, "um\ndois\ntres\nquatro");
  // Many saves keep only the last ones, and leave nothing loose behind.
  for (let i = 0; i < 40; i++) now = await docs("save", { path: "história.md", version: now.version, text: `n${i}` });
  let steps = 0; while (now.back) { now = await docs("undo", { path: "história.md", version: now.version }); steps++; } assert.equal(steps, 30);
  const aside = path.join(dir, "dados", "documentos", project), kept = JSON.parse(readFileSync(path.join(aside, "lista.json"), "utf8")); for (const f of readdirSync(aside).filter(f => f !== "lista.json")) assert.ok(kept.some((k: any) => f.startsWith(k.id)), f);
});

test("a document is created only where nothing is, and comes back after it is erased", async () => {
  const made = await docs("create", { path: "docs/novas/decisões.md", text: "# D\r\n" }); assert.equal(readFileSync(at("docs/novas/decisões.md"), "utf8"), "# D\n"); assert.equal(made.path, "docs/novas/decisões.md");
  assert.equal((await docs("create", { path: "docs/novas/decisões.md", text: "x" }, 409)).taken, true); await docs("create", { path: "README.md/x.md", text: "x" }, 409);
  put("ocupado.md", "o"); await docs("rename", { path: "docs/novas/decisões.md", version: made.version, name: "decisões.md" });
  const o = await docs("open", { path: "ocupado.md" }); await docs("rename", { path: "ocupado.md", version: o.version, name: "README.md" }, 409);
  const gone = await docs("erase", { path: "docs/novas/decisões.md", version: made.version }); assert.ok(!existsSync(at("docs/novas/decisões.md"))); assert.equal((await list()).erased[0].id, gone.id);
  put("docs/novas/decisões.md", "outro"); const back = await docs("restore", { id: gone.id }); assert.equal(back.path, "docs/novas/decisões (recuperado).md"); assert.equal(back.text, "# D\n"); assert.equal(readFileSync(at("docs/novas/decisões.md"), "utf8"), "outro");
  await docs("restore", { id: gone.id }, 404); await docs("restore", { id: "../../x" }, 404);
  const licence = await docs("open", { path: "LICENSE" }), away = await docs("erase", { path: "LICENSE", version: licence.version }); put("LICENSE", "nova"); assert.equal((await docs("restore", { id: away.id })).path, "LICENSE (recuperado).txt");
});

test("old letters, files that are not texts, big ones and read-only ones", async () => {
  put("velho.txt", Buffer.from("A\xe7\xe3o \x80\r\n", "latin1")); const old = await docs("open", { path: "velho.txt" }); assert.deepEqual([old.text, old.encoding], ["Ação €\n", "windows-1252"]);
  const same = await docs("save", { path: "velho.txt", version: old.version, text: "Ação €\nmaçã\n" }); assert.equal(readFileSync(at("velho.txt")).toString("latin1"), "A\xe7\xe3o \x80\r\nma\xe7\xe3\r\n");
  assert.equal((await docs("save", { path: "velho.txt", version: same.version, text: "😀" }, 409)).convert, true); assert.equal((await docs("save", { path: "velho.txt", version: same.version, text: "😀", convert: true })).encoding, "utf-8"); assert.equal(readFileSync(at("velho.txt"), "utf8"), "😀");
  put("bloco.txt", Buffer.from("\uFEFFnotas é\r\n", "utf16le")); const wide = await docs("open", { path: "bloco.txt" }); assert.equal(wide.text, "notas é\n"); await docs("save", { path: "bloco.txt", version: wide.version, text: "ç\n" }); assert.equal(readFileSync(at("bloco.txt")).toString("utf16le"), "\uFEFFç\r\n");
  put("imagem.md", Buffer.from([137, 80, 78, 71, 0, 1, 2, 255])); const binary = await docs("open", { path: "imagem.md" }); assert.deepEqual([binary.status, binary.text], ["binary", ""]); await docs("save", { path: "imagem.md", version: binary.version, text: "x" }, 409);
  put("grande.md", "a".repeat(MAX_DOCUMENT + 1)); const big = await docs("open", { path: "grande.md" }); assert.deepEqual([big.status, big.text], ["big", ""]); await docs("save", { path: "grande.md", version: big.version, text: "x" }, 409); assert.equal(statSync(at("grande.md")).size, MAX_DOCUMENT + 1);
  const readme = await docs("open", { path: "README.md" }); await docs("save", { path: "README.md", version: readme.version, text: "é".repeat(MAX_DOCUMENT / 2 + 1) }, 400); await docs("save", { path: "README.md", version: readme.version, text: "a\0b" }, 400); await docs("save", { path: "README.md", version: readme.version, text: "a\ud800" }, 400); await docs("save", { path: "README.md", version: readme.version }, 400); assert.equal(readFileSync(at("README.md"), "utf8"), "# Olá\n");
  put("fechado.md", "x"); chmodSync(at("fechado.md"), 0o444); const locked = await docs("open", { path: "fechado.md" }); assert.equal(locked.readOnly, true); for (const action of ["save", "erase"]) assert.match((await docs(action, { path: "fechado.md", version: locked.version, text: "y" }, 409)).error, /somente leitura/); assert.equal(readFileSync(at("fechado.md"), "utf8"), "x");
  // The other name of the same file, outside, is not written.
  linkSync(path.join(outside, "fora.md"), at("gemeo.md")); const twin = await docs("open", { path: "gemeo.md" }); await docs("save", { path: "gemeo.md", version: twin.version, text: "mudou" }); assert.equal(readFileSync(path.join(outside, "fora.md"), "utf8"), "de outro");
  assert.deepEqual(leftovers(), []);
});

test("a password that enters the text is told before it is written, and one that was already there is not", async () => {
  const key = `ghp_${"a1".repeat(18)}`; put("chave.md", "x"); const one = await docs("open", { path: "chave.md" });
  assert.equal((await docs("save", { path: "chave.md", version: one.version, text: `token ${key}` }, 409)).secret, true); assert.equal(readFileSync(at("chave.md"), "utf8"), "x");
  const two = await docs("save", { path: "chave.md", version: one.version, text: `token ${key}`, sure: true }); assert.match(two.text, /ghp_/); await docs("save", { path: "chave.md", version: two.version, text: `token ${key}\nmais` });
});

test("the endings of the lines that did not change stay as they were", () => {
  assert.equal(keepEndings("a\r\nb\nc\r\n", "a\nb\nc\n"), "a\r\nb\nc\r\n"); assert.equal(keepEndings("a\r\nb\nc\r\n", "a\nnovo\nb\nc\n"), "a\r\nnovo\r\nb\nc\r\n"); assert.equal(keepEndings("a\r\nb\nc", "a\nb\nc\nd"), "a\r\nb\nc\nd"); assert.equal(keepEndings("a\r\nb\nc", "c"), "c"); assert.equal(keepEndings("", "a\nb"), "a\nb"); assert.equal(keepEndings("a\r\nb\n", ""), "");
  assert.equal(decode(Buffer.from([0x80, 0x01]))?.text, undefined); assert.equal(decode(Buffer.alloc(0))?.text, "");
});

test("a list that cannot be read is put aside, and a project folder that became a link is not used", async () => {
  const file = path.join(dir, "dados", "documentos", project, "lista.json"); writeFileSync(file, "{quebrou"); assert.equal((await list()).status, "loaded"); assert.ok(readdirSync(path.dirname(file)).some(f => f.includes("com-defeito")));
  const moved = path.join(dir, "mudou"); mkdirSync(moved); rmSync(extra, { recursive: true }); symlinkSync(outside, extra); const found = await list(); assert.deepEqual(found.away, ["Site"]); assert.ok(!found.documents.some((d: any) => d.path === "fora.md"));
});
