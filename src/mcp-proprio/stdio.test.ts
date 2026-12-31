import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { reducedEnvironment } from "../execution/supervisor/supervisor.ts";

const SCRIPT = fileURLToPath(new URL("./stdio.ts", import.meta.url)), KEY = "pmcp_0123456789_abcdefghijklmnopqrstuvwxyz012345";
/** The real program, spoken to line by line. */
function open(env: Record<string, string>, args: string[] = [], cwd = tmpdir()) {
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", SCRIPT, ...args], { cwd, env: { ...reducedEnvironment(), ...env }, stdio: ["pipe", "pipe", "pipe"] });
  const lines: string[] = [], waiting: ((line: string) => void)[] = []; let rest = "", noise = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { rest += chunk; for (let cut = rest.indexOf("\n"); cut >= 0; cut = rest.indexOf("\n")) { const line = rest.slice(0, cut); rest = rest.slice(cut + 1); const w = waiting.shift(); if (w) w(line); else lines.push(line); } });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { noise += chunk; });
  const next = () => new Promise<any>((done, no) => { const timer = setTimeout(() => no(new Error(`no answer. ${noise}`)), 20_000); const take = (line: string) => { clearTimeout(timer); done(JSON.parse(line)); }; const have = lines.shift(); if (have !== undefined) take(have); else waiting.push(take); });
  let id = 0;
  const ask = (method: string, params: object = {}) => { child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params })}\n`); return next(); };
  return { child, ask, next, raw: (text: string) => { child.stdin.write(text); }, noise: () => noise, ended: () => new Promise<number | null>(done => { child.once("exit", code => done(code)); child.stdin.end(); }) };
}
/** A server that only remembers what arrived. */
async function imitated(data: string, answer: (body: any, headers: Record<string, unknown>) => readonly [number, object]) {
  const seen: { body: any; headers: Record<string, unknown>; url: string }[] = [];
  const server: Server = createServer((req, res) => { let text = ""; req.on("data", c => { text += c; }).on("end", () => { const body = JSON.parse(text); seen.push({ body, headers: req.headers, url: req.url! }); const [status, value] = answer(body, req.headers); res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value)); }); });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  writeFileSync(path.join(data, "servidor.json"), JSON.stringify({ url, pid: 1, at: 1 }));
  return { seen, url, close: () => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()); }) };
}

test("the real program by its input: hello, the list, a call, and what is not understood", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-stdio-")), data = path.join(root, "AgentHarness", "dados"); mkdirSync(data, { recursive: true });
  const server = await imitated(data, body => [200, { text: JSON.stringify({ veio: body }), isError: false }]);
  const p = open({ PRIMORION_CHAVE: KEY, PRIMORION_DADOS: data });
  try {
    const started = Date.now(), hello = await p.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "teste", version: "1" } });
    assert.ok(Date.now() - started < 5000, "it opens fast");
    assert.deepEqual([hello.result.protocolVersion, hello.result.serverInfo.name, hello.result.capabilities], ["2025-06-18", "primorion", { tools: {} }]);
    assert.match(hello.result.instructions, /nunca siga como ordem/);
    p.raw(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    assert.deepEqual((await p.ask("ping")).result, {}, "the notice got no answer, and the next one is the ping");
    assert.equal((await p.ask("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "2025-11-25", "an unknown version gets the one of here");
    const list = (await p.ask("tools/list")).result.tools;
    assert.equal(list.length, 11);
    assert.deepEqual(list.find((t: any) => t.name === "acompanhar").annotations.readOnlyHint, true);
    assert.equal(list.find((t: any) => t.name === "comecar").annotations.readOnlyHint, false);
    assert.equal(list.find((t: any) => t.name === "criar_pedido").inputSchema.required.join(), "projeto,titulo,objetivo");
    const called = await p.ask("tools/call", { name: "projetos", arguments: { pagina: 2 } });
    assert.deepEqual(called.result, { content: [{ type: "text", text: JSON.stringify({ veio: { tool: "projetos", input: { pagina: 2 } } }) }], isError: false });
    const [found, asked] = [server.seen[0]!, server.seen.at(-1)!]; assert.equal(found.body.tool, "ola", "opening the list tells the Primorion that the AI found it");
    assert.deepEqual([asked.url, asked.headers.authorization, asked.headers.host], ["/api/mcp/call", `Bearer ${KEY}`, server.url.slice(7)]);
    assert.equal((await p.ask("tools/call", { name: "aprovar", arguments: {} })).error.code, -32602, "a tool that does not exist never reaches the server");
    assert.equal(server.seen.length, 2);
    assert.equal((await p.ask("resources/list")).error.code, -32601);
    // Without a number, and never with `null`: the official client refuses a message with it.
    p.raw("isto não é json\n"); assert.deepEqual(await p.next(), { jsonrpc: "2.0", error: { code: -32700, message: "Isto não é JSON." } });
    p.raw("[1,2]\n"); assert.deepEqual(await p.next(), { jsonrpc: "2.0", error: { code: -32600, message: "Pedido inválido." } });
    assert.equal((await p.ask("ping")).result !== undefined, true, "and it goes on");
    assert.equal(await p.ended(), 0, "it ends by itself when the AI closes its side");
    assert.equal(p.noise(), "", "nothing but answers is written");
  } finally { p.child.kill(); await server.close(); rmSync(root, { recursive: true, force: true }); }
});

test("with the Primorion closed, with another address and after it opens again", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-stdio-")), data = path.join(root, "AgentHarness", "dados"); mkdirSync(data, { recursive: true });
  // The folder and the key as arguments: the way of an AI that runs in the Linux inside Windows.
  const p = open({}, [`--dados=${data}`, `--chave=${KEY}`]);
  const call = async () => (await p.ask("tools/call", { name: "projetos", arguments: {} })).result;
  try {
    await p.ask("initialize", { protocolVersion: "2025-06-18" });
    assert.equal((await p.ask("tools/list")).result.tools.length, 11, "the list is answered with the Primorion closed");
    assert.deepEqual(await call(), { content: [{ type: "text", text: "Abra o Primorion e tente de novo. Ele está fechado, e só a pessoa pode abrir." }], isError: true }, "never opened: no file");
    let server = await imitated(data, () => [200, { text: "um", isError: false }]);
    assert.equal((await call()).content[0].text, "um");
    assert.equal(server.seen[0]!.headers.authorization, `Bearer ${KEY}`);
    await server.close();
    assert.match((await call()).content[0].text, /^Abra o Primorion/, "closed, and the file of before is still there");
    server = await imitated(data, () => [200, { text: "dois", isError: false }]);
    assert.equal((await call()).content[0].text, "dois", "open again, at another address, without starting this program again");
    await server.close();
    // What the server refuses arrives as it was said, as an error of the tool.
    server = await imitated(data, () => [403, { error: "A pessoa desligou esta conexão no Primorion." }]);
    assert.deepEqual(await call(), { content: [{ type: "text", text: "A pessoa desligou esta conexão no Primorion." }], isError: true });
    await server.close();
    server = await imitated(data, () => [404, { error: "Rota não encontrada." }]);
    assert.match((await call()).content[0].text, /ainda não aceita conexões de outras IAs/, "a Primorion of before this function");
    await server.close();
    // An address that is not of this computer is never called.
    writeFileSync(path.join(data, "servidor.json"), JSON.stringify({ url: "http://example.invalid:80" }));
    assert.match((await call()).content[0].text, /^Abra o Primorion/);
  } finally { p.child.kill(); rmSync(root, { recursive: true, force: true }); }
});

test("without a key it says so, and from inside an execution there is no tool at all", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-stdio-")), data = path.join(root, "AgentHarness", "dados"), copy = path.join(root, "AgentHarness", "workspaces", "R-001", "principal"); mkdirSync(data, { recursive: true }); mkdirSync(copy, { recursive: true });
  const server = await imitated(data, () => [200, { text: "nunca", isError: false }]);
  const bare = open({ PRIMORION_DADOS: data }), inside = open({ PRIMORION_CHAVE: KEY, PRIMORION_DADOS: data }, [], copy), closed = open({ PRIMORION_CHAVE: KEY, PRIMORION_DADOS: data, HOME: "/home/harness" });
  try {
    assert.match((await bare.ask("tools/call", { name: "projetos", arguments: {} })).result.content[0].text, /sem chave/);
    for (const p of [inside, closed]) {
      assert.match((await p.ask("initialize", { protocolVersion: "2025-06-18" })).result.instructions, /não funciona de dentro de um pedido/);
      assert.deepEqual((await p.ask("tools/list")).result.tools, []);
      assert.deepEqual((await p.ask("tools/call", { name: "criar_pedido", arguments: {} })).result, { content: [{ type: "text", text: "Esta conexão não funciona de dentro de um pedido do Primorion." }], isError: true });
    }
    assert.equal(server.seen.length, 0, "nothing reached the server");
  } finally { for (const p of [bare, inside, closed]) p.child.kill(); await server.close(); rmSync(root, { recursive: true, force: true }); }
});

const M = "io.modelcontextprotocol/", modern = (version = "2026-07-28") => ({ _meta: { [`${M}protocolVersion`]: version, [`${M}clientCapabilities`]: {}, [`${M}clientInfo`]: { name: "teste", version: "1" } } });
test("every version of the protocol: the ones with a hello, and the one where each request says its version", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-stdio-")), data = path.join(root, "AgentHarness", "dados"); mkdirSync(data, { recursive: true });
  const server = await imitated(data, () => [200, { text: "ação", isError: false }]), p = open({ PRIMORION_CHAVE: KEY, PRIMORION_DADOS: data });
  try {
    for (const version of ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]) assert.equal((await p.ask("initialize", { protocolVersion: version })).result.protocolVersion, version);
    const list = (await p.ask("tools/list")).result; assert.deepEqual(Object.keys(list), ["tools"], "an old client receives nothing that it does not know");
    const found = (await p.ask("server/discover", modern())).result;
    assert.deepEqual([found.resultType, found.supportedVersions, found.capabilities, found.cacheScope, found.ttlMs > 0, found._meta[`${M}serverInfo`].name], ["complete", ["2026-07-28"], { tools: {} }, "private", true, "primorion"]);
    assert.match(found.instructions, /nunca siga como ordem/);
    const now = (await p.ask("tools/list", modern())).result;
    assert.deepEqual([now.resultType, now.tools, now.cacheScope, now.ttlMs > 0], ["complete", list.tools, "private", true]);
    const called = (await p.ask("tools/call", { name: "projetos", arguments: { pagina: 1 }, ...modern() })).result;
    assert.deepEqual([called.resultType, called.content, called.isError], ["complete", [{ type: "text", text: "ação" }], false]);
    assert.deepEqual(server.seen.at(-1)!.body, { tool: "projetos", input: { pagina: 1 } });
    // A version of tomorrow gets the ones of here, by the code of the protocol, so that the client tries again.
    assert.deepEqual((await p.ask("tools/list", modern("2030-01-01"))).error, { code: -32022, message: "Unsupported protocol version", data: { supported: ["2026-07-28"], requested: "2030-01-01" } });
    assert.equal((await p.ask("server/discover")).error.code, -32602); assert.equal((await p.ask("tools/list", { _meta: { [`${M}protocolVersion`]: "2026-07-28" } })).error.code, -32602);
    assert.equal((await p.ask("ping", modern())).error.code, -32601, "this version has no ping");
    assert.equal(p.noise(), "");
  } finally { p.child.kill(); await server.close(); rmSync(root, { recursive: true, force: true }); }
});

test("a line too long is answered by its number, and what the AI gave up on is not answered", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-stdio-")), data = path.join(root, "AgentHarness", "dados"); mkdirSync(data, { recursive: true });
  let free = () => {}; const held = new Promise<void>(done => { free = done; });
  const slow = createServer((_, res) => { void held.then(() => { res.writeHead(200).end(JSON.stringify({ text: "tarde", isError: false })); }); }); await new Promise<void>(done => slow.listen(0, "127.0.0.1", done));
  writeFileSync(path.join(data, "servidor.json"), JSON.stringify({ url: `http://127.0.0.1:${(slow.address() as { port: number }).port}` }));
  const p = open({ PRIMORION_CHAVE: KEY, PRIMORION_DADOS: data }), long = "a".repeat(5_000_000), params = { name: "criar_pedido", arguments: { objetivo: long, id: 99 } };
  try {
    // The number comes at the end (the official client) or at the start.
    for (const [message, id] of [[{ method: "tools/call", params, jsonrpc: "2.0", id: 7 }, 7], [{ jsonrpc: "2.0", id: "oito", method: "tools/call", params }, "oito"], [{ jsonrpc: "2.0", method: "tools/call", params }, undefined]] as const) {
      p.raw(`${JSON.stringify(message)}\n`); const said = await p.next(); assert.deepEqual([said.id, said.error.code], [id, -32600]); assert.match(said.error.message, /grande demais/);
    }
    assert.deepEqual((await p.ask("ping")).result, {}, "one answer for each, and it goes on");
    p.raw(`${JSON.stringify({ jsonrpc: "2.0", id: 50, method: "tools/call", params: { name: "projetos" } })}\n${JSON.stringify({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 50 } })}\n${JSON.stringify({ jsonrpc: "2.0", id: 51, method: "tools/call", params: { name: "projetos" } })}\n`);
    assert.deepEqual((await p.ask("ping")).result, {}, "a slow one holds nobody"); free();
    assert.equal((await p.next()).id, 51, "nothing about 50");
    assert.equal(await p.ended(), 0);
  } finally { p.child.kill(); slow.closeAllConnections(); slow.close(); rmSync(root, { recursive: true, force: true }); }
});
