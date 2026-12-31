/**
 * The bridge as a program: `node stdio.ts --dados=<pasta> --conexao=<id> --conversa=<id>`, one JSON-RPC 2.0 message per line.
 * It is the only MCP that an AI gets in a conversation with a database, and it is opened by the AI's own program for one answer.
 *
 * No argument and no variable here is a secret. The password of the database is in the safe of the system, and only the DBFlux reads it.
 * Nothing is ever written to the output except the answers.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { load } from "./ajustes.ts";
import { DbfluxClient } from "./cliente.ts";
import { locate, lockProblem } from "./dbflux.ts";
import { Ponte } from "./ponte.ts";
import { record } from "./registro.ts";
import { DESCRIPTIONS, INSTRUCTIONS, TOOLS } from "./regras.ts";

const argument = (name: string) => process.argv.slice(2).find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? "";
const data = argument("dados"), connection = argument("conexao"), chat = argument("conversa").slice(0, 80);
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const linked = data && path.isAbsolute(data) ? load(data).connections.find(c => c.id === connection) : undefined;
const places = (() => {
  const found = locate(), exe = argument("dbflux"), file = argument("arquivo-do-dbflux");
  // Said by the Primorion when it knows. Both are checked again: a program that exists, and a file with the name that the DBFlux gives to its own.
  return exe && file && path.isAbsolute(exe) && existsSync(exe) && path.isAbsolute(file) && /^dbflux(-nightly)?\.db$/.test(path.basename(file)) ? { ...found, exe, db: file, pinned: true } : { ...found, pinned: false };
})();
// The DBFlux opened here reads the same file that the lock is checked in: its folder of data is told to it, and not left to the variables that arrived.
const forDbflux: NodeJS.ProcessEnv = places.pinned ? { ...process.env, [process.platform === "win32" ? "APPDATA" : "XDG_DATA_HOME"]: path.dirname(path.dirname(places.db)) } : process.env;
const CLOSED = !linked ? "Esta ligação não existe mais no Primorion. A pessoa pode ligar o banco de novo em Configurações, Conexões."
  : !places.exe ? "O DBFlux não foi encontrado neste computador." : "";
const client = linked && places.exe ? new DbfluxClient(places.exe, forDbflux, places.pre) : null;
const ponte = linked && client ? new Ponte({
  // Whether the personal columns stay hidden is read again at each call: the person may change it in the middle.
  context: { kind: linked.kind, connection: linked.id, name: linked.name, ...(linked.database ? { database: linked.database } : {}), get mask() { return load(data).connections.find(c => c.id === linked.id)?.mask !== false; } },
  chat, clock: Date.now, log: entry => record(data, entry),
  lock: () => { const now = load(data).connections.find(c => c.id === linked.id); return now ? lockProblem(places.db, now.id, now) : "A pessoa desligou este banco no Primorion."; },
  call: (tool, args, timeoutMs) => client.call(tool, args, timeoutMs),
}) : null;

const say = (message: object) => { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
async function reply(m: any): Promise<object> {
  const no = (code: number, message: string) => ({ error: { code, message } });
  if (m.method === "initialize") return { result: { protocolVersion: PROTOCOLS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : PROTOCOLS[0], serverInfo: { name: "primorion-banco", title: "Banco de dados (Primorion)", version: "1" }, capabilities: { tools: {} }, instructions: CLOSED || INSTRUCTIONS } };
  if (m.method === "ping") return { result: {} };
  if (m.method === "tools/list") return { result: { tools: ponte ? TOOLS.map(name => ({ name, title: DESCRIPTIONS[name].title, description: DESCRIPTIONS[name].description, inputSchema: { type: "object", properties: DESCRIPTIONS[name].properties, ...(DESCRIPTIONS[name].required ? { required: DESCRIPTIONS[name].required } : {}), additionalProperties: false }, annotations: { title: DESCRIPTIONS[name].title, readOnlyHint: true, destructiveHint: false, openWorldHint: false } })) : [] } };
  if (m.method === "tools/call") {
    if (!ponte) return { result: { content: [{ type: "text", text: CLOSED }], isError: true } };
    const said = await ponte.handle(m.params?.name, m.params?.arguments);
    return { result: { content: [{ type: "text", text: said.text }], isError: said.isError } };
  }
  return no(-32601, `Método desconhecido: ${String(m.method).slice(0, 60)}.`);
}
// One at a time, in the order asked: the DBFlux keeps one session for this connection.
let line = Promise.resolve();
function handle(m: any): void {
  const id = m?.id, asks = id !== undefined && id !== null;
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") { if (asks) say({ id, error: { code: -32600, message: "Pedido inválido." } }); return; }
  if (!asks) return;
  line = line.then(async () => { let answer: object; try { answer = await reply(m); } catch { answer = { error: { code: -32603, message: "Falha interna." } }; } say({ id, ...answer }); });
}

let rest = "";
process.stdout.on("error", () => process.exit(0));
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  rest += chunk;
  if (rest.length > 2_000_000) { rest = ""; say({ error: { code: -32600, message: "O texto é grande demais." } }); return; }
  for (let cut = rest.indexOf("\n"); cut >= 0; cut = rest.indexOf("\n")) {
    const text = rest.slice(0, cut).trim(); rest = rest.slice(cut + 1);
    if (!text) continue;
    let m: unknown;
    try { m = JSON.parse(text); } catch { say({ error: { code: -32700, message: "Isto não é JSON." } }); continue; }
    handle(m);
  }
});
// The AI closed its side: what was asked is answered, the DBFlux is closed, and this ends.
process.stdin.on("end", () => { void line.then(() => { client?.close(); }); });
