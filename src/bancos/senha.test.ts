/**
 * The hunt for the password: it is typed once, and then looked for in everything that the Primorion writes, records, answers by a route
 * or puts in an argument or a variable of another program. It may be in one place only: what goes into the safe.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { RealExecutor } from "../core/runs/real-executor.ts";
import { startServer } from "../api/server.ts";
import { Bancos } from "./bancos.ts";
import { entryOf, systemVault, windowsScript, type Vault } from "./cofre.ts";

const PASSWORD = "S3nh@-Únic4_do*Teste!çã 9f2c", FAKE = fileURLToPath(new URL("./dbflux-de-mentira.ts", import.meta.url));
/** Every way the same password could be hiding. */
const forms = (secret: string) => [Buffer.from(secret, "utf8"), Buffer.from(secret, "utf16le"), Buffer.from(Buffer.from(secret, "utf8").toString("base64")), Buffer.from(Buffer.from(secret, "utf16le").toString("base64")), Buffer.from(encodeURIComponent(secret)), Buffer.from(JSON.stringify(secret).slice(1, -1)), Buffer.from(Buffer.from(secret, "utf8").toString("hex"))];
const hides = (bytes: Buffer | string, secret = PASSWORD) => { const b = typeof bytes === "string" ? Buffer.from(bytes) : bytes; return forms(secret).some(f => b.includes(f)); };
const files = (folder: string): string[] => readdirSync(folder).flatMap(name => { const full = path.join(folder, name); return statSync(full).isDirectory() ? files(full) : [full]; });

test("the hunt: after connecting, testing, failing and disconnecting, the password is nowhere but in the safe", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-senha-")), data = path.join(root, "AgentHarness", "dados"), home = path.join(root, "casa"), notes = path.join(root, "mentira.jsonl");
  mkdirSync(data, { recursive: true }); mkdirSync(home, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, XDG_DATA_HOME: path.join(home, "dados"), APPDATA: path.join(home, "dados"), USERPROFILE: home, MENTIRA_REGISTRO: notes } as NodeJS.ProcessEnv;
  const places = () => ({ exe: process.execPath, pre: ["--disable-warning=ExperimentalWarning", FAKE], db: path.join(home, "dados", "dbflux", "dbflux.db") });
  const safe = new Map<string, string>(), vault: Vault = { keep: async (id, password) => { safe.set(entryOf(id), password); }, forget: async id => { safe.delete(entryOf(id)); } };
  const bancos = new Bancos({ folder: data, vault, places, env });
  bancos.gate = { prover: async () => ({ ok: true, why: "" }), ready: () => ({ ai: "Claude Code", proven: true, why: "" }) };
  const said: string[] = [], real = { log: console.log, error: console.error, warn: console.warn };
  for (const k of ["log", "error", "warn"] as const) console[k] = (...a: unknown[]) => { said.push(a.map(String).join(" ")); };
  const server = await startServer({ port: 0, databasePath: path.join(data, "t.sqlite"), bancos, real: new RealExecutor({ evidencePath: path.join(root, "nenhuma.json"), workspacesPath: path.join(root, "AgentHarness", "workspaces"), claude: () => null, codex: () => null }) });
  const answers: string[] = [];
  const page = async (route: string, body?: unknown) => { const r = await fetch(server.url + route, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${server.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const text = await r.text(); answers.push(`${r.status} ${route} ${text} ${JSON.stringify([...r.headers])}`); return { status: r.status, value: JSON.parse(text) }; };
  try {
    const made = await page("/api/bancos", { kind: "postgres", host: "db.exemplo.test", port: 5432, database: "loja", user: "leitor", password: PASSWORD, name: "Loja" });
    assert.equal(made.status, 200, JSON.stringify(made.value));
    const id = made.value.made.id as string;
    assert.equal(safe.get(`dbflux:conn:${id}`), PASSWORD, "the safe got it, whole, in the entry that the DBFlux reads");
    assert.equal(made.value.connections[0].tested.ok, true); assert.match(made.value.connections[0].tested.detail, /Gravar foi recusado/);
    // A DBFlux that repeats the password in its error, and every field that could echo it.
    env.MENTIRA_ERRO = `password authentication failed for user "leitor" (password: ${PASSWORD})`;
    const failed = await page("/api/bancos", { kind: "mysql", host: "db.exemplo.test", database: "loja", user: "leitor", password: PASSWORD, name: "Outra" });
    assert.equal(failed.status, 409); assert.match(failed.value.error, /Nada ficou ligado/);
    assert.equal(safe.size, 1, "the password of the one that failed left the safe");
    await page(`/api/bancos/${id}/test`, {});
    delete env.MENTIRA_ERRO;
    for (const bad of [{ kind: "postgres", host: PASSWORD, database: "loja", user: "u", password: PASSWORD }, { kind: "postgres", host: "h", database: "loja", user: PASSWORD, password: PASSWORD }, { kind: "postgres", host: "h", database: PASSWORD, user: "u", password: PASSWORD, name: PASSWORD }, { kind: "sqlserver", password: PASSWORD }, { kind: "postgres", host: "h", database: "d", user: "u", password: PASSWORD, port: "x" }, { kind: "postgres", host: "h", database: "d", user: "u", password: "x".repeat(2000) }])
      assert.ok((await page("/api/bancos", bad)).status >= 400);
    await page(`/api/bancos/${id}/test`, {}); await page(`/api/bancos/${id}/mask`, { on: false }); await page(`/api/bancos/${id}/repair`, {});
    await page("/api/bancos/chat/c-1", { id }); await page("/api/bancos/chat/c-1"); await page(`/api/bancos/${id}/log`); await page("/api/bancos"); await page("/api/state"); await page("/api/settings");
    const bridge = bancos.bridgeOf("c-1")!;
    assert.ok(!hides(JSON.stringify(bridge)), "the bridge of the conversation carries no password"); assert.equal(bridge.env, undefined);

    // 1. What every route answered.
    for (const a of answers) assert.ok(!hides(a), `uma rota devolveu a senha: ${a.slice(0, 80)}`);
    // 2. Every file under the data of the Primorion and under the home of the DBFlux: databases, copies, records, settings.
    const all = [...files(data), ...files(home)].filter(f => f !== notes);
    assert.ok(all.some(f => f.endsWith("bancos.json")) && all.some(f => f.includes("antes-do-primorion")) && all.some(f => f.endsWith("dbflux.db")) && all.some(f => f.endsWith("t.sqlite")));
    for (const f of all) assert.ok(!hides(readFileSync(f)), `a senha está no arquivo ${f}`);
    // 3. What was written to the console.
    for (const line of said) assert.ok(!hides(line), "a senha saiu no console");
    // 4. Every argument and every variable that the DBFlux received, and every call made to it.
    const noted = readFileSync(notes, "utf8");
    assert.ok(noted.includes('"call":"connect"') && noted.includes('"call":"insert_record"'));
    // The only place: the error that this test itself told the pretend DBFlux to say.
    assert.ok(!hides(noted.split("\n").map(l => l.replace(/"MENTIRA_ERRO":"(?:[^"\\]|\\.)*"/, "")).join("\n")), "a senha foi em argumento ou variável");

    const gone = await page(`/api/bancos/${id}/remove`, {});
    assert.deepEqual(gone.value.left, []); assert.equal(safe.size, 0, "disconnecting takes the password from the safe");
    assert.equal(gone.value.connections.length, 0);
    for (const f of [...files(data), ...files(home)].filter(f => f !== notes)) assert.ok(!hides(readFileSync(f)), f);
  } finally {
    Object.assign(console, real); await server.close(); rmSync(root, { recursive: true, force: true });
  }
});

test("the safe of the system: the password goes by the input, never in an argument or a variable", async () => {
  const ID = "11111111-2222-4333-8444-555555555555", ran: { file: string; args: readonly string[]; input: string; env: NodeJS.ProcessEnv }[] = [];
  const runner = async (file: string, args: readonly string[], input: string, env: NodeJS.ProcessEnv) => { ran.push({ file, args, input, env }); return { code: 0, out: "feito" }; };
  const windows = systemVault({ SystemRoot: "C:\\Windows", USERPROFILE: "C:\\Users\\ana", SEGREDO_DE_OUTRA_COISA: "x" }, "win32", runner as never);
  await windows.keep(ID, PASSWORD); await windows.forget(ID);
  const [keep, forget] = ran;
  assert.equal(keep!.file, "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
  assert.ok(!hides(JSON.stringify(keep!.args)) && !hides(Buffer.from(keep!.args.at(-1)!, "base64")), "not in the arguments, not even inside the script");
  assert.ok(!hides(JSON.stringify(keep!.env)) && keep!.env.SEGREDO_DE_OUTRA_COISA === undefined);
  const asked = JSON.parse(Buffer.from(keep!.input.trim(), "base64").toString("utf8"));
  assert.deepEqual([asked.way, asked.target, asked.user, asked.secret], ["keep", `dbflux:conn:${ID}.dbflux`, `dbflux:conn:${ID}`, PASSWORD]);
  assert.deepEqual(JSON.parse(Buffer.from(forget!.input.trim(), "base64").toString("utf8")), { way: "forget", target: `dbflux:conn:${ID}.dbflux` });
  // The script: a generic credential that stays with the user, the password as UTF-16, and one word as the answer.
  const script = windowsScript();
  assert.equal(Buffer.from(keep!.args.at(-1)!, "base64").toString("utf16le"), script);
  for (const piece of ["CredWriteW", "c.Type = 1", "c.Persist = 3", "[Text.Encoding]::Unicode.GetBytes", "[Console]::In.ReadToEnd()", "e == 1168 ? 0"]) assert.ok(script.includes(piece), piece);
  assert.ok(!/Write-(Host|Output|Error)|Out-File|Set-Content|Start-Transcript/.test(script), "the script shows and writes nothing");

  ran.length = 0;
  const linux = systemVault({ HOME: "/home/ana", PATH: "/usr/bin", TOKEN: "x" }, "linux", runner as never);
  await linux.keep(ID, PASSWORD);
  assert.deepEqual(ran[0]!.args, ["store", `--label=DBFlux dbflux:conn:${ID}`, "service", "dbflux", "username", `dbflux:conn:${ID}`, "target", "default", "application", "rust-keyring"]);
  assert.equal(ran[0]!.input, PASSWORD); assert.ok(!hides(JSON.stringify(ran[0]!.env)) && ran[0]!.env.TOKEN === undefined);
  await assert.rejects(windows.keep("../x", PASSWORD), /inválido/);
  // A refusal of the system says nothing of what was typed.
  const failing = systemVault({ SystemRoot: "C:\\Windows" }, "win32", (async () => ({ code: 1, out: `falhou ${PASSWORD}` })) as never);
  await assert.rejects(failing.keep(ID, PASSWORD), (e: Error) => !hides(e.message) && /não guardou a senha/.test(e.message));
  await assert.rejects(systemVault({}, "darwin").keep(ID, PASSWORD), /Funciona no Windows/);
});
