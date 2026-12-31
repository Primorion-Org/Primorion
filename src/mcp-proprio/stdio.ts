/**
 * The Primorion as an MCP, for the other AIs of the person: `node stdio.ts`, one JSON-RPC 2.0 message per line.
 *
 * It is small on purpose. It imports nothing of the core, never opens the file of data and never opens the Primorion: it only
 * passes each request to the server of the open Primorion, with the key of this connection. Where the server is, is read again at
 * every request (`dados/servidor.json`), so it goes on working when the Primorion closes, changes its address and opens again.
 *
 * The key comes in PRIMORION_CHAVE (or `--chave=`), the folder of data in PRIMORION_DADOS (or `--dados=`).
 * Nothing is ever written to the output except the answers: a line that is not JSON would break the conversation.
 */
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import { HELLO, INSTRUCTIONS, TOOLS } from "./tools.ts";

/** The versions that begin with a hello (`initialize`), the newest first. */
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
/** The version without a hello: every request says its own version, and every answer who gave it. https://modelcontextprotocol.io/specification/2026-07-28 */
const MODERN = "2026-07-28", META = "io.modelcontextprotocol/";
const CLOSED = "Abra o Primorion e tente de novo. Ele está fechado, e só a pessoa pode abrir.";
const argument = (name: string) => process.argv.slice(2).find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const data = path.resolve(argument("dados") || process.env.PRIMORION_DADOS || process.env.AGENT_HARNESS_DATA
  || path.join(process.env.LOCALAPPDATA ?? process.env.XDG_DATA_HOME ?? path.join(homedir(), ".local", "share"), "AgentHarness", "dados"));
const key = argument("chave") || process.env.PRIMORION_CHAVE || "";

/**
 * An AI working inside an execution of the Primorion must never get this connection: it would create executions that create executions.
 * The executions already open each AI without the MCPs of the person. This is the second lock: from inside a work copy, or from the
 * closed home that the Primorion gives to an AI in Linux, there are no tools at all.
 */
const inside = (() => {
  const within = (folder: string) => { const way = path.relative(folder, process.cwd()); return !way.startsWith("..") && !path.isAbsolute(way); };
  return within(path.dirname(data)) || process.env.HOME === "/home/harness";
})();
const INSIDE = "Esta conexão não funciona de dentro de um pedido do Primorion.";

type Answer = Readonly<{ text: string; isError: boolean }>;
function ask(tool: string, input: unknown): Promise<Answer> {
  return new Promise(done => {
    const refuse = (text: string) => done({ text, isError: true });
    if (inside) return refuse(INSIDE);
    if (!key) return refuse("Esta conexão está sem chave. Peça à pessoa para conectar de novo no Primorion, em Configurações, Conexões.");
    let url: URL;
    try { url = new URL("/api/mcp/call", (JSON.parse(readFileSync(path.join(data, "servidor.json"), "utf8")) as { url: string }).url); if (url.hostname !== "127.0.0.1") throw new Error("only this computer"); } catch { return refuse(CLOSED); }
    const body = JSON.stringify({ tool, input });
    const call = request(url, { method: "POST", timeout: 90_000, agent: false, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), Authorization: `Bearer ${key}`, "X-Primorion-Pasta": encodeURIComponent(process.cwd()) } }, res => {
      const parts: Buffer[] = []; let size = 0;
      res.on("data", (chunk: Buffer) => { size += chunk.length; if (size <= 1_000_000) parts.push(chunk); });
      res.on("error", () => refuse(CLOSED));
      res.on("end", () => {
        let said: { text?: unknown; isError?: unknown; error?: unknown };
        try { said = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { return refuse("O Primorion respondeu de um jeito inesperado. Pode ser uma versão antiga: peça à pessoa para atualizar."); }
        if (res.statusCode === 200 && typeof said.text === "string") return done({ text: said.text, isError: said.isError === true });
        // An older Primorion does not have this route yet.
        refuse(typeof said.error === "string" && res.statusCode !== 404 ? said.error : "Este Primorion ainda não aceita conexões de outras IAs. Peça à pessoa para atualizar.");
      });
    });
    call.on("timeout", () => { call.destroy(); refuse("O Primorion demorou demais para responder. Tente de novo em instantes."); });
    // Nobody at the address: closed, or the file is of an opening that ended badly.
    call.on("error", () => refuse(CLOSED));
    call.end(body);
  });
}

const say = (message: object) => { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
const invalid = (id: unknown, message: string) => say({ ...(typeof id === "string" || typeof id === "number" ? { id } : {}), error: { code: -32600, message } });
let version = "";
const me = () => {
  try { version ||= (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version; } catch { version = "0"; }
  return { name: "primorion", title: "Primorion", version };
};
/** The requests still without an answer. `false`: the AI gave up on it, and nothing more is said about it. */
const open = new Map<unknown, boolean>();
async function handle(m: any): Promise<void> {
  const id = m?.id, asks = id !== undefined && id !== null;
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") { if (m && typeof m === "object" && !Array.isArray(m) && !("method" in m)) return; return invalid(id, "Pedido inválido."); }
  if (!asks) { if (m.method === "notifications/cancelled" && open.has(m.params?.requestId)) open.set(m.params.requestId, false); return; } // A notice: nothing to answer.
  open.set(id, true);
  let answer: object;
  try { answer = await reply(m); } catch { answer = { error: { code: -32603, message: "Falha interna." } }; }
  const dropped = open.get(id) === false; open.delete(id);
  if (!dropped) say({ id, ...answer });
}
async function reply(m: any): Promise<{ result: object } | { error: object }> {
  const no = (code: number, message: string, data?: object) => ({ error: { code, message, ...(data ? { data } : {}) } });
  const meta = m.params?._meta, asked = meta?.[`${META}protocolVersion`], modern = m.method !== "initialize" && (asked !== undefined || m.method === "server/discover");
  if (modern) {
    if (typeof asked !== "string" || !meta[`${META}clientCapabilities`] || typeof meta[`${META}clientCapabilities`] !== "object") return no(-32602, `Faltam ${META}protocolVersion e ${META}clientCapabilities em _meta.`);
    if (asked !== MODERN) return no(-32022, "Unsupported protocol version", { supported: [MODERN], requested: asked });
  }
  const yes = (result: object, lasts = false) => ({ result: modern ? { resultType: "complete", ...result, ...(lasts ? { ttlMs: 3_600_000, cacheScope: "private" } : {}), _meta: { [`${META}serverInfo`]: me() } } : result });
  const about = { capabilities: { tools: {} }, instructions: inside ? INSIDE : INSTRUCTIONS };
  if (modern && m.method === "server/discover") return yes({ supportedVersions: [MODERN], ...about }, true);
  if (m.method === "initialize") { const wanted = m.params?.protocolVersion; return yes({ protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0], serverInfo: me(), ...about }); }
  if (m.method === "ping" && !modern) return yes({});
  // The AI opened the connection: the Primorion shows it, so the person sees that it worked before asking anything.
  if (m.method === "tools/list" && !inside) void ask(HELLO, {});
  if (m.method === "tools/list") return yes({ tools: inside ? [] : TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, readOnlyHint: t.level === "le", destructiveHint: false, openWorldHint: false } })) }, true);
  if (m.method === "tools/call") {
    const name = m.params?.name, tool = TOOLS.find(t => t.name === name);
    if (!tool) return no(-32602, `Ferramenta desconhecida: ${String(name).slice(0, 60)}. As que existem: ${TOOLS.map(t => t.name).join(", ")}.`);
    const answer = await ask(tool.name, m.params?.arguments ?? {});
    return yes({ content: [{ type: "text", text: answer.text }], isError: answer.isError });
  }
  return no(-32601, `Método desconhecido: ${m.method.slice(0, 60)}.`);
}

const MAX = 4_000_000, ID = '"id":("[^"\\\\]{1,200}"|-?\\d{1,16})';
/** Which request a line too long to be read was: its number is at the start or at the end, and without it the AI would wait for nothing. */
const START = new RegExp(`^\\{(?:"jsonrpc":"2\\.0",)?(?:"method":"[^"]*",)?${ID},`), END = new RegExp(`[,{]${ID}(?:,"jsonrpc":"2\\.0")?\\}$`);
let rest = "", start: string | null = null; // `start`: the first letters of the long line that is being thrown away.
process.stdout.on("error", () => process.exit(0));
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  rest += chunk;
  for (let cut = rest.indexOf("\n"); cut >= 0; cut = rest.indexOf("\n")) {
    const line = rest.slice(0, cut).trim(); rest = rest.slice(cut + 1);
    if (start !== null) {
      const found = START.exec(start)?.[1] ?? END.exec(line)?.[1]; start = null;
      invalid(found === undefined ? undefined : JSON.parse(found), "O texto é grande demais. Mande só o necessário."); continue;
    }
    if (!line) continue;
    let m: unknown;
    try { m = JSON.parse(line); } catch { say({ error: { code: -32700, message: "Isto não é JSON." } }); continue; }
    void handle(m);
  }
  if (rest.length > MAX || start !== null) { start ??= rest.slice(0, 500); rest = rest.slice(-500); }
});
// When the AI closes its side, what was asked is still answered, and then this ends by itself: nothing else keeps it open.
