/**
 * Whether an MCP connects: says hello, asks which tools it has and leaves. No tool is ever used here. It only starts by a click of the
 * person, opens what the catalogue says, never by a shell, and ends everything it opened. What the other side answers is data of others:
 * it is cut, cleaned of the secrets of the person and never followed.
 */
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, statSync } from "node:fs";
import { request as http, type IncomingMessage } from "node:http";
import { request as https } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import type { McpOffer, McpProblem, McpResult } from "../../catalog/mcps.ts";
import { reducedEnvironment } from "../../execution/supervisor/supervisor.ts";
import { redactSecrets } from "../../telemetry/secrets.ts";

type Why = "node" | "old-node" | "program" | "key" | "closed" | "network" | "slow" | "large" | "ended" | "odd" | "cancelled" | "database";
class Fault extends Error { readonly why: Why; constructor(why: Why, detail = "") { super(detail); this.why = why; } }
export type Limits = Readonly<{ /** The first time also downloads. */ totalMs: number; bytes: number }>;
const LIMITS: Limits = { totalMs: 180_000, bytes: 4 * 1024 * 1024 };
const PROTOCOL = "2025-06-18";
type Talk = Readonly<{ ask: (method: string, params: object) => Promise<any>; tell: (method: string) => Promise<void>; end: () => Promise<void>; said: () => string }>;

const local = (url: URL) => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
const isFile = (f: string) => { try { return statSync(f).isFile(); } catch { return false; } };
const folders = (env: NodeJS.ProcessEnv) => (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(p => path.isAbsolute(p));
const older = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };

/** `npx` is a script on Windows, and a script needs a shell. So it is opened as what it is: a file of the Node.js of the person. */
export function locateNpx(env: NodeJS.ProcessEnv = process.env, windows = process.platform === "win32"): Readonly<{ node: string; cli: string }> | null {
  for (const folder of folders(env)) {
    const node = path.join(folder, windows ? "node.exe" : "node");
    if (!isFile(node)) continue;
    const here = windows ? folder : path.dirname(realpathSync(node));
    for (const cli of [path.join(here, "node_modules", "npm", "bin", "npx-cli.js"), path.join(here, "..", "lib", "node_modules", "npm", "bin", "npx-cli.js"), path.join(here, "..", "share", "nodejs", "npm", "bin", "npx-cli.js"), "/usr/share/nodejs/npm/bin/npx-cli.js"]) if (isFile(cli)) return { node, cli };
  }
  return null;
}
const versionOf = (node: string): Promise<string> => new Promise(done => execFile(node, ["--version"], { env: reducedEnvironment(), timeout: 15_000, windowsHide: true }, (e, out) => done(e ? "" : /\d+\.\d+\.\d+/.exec(String(out))?.[0] ?? "")));

/** Ends the program and everything it opened. */
function kill(child: ChildProcess): Promise<void> {
  if (!child.pid) return Promise.resolve();
  if (process.platform !== "win32") { try { process.kill(-child.pid, "SIGKILL"); } catch { /* It had already ended. */ } return Promise.resolve(); }
  const taskkill = path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
  return new Promise(done => execFile(taskkill, ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 15_000 }, () => { child.kill("SIGKILL"); done(); }));
}
/** Also used by the test of the MCP of the Primorion itself, to speak to the real program. */
export function byProgram(file: string, args: readonly string[], env: NodeJS.ProcessEnv, limits: Limits = LIMITS): Talk {
  // An empty folder: what is in the folder of a project never changes how this opens.
  const cwd = mkdtempSync(path.join(tmpdir(), "primorion-mcp-")), windows = process.platform === "win32";
  const child = spawn(file, [...args], { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, detached: !windows, shell: false });
  const waiting = new Map<number, Readonly<{ done: (v: any) => void; refuse: (e: Error) => void }>>();
  let line = "", size = 0, noise = "", over: Fault | null = null, next = 0;
  const fail = (f: Fault) => { over ??= f; for (const w of waiting.values()) w.refuse(over); waiting.clear(); };
  const count = (chunk: Buffer) => { size += chunk.length; if (size > limits.bytes) { fail(new Fault("large")); void kill(child); return false; } return true; };
  child.stdout!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    if (!count(Buffer.from(chunk))) return;
    line += chunk;
    for (let cut = line.indexOf("\n"); cut >= 0; cut = line.indexOf("\n")) {
      const one = line.slice(0, cut).trim(); line = line.slice(cut + 1);
      let m: any; try { m = JSON.parse(one); } catch { if (one) noise = (noise + "\n" + one).slice(-8000); continue; }
      const w = m && typeof m === "object" && !m.method ? waiting.get(m.id) : undefined;
      if (w) { waiting.delete(m.id); if (m.error) w.refuse(new Fault("odd", String(m.error?.message ?? ""))); else w.done(m.result); }
    }
  });
  child.stderr!.on("data", (chunk: Buffer) => { if (count(chunk)) noise = (noise + chunk.toString("utf8")).slice(-8000); });
  child.once("error", e => fail(new Fault((e as NodeJS.ErrnoException).code === "ENOENT" ? "program" : "ended", e.message)));
  // `close`, and not `exit`: what it said last is read first.
  child.once("close", () => fail(new Fault("ended")));
  child.stdin!.on("error", () => { /* `close` tells. */ });
  const send = (m: object) => { if (over) throw over; child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`); };
  return {
    ask: (method, params) => new Promise((done, refuse) => { const id = ++next; waiting.set(id, { done, refuse }); try { send({ id, method, params }); } catch (e) { refuse(e as Error); } }),
    tell: async method => send({ method }),
    end: async () => { await kill(child); for (let i = 0; i < 20; i++) try { rmSync(cwd, { recursive: true, force: true }); return; } catch { await new Promise(r => setTimeout(r, 100)); } },
    said: () => noise,
  };
}
function byAddress(url: URL, headers: Record<string, string>, limits: Limits, signal: AbortSignal): Talk {
  let session = "", size = 0, next = 0, agreed = "";
  const post = (body: object, method = "POST") => new Promise<IncomingMessage>((done, refuse) => {
    const text = method === "POST" ? JSON.stringify({ jsonrpc: "2.0", ...body }) : "";
    const call = (url.protocol === "https:" ? https : http)(url, {
      method, signal, headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Content-Length": Buffer.byteLength(text), ...(session ? { "Mcp-Session-Id": session } : {}), ...(agreed ? { "MCP-Protocol-Version": agreed } : {}), ...headers },
      // A program of this computer signs its own certificate. It is as good as no certificate, so it is accepted only from this computer.
      ...(url.protocol === "https:" && local(url) ? { rejectUnauthorized: false } : {}),
    }, done);
    call.once("error", refuse); call.end(text);
  });
  // An address that sends somewhere else is refused: the key was given to this one.
  const checked = async (body: object) => {
    const r = await post(body), code = r.statusCode ?? 0;
    if (code >= 200 && code < 300) { const s = r.headers["mcp-session-id"]; if (typeof s === "string" && /^[\x21-\x7e]{1,500}$/.test(s)) session = s; return r; }
    r.destroy(); throw new Fault(code === 401 || code === 403 ? "key" : code === 429 || code >= 500 ? "network" : code === 404 && local(url) ? "closed" : "odd", `HTTP ${code}`);
  };
  return {
    ask: async (method, params) => {
      const id = ++next, r = await checked({ id, method, params }), stream = String(r.headers["content-type"] ?? "").includes("text/event-stream");
      let text = "";
      r.setEncoding("utf8");
      const find = (raw: string) => { try { const all = JSON.parse(raw); return (Array.isArray(all) ? all : [all]).find(m => m && m.id === id && !m.method); } catch { return undefined; } };
      const take = (m: any) => { if (m.error) throw new Fault(/unauthor|forbidden|invalid.*(key|token)/i.test(String(m.error.message)) ? "key" : "odd", String(m.error.message ?? "")); if (method === "initialize" && typeof m.result?.protocolVersion === "string" && /^[\d-]{10}$/.test(m.result.protocolVersion)) agreed = m.result.protocolVersion; return m.result; };
      for await (const chunk of r) {
        size += Buffer.byteLength(chunk); if (size > limits.bytes) { r.destroy(); throw new Fault("large"); }
        text += chunk;
        if (stream) for (let cut = /\r?\n\r?\n/.exec(text); cut; cut = /\r?\n\r?\n/.exec(text)) {
          const event = text.slice(0, cut.index); text = text.slice(cut.index + cut[0].length);
          const m = find(event.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n"));
          if (m) { r.destroy(); return take(m); }
        }
      }
      const m = stream ? undefined : find(text);
      if (!m) throw new Fault("odd");
      return take(m);
    },
    tell: async method => { (await checked({ method })).resume(); },
    end: async () => { if (session) try { (await Promise.race([post({}, "DELETE"), new Promise<never>((_, no) => setTimeout(no, 3000).unref())])).resume(); } catch { /* It ends the session by itself. */ } },
    said: () => "",
  };
}

/** What a server says can hold a value of the person, whole or as it goes in an address. */
export function without(text: string, secrets: readonly string[]): string {
  const parts = secrets.flatMap(s => { const inside = /^[a-z+]+:\/\/([^:/@]*):([^@]*)@/i.exec(s); return [s, encodeURIComponent(s), Buffer.from(s).toString("base64"), ...(inside ? [inside[2]!, (() => { try { return decodeURIComponent(inside[2]!); } catch { return ""; } })()] : [])]; });
  return redactSecrets(parts.filter(p => p.length >= 4).sort((a, b) => b.length - a.length).reduce((out, p) => out.split(p).join("[escondido]"), text));
}
/** Why it did not connect, for who does not program: what happened and what to do. */
function explain(m: McpOffer, why: Why, said: string): McpProblem {
  const key = m.fields.find(f => f.secret);
  if (why === "ended" || why === "odd") {
    if (/unauthor|authentication failed|bad auth|invalid.{0,20}(token|key|credential)|401|403/i.test(said)) why = "key";
    else if (/ENOTFOUND|ECONNREFUSED|querySrv|server selection|timed out connecting/i.test(said)) why = m.group === "Banco de dados" ? "database" : "network";
    else if (/EAI_AGAIN|ETIMEDOUT|ENETUNREACH|npm error network|registry/i.test(said)) why = "network";
  }
  const node = m.launch?.transport === "npx" ? m.launch.node : "";
  const said_: Record<Why, readonly [string, string]> = {
    node: ["Falta o Node.js neste computador.", `Instale o Node.js ${node} ou mais novo pelo Diagnóstico, ou em nodejs.org, e tente de novo.`],
    "old-node": ["O Node.js deste computador é antigo para este MCP.", `Atualize para o Node.js ${node} ou mais novo e tente de novo.`],
    program: [`Não encontrei o programa do ${m.name}.`, "Confira se ele está instalado e se a pasta informada é a certa."],
    key: [key ? `O ${m.name} recusou a chave.` : `O ${m.name} não deixou entrar.`, key ? "Copie a chave de novo, inteira, e veja se ela não venceu nem foi apagada." : "Veja na página oficial se a sua conta pode usar este MCP."],
    closed: [`O ${m.name} não respondeu neste computador.`, `Abra o ${m.name}, confira se o MCP está ligado nele e tente de novo.`],
    network: [`O serviço do ${m.name} não respondeu.`, "Confira a sua internet, espere um pouco e tente de novo."],
    database: ["Não consegui chegar no banco de dados.", "Confira o endereço no link e se o banco aceita conexões deste computador (no Atlas, em Network Access)."],
    slow: [`O ${m.name} demorou demais para responder.`, "Na primeira vez ele baixa arquivos e pode demorar. Tente de novo."],
    large: [`O ${m.name} respondeu com informação demais.`, "Parei por segurança. Conte para nós em Ajuda."],
    ended: [`O ${m.name} abriu e fechou antes de conectar.`, "Confira os campos preenchidos e o que ele precisa ter, e tente de novo."],
    odd: [`O ${m.name} respondeu de um jeito que não entendi.`, "Confira os campos preenchidos. Se continuar, conte para nós em Ajuda."],
    cancelled: ["O teste foi interrompido.", "Tente de novo quando quiser."],
  };
  return { what: said_[why][0], todo: said_[why][1] };
}

export type Given = Readonly<{ values: Readonly<Record<string, string>>; secrets: Readonly<Record<string, string>> }>;
/** `launch` replaces the one of the catalogue only in the tests. */
export async function tryMcp(m: McpOffer, given: Given, options: Readonly<{ clock?: () => number; signal?: AbortSignal; limits?: Partial<Limits>; npx?: typeof locateNpx }> = {}): Promise<McpResult> {
  const clock = options.clock ?? Date.now, limits = { ...LIMITS, ...options.limits }, all: Record<string, string> = { ...given.values, ...given.secrets }, hidden = Object.values(given.secrets);
  const clean = (v: unknown, max: number) => without(typeof v === "string" ? v : "", hidden).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]+/g, " ").trim().slice(0, max);
  const stop = new AbortController(); let why: Why = "slow", talk: Talk | null = null, timer: NodeJS.Timeout | undefined;
  const cancel = () => { why = "cancelled"; stop.abort(); };
  const halted = new Promise<never>((_, refuse) => stop.signal.addEventListener("abort", () => refuse(new Fault(why)), { once: true })); halted.catch(() => {});
  try {
    if (!m.launch) throw new Fault("odd");
    if (options.signal?.aborted) throw new Fault("cancelled");
    options.signal?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => stop.abort(), limits.totalMs);
    const by = (where: string) => m.fields.filter(f => f.where === where && all[f.key]).map(f => [f.key, (f.shape ?? "{}").replace("{}", () => all[f.key]!)] as const);
    if (m.launch.transport === "http") {
      const url = new URL(m.launch.url.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(all[k] ?? "")));
      talk = byAddress(url, Object.fromEntries(by("header")), limits, stop.signal);
    } else {
      const env: NodeJS.ProcessEnv = { ...reducedEnvironment(), ...Object.fromEntries(by("env")) }, args = [...m.launch.args, ...by("arg").map(([, v]) => v)];
      if (m.launch.transport === "npx") {
        const found = (options.npx ?? locateNpx)();
        if (!found) throw new Fault("node");
        const has = await versionOf(found.node);
        if (!has) throw new Fault("node");
        if (older(has, m.launch.node)) throw new Fault("old-node");
        const key = Object.keys(env).find(k => k.toUpperCase() === "PATH") ?? "PATH"; env[key] = [path.dirname(found.node), env[key]].filter(Boolean).join(path.delimiter);
        if (stop.signal.aborted) throw new Fault(why);
        talk = byProgram(found.node, [found.cli, "--yes", m.launch.package, ...args], env, limits);
      } else {
        const whole = path.isAbsolute(m.launch.program), name = process.platform === "win32" && !whole && !/\.exe$/i.test(m.launch.program) ? `${m.launch.program}.exe` : m.launch.program, given_ = m.fields.find(f => f.where === "program"), base = given_ && all[given_.key];
        const file = (whole ? [m.launch.program] : base ? [path.join(base, "bin", name), path.join(base, name)] : folders(env).map(f => path.join(f, name))).find(isFile);
        if (!file) throw new Fault("program");
        talk = byProgram(file, args, env, limits);
      }
    }
    const t = talk, work = (async () => {
      const hello = await t.ask("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "Primorion", version: "1" } });
      if (!hello || typeof hello !== "object" || typeof hello.protocolVersion !== "string") throw new Fault("odd");
      await t.tell("notifications/initialized");
      const tools: { name: string; about: string }[] = [];
      for (let page = 0, cursor: unknown; page < 10 && (page === 0 || cursor); page++) {
        const r: any = await t.ask("tools/list", typeof cursor === "string" ? { cursor } : {});
        if (!Array.isArray(r?.tools)) throw new Fault("odd");
        for (const x of r.tools.slice(0, 300 - tools.length)) { const name = clean(x?.name, 100); if (name) tools.push({ name, about: clean(x?.description, 200) }); }
        cursor = r.nextCursor;
      }
      return { ok: true, at: clock(), server: clean(`${hello.serverInfo?.title ?? hello.serverInfo?.name ?? m.name} ${hello.serverInfo?.version ?? ""}`, 100), tools, problem: null };
    })();
    work.catch(() => {});
    return await Promise.race([work, halted]);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "", there = m.launch?.transport === "http" && local(new URL(m.launch.url.replace(/[{}]/g, "")));
    const reason: Why = stop.signal.aborted ? why : e instanceof Fault ? e.why : there ? "closed" : /^E|ENOTFOUND|CERT|UND_/.test(code) ? "network" : "odd";
    return { ok: false, at: clock(), server: "", tools: [], problem: explain(m, reason, `${(e as Error).message} ${talk?.said() ?? ""}`) };
  } finally {
    clearTimeout(timer); options.signal?.removeEventListener("abort", cancel);
    await talk?.end().catch(() => {});
    stop.abort();
  }
}
export const isFolderHere = (at: string): boolean => path.isAbsolute(at) && existsSync(at) && statSync(at).isDirectory();
