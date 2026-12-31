import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { mcpFault, MCPS, type McpOffer } from "../../catalog/mcps.ts";
import { startServer } from "../../api/server.ts";
import { tryMcp, without } from "./connect.ts";
import { McpConnections } from "./connections.ts";
import { dpapiScript, McpVault, systemSeal, type Seal } from "./secrets.ts";

const KEY = "chave-muito-secreta-123456", LINK = "mongodb+srv:" + "//ana:S3nh%40forte@c.mongodb.net/loja";
/** Says that it is sealed and hides the value, as Windows does. */
const seal: Seal = { seal: async t => Buffer.from(t).toString("hex").split("").reverse().join(""), open: async s => Buffer.from(s.split("").reverse().join(""), "hex").toString() };
const folder = (t: TestContext) => { const at = mkdtempSync(path.join(tmpdir(), "mcp-teste-")); t.after(() => rmSync(at, { recursive: true, force: true })); return at; };
const base = MCPS.find(m => m.id === "mongodb")!;
/** A program in the place of npx: node opens the file as if it were `npx-cli.js`. */
const program = (at: string, body: string) => {
  const cli = path.join(at, "servidor.cjs");
  writeFileSync(cli, `const out = m => process.stdout.write(JSON.stringify(m) + "\\n"); let left = "";
const answer = m => ({ initialize: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "Falso", version: "1.0" } }, "tools/list": { tools: [{ name: "ler", description: "Lê " + process.env.MDB_MCP_CONNECTION_STRING }] } })[m.method];
process.stdin.on("data", d => { left += d; for (let i; (i = left.indexOf("\\n")) >= 0;) { const m = JSON.parse(left.slice(0, i)); left = left.slice(i + 1); onMessage(m); } });
${body}`);
  return () => ({ node: process.execPath, cli });
};
const GOOD = `console.log("aviso solto"); const onMessage = m => { if (m.id) out({ jsonrpc: "2.0", id: m.id, result: answer(m) }); };`;
const given = { values: {}, secrets: { MDB_MCP_CONNECTION_STRING: LINK } };
const alive = (mark: string) => { try { return execFileSync("pgrep", ["-f", mark], { encoding: "utf8" }).trim().split("\n").filter(Boolean).length; } catch { return 0; } };

test("program: connects, lists the tools, gives the value only by the environment and ends", async t => {
  const at = folder(t), r = await tryMcp(base, given, { npx: program(at, `require("fs").writeFileSync(${JSON.stringify(path.join(at, "vi.json"))}, JSON.stringify({ argv: process.argv, env: process.env, cwd: process.cwd() })); ${GOOD}`) });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.server, "Falso 1.0"); assert.deepEqual(r.tools, [{ name: "ler", about: "Lê [escondido]" }]);
  const saw = JSON.parse(readFileSync(path.join(at, "vi.json"), "utf8"));
  assert.equal(saw.env.MDB_MCP_CONNECTION_STRING, LINK); assert.ok(!saw.argv.join(" ").includes("S3nh")); assert.deepEqual(saw.argv.slice(2), ["--yes", "mongodb-mcp-server@3.6.0", "--readOnly"]);
  assert.notEqual(saw.cwd, process.cwd()); assert.equal(alive(at), 0);
});
test("program: the environment of the person does not go along", async t => {
  const at = folder(t); process.env.SEGREDO_DA_PESSOA = "x"; t.after(() => { delete process.env.SEGREDO_DA_PESSOA; });
  await tryMcp(base, given, { npx: program(at, `require("fs").writeFileSync(${JSON.stringify(path.join(at, "vi"))}, String(process.env.SEGREDO_DA_PESSOA)); ${GOOD}`) });
  assert.equal(readFileSync(path.join(at, "vi"), "utf8"), "undefined");
});
test("program: what goes wrong is said in common words, without the secret", async t => {
  const says = async (body: string, limits = {}) => { const r = await tryMcp(base, given, { npx: program(folder(t), body), limits }); assert.equal(r.ok, false); assert.ok(!/S3nh|forte/.test(JSON.stringify(r)), JSON.stringify(r)); return r.problem!.what; };
  assert.match(await says(`const onMessage = () => { console.error("MongoServerError: bad auth : authentication failed " + process.env.MDB_MCP_CONNECTION_STRING); process.exit(1); };`), /recusou a chave/);
  assert.match(await says(`const onMessage = m => out({ jsonrpc: "2.0", id: m.id, error: { code: 1, message: "Unauthorized " + process.env.MDB_MCP_CONNECTION_STRING } });`), /recusou a chave/);
  assert.match(await says(`const onMessage = () => { console.error("querySrv ENOTFOUND _mongodb._tcp.c.mongodb.net"); process.exit(1); };`), /banco de dados/);
  assert.match(await says(`process.exit(0);`), /abriu e fechou/);
  assert.match(await says(`const onMessage = () => {}; setInterval(() => {}, 1000);`, { totalMs: 700 }), /demorou/);
  assert.match(await says(`const onMessage = () => { setInterval(() => process.stdout.write("x".repeat(100000)), 1); };`, { bytes: 500_000 }), /informação demais/);
  assert.match(await says(`const onMessage = m => { if (m.id) out({ jsonrpc: "2.0", id: m.id, result: 7 }); };`), /não entendi/);
  assert.match((await tryMcp(base, given, { npx: () => null })).problem!.what, /Falta o Node/);
  const old = { ...base, launch: { transport: "npx", package: "x@1.0.0", args: [], node: "999.0.0" } } as McpOffer;
  assert.match((await tryMcp(old, given)).problem!.what, /antigo|Falta/);
});
test("program: one that ignores the end, and the one it opened, are ended too", async t => {
  const at = folder(t), mark = `filho-${path.basename(at)}`;
  const r = await tryMcp(base, given, { npx: program(at, `process.on("SIGTERM", () => {}); require("child_process").spawn(process.execPath, ["-e", "setInterval(()=>{},1000)", ${JSON.stringify(mark)}]); ${GOOD} setInterval(() => {}, 1000);`) });
  assert.equal(r.ok, true); await new Promise(done => setTimeout(done, 200)); assert.equal(alive(mark), 0); assert.equal(alive(at), 0);
});
test("program: the person can stop it", async t => {
  const abort = new AbortController(), work = tryMcp(base, given, { npx: program(folder(t), `const onMessage = () => {}; setInterval(() => {}, 1000);`), signal: abort.signal });
  setTimeout(() => abort.abort(), 300); assert.match((await work).problem!.what, /interrompido/);
});

const address = async (t: TestContext, listener: RequestListener): Promise<McpOffer> => {
  const s = createServer(listener); await new Promise<void>(done => s.listen(0, "127.0.0.1", done)); t.after(() => { s.closeAllConnections(); s.close(); });
  return { ...MCPS.find(m => m.id === "obsidian")!, launch: { transport: "http", url: `http://127.0.0.1:${(s.address() as { port: number }).port}/mcp/` } };
};
const key = { values: {}, secrets: { Authorization: KEY } };
const reply = (stream: boolean): RequestListener => (req, res) => {
  if (req.headers.authorization !== `Bearer ${KEY}`) return void res.writeHead(401).end(`errada: ${req.headers.authorization}`);
  let b = ""; req.on("data", d => b += d).on("end", () => {
    if (req.method === "DELETE") return void res.writeHead(200).end();
    const m = JSON.parse(b); if (!m.id) return void res.writeHead(202).end();
    if (m.method !== "initialize" && (req.headers["mcp-session-id"] !== "s1" || req.headers["mcp-protocol-version"] !== "2025-06-18")) return void res.writeHead(400).end();
    const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "Notas" } } : m.params.cursor ? { tools: [{ name: "dois" }] } : { tools: [{ name: "um", description: `eco ${KEY}` }], nextCursor: "2" };
    const text = JSON.stringify({ jsonrpc: "2.0", id: m.id, result });
    if (!stream) return void res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "s1" }).end(text);
    // It stays open after the answer, as some do.
    res.writeHead(200, { "Content-Type": "text/event-stream", "Mcp-Session-Id": "s1" }); res.write(`: oi\n\nevent: message\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\n\n`); res.write(`event: message\r\ndata: ${text}\r\n\r\n`);
  });
};
test("address: connects by both ways of answering, page by page, and the wrong key is refused without being repeated", async t => {
  for (const stream of [false, true]) { const r = await tryMcp(await address(t, reply(stream)), key, { limits: { totalMs: 5000 } }); assert.equal(r.ok, true, JSON.stringify(r)); assert.deepEqual(r.tools.map(x => x.name), ["um", "dois"]); assert.equal(r.tools[0]!.about, "eco [escondido]"); }
  const bad = await tryMcp(await address(t, reply(false)), { values: {}, secrets: { Authorization: "outra-chave-errada-999" } });
  assert.match(bad.problem!.what, /recusou a chave/); assert.ok(!JSON.stringify(bad).includes("outra-chave"));
});
test("address: a detour is refused, so the key goes nowhere else; closed, silent and too large are told apart", async t => {
  let arrived = false; const other = await address(t, (_, res) => { arrived = true; res.end(); });
  const detour = await tryMcp(await address(t, (_, res) => res.writeHead(307, { Location: (other.launch as { url: string }).url }).end()), key); assert.equal(detour.ok, false); assert.equal(arrived, false);
  assert.match((await tryMcp({ ...other, launch: { transport: "http", url: "http://127.0.0.1:1/mcp" } }, key)).problem!.todo, /Abra o Obsidian/);
  assert.match((await tryMcp(await address(t, () => {}), key, { limits: { totalMs: 400 } })).problem!.what, /demorou/);
  assert.match((await tryMcp(await address(t, (_, res) => { res.writeHead(200, { "Content-Type": "application/json" }); const go = () => { while (!res.destroyed && res.write("x".repeat(65536))); }; res.on("drain", go); go(); }), key, { limits: { bytes: 300_000 } })).problem!.what, /informação demais/);
});
test("catalogue: every launch has a fixed version, every pattern works and no example passes for a key", () => {
  assert.equal(new Set(MCPS.map(m => m.id)).size, MCPS.length);
  for (const m of MCPS) {
    if (m.launch?.transport === "npx") assert.match(m.launch.package, /@\d+\.\d+\.\d+$/, m.id);
    if (m.launch?.transport === "http") assert.match(m.launch.url, /^https:|^http:\/\/127\.0\.0\.1:/, m.id);
    if (!m.launch) assert.ok(m.why, m.id);
    for (const f of m.fields) { if (f.check) assert.doesNotThrow(() => new RegExp(f.check![0])); if (f.where === "url") assert.ok((m.launch as { url: string }).url.includes(`{${f.key}}`)); }
  }
  const mongo = base.fields[0]!; assert.equal(mcpFault(mongo, LINK), ""); assert.match(mcpFault(mongo, "mongodb+srv://ana:<password>@c.net"), /<password>/); assert.match(mcpFault(mongo, ""), /Preencha/); assert.equal(mcpFault(mongo, "", true), "");
  const dir = MCPS.find(m => m.id === "arquivos")!.fields[0]!; assert.match(mcpFault(dir, "--allow-all"), /traço/);
  assert.equal(without(`a S3nh@forte S3nh%40forte ${LINK} z`, [LINK]), "a [escondido] [escondido] [escondido] z");
});
test("secrets: sealed in a file of their own, kept when left empty, erased on leaving; without the vault of Windows nothing is written", async t => {
  const at = folder(t), seen: unknown[] = [], c = new McpConnections({ vault: new McpVault(at, seal), clock: () => 5, paused: () => false, test: async (_, g) => { seen.push(g); return { ok: true, at: 5, server: "x", tools: [], problem: null }; } });
  const r = await c.connect("mongodb", { MDB_MCP_CONNECTION_STRING: ` ${LINK} ` });
  assert.equal(r.result!.ok, true); assert.deepEqual(r.kept, ["MDB_MCP_CONNECTION_STRING"]); assert.ok(!JSON.stringify([r, c.list()]).includes("S3nh"));
  assert.ok(!readFileSync(path.join(at, "mongodb.json"), "utf8").includes("S3nh"));
  await c.connect("mongodb", { MDB_MCP_CONNECTION_STRING: "" }); await c.again("mongodb"); assert.deepEqual(seen.map((g: any) => g.secrets.MDB_MCP_CONNECTION_STRING), [LINK, LINK, LINK]);
  assert.equal((await c.disconnect("mongodb")).saved, false); assert.deepEqual(readdirSync(at), []);
  await assert.rejects(c.again("mongodb"), /conecte primeiro/); await assert.rejects(c.connect("postgres", {}), /abandonado/); await assert.rejects(c.connect("../x", {}), /não encontrado/); await assert.rejects(c.connect("arquivos", { pasta: path.join(at, "nada") }), /não encontrei/);
  const bare = new McpConnections({ vault: new McpVault(at, systemSeal("linux")), clock: () => 5, paused: () => false }); await assert.rejects(bare.connect("mongodb", { MDB_MCP_CONNECTION_STRING: LINK }), /só guarda chaves no Windows/); assert.deepEqual(readdirSync(at), []);
  await assert.rejects(new McpConnections({ vault: new McpVault(at, seal), clock: () => 5, paused: () => true }).connect("navegador", {}), /Tudo está parado/);
  for (const way of ["Protect", "Unprotect"] as const) assert.match(dpapiScript(way), /\[Console\]::In\.ReadToEnd/);
});
test("server: the secret does not come back in the state, in the list, in the backup or in the database", async t => {
  const at = folder(t); mkdirSync(path.join(at, "dados"));
  const s = await startServer({ port: 0, databasePath: path.join(at, "dados", "x.sqlite"), mcps: { seal, test: async () => ({ ok: true, at: 1, server: "x", tools: [{ name: "ler", about: "" }], problem: null }) } }); t.after(() => s.close());
  const call = async (route: string, body?: object) => { const r = await fetch(`${s.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" } }); return [r.status, await r.text()] as const; };
  const [status, made] = await call("mcps/connect/mongodb", { fields: { MDB_MCP_CONNECTION_STRING: LINK } }); assert.equal(status, 200, made);
  for (const route of ["state", "mcps/ready", "backup", "diagnostics"]) assert.ok(!(await call(route))[1].includes("S3nh"), route); assert.ok(!made.includes("S3nh"));
  assert.equal((await call("mcps/connect/mongodb", { fields: { MDB_MCP_CONNECTION_STRING: "errado" } }))[0], 400);
  for (const f of readdirSync(path.join(at, "dados"), { recursive: true, withFileTypes: true })) if (f.isFile()) assert.ok(!readFileSync(path.join(f.parentPath, f.name)).includes("S3nh"), f.name);
  // Connecting installs, and uninstalling takes the key away too.
  const here = async () => (JSON.parse((await call("state"))[1]) as { mcps: { id: string }[] }).mcps.map(m => m.id); assert.deepEqual(await here(), ["mongodb"]);
  assert.equal((await call("mcps/mongodb/remove", {}))[0], 200); assert.deepEqual(await here(), []); assert.equal(JSON.parse((await call("mcps/ready"))[1]).find((m: { id: string }) => m.id === "mongodb").saved, false);
  assert.equal((await call("mcps/install/neon", {}))[0], 200); assert.deepEqual(await here(), ["neon"]); assert.equal((await call("mcps/install/postgres", {}))[0], 400);
});
