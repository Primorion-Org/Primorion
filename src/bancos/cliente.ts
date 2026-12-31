/**
 * Speaks to `dbflux mcp` as a program of its own: one JSON-RPC message per line. Only the bridge and the test of a connection use this;
 * no AI ever gets this channel. Each call has a time limit, and one that passes it ends the program: nothing is left half done.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { CLIENT } from "./dbflux.ts";

export type Said = Readonly<{ text: string; isError: boolean; /** The reason of a refusal of the DBFlux, in its own word, such as `connection_read_only`. */ code?: string }>;
export class ClientError extends Error {}
/** What the DBFlux needs of the variables of the system, and nothing else that the Primorion or an AI may have there. */
const KEEP = /^(MENTIRA_[A-Z]+|HOME|PATH|USERPROFILE|USERNAME|USERDOMAIN|APPDATA|LOCALAPPDATA|ProgramData|SystemRoot|SystemDrive|windir|TEMP|TMP|LANG|LC_ALL|TZ|XDG_DATA_HOME|XDG_CONFIG_HOME|XDG_RUNTIME_DIR|XDG_CACHE_HOME|DBUS_SESSION_BUS_ADDRESS)$/i;
export const dbfluxEnvironment = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([k]) => KEEP.test(k)));

export class DbfluxClient {
  private child: ChildProcessWithoutNullStreams | null = null;
  private rest = "";
  private next = 0;
  private readonly waiting = new Map<number, (message: any) => void>();
  private dead = "";
  private errors = "";
  private readonly exe: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly pre: readonly string[];
  constructor(exe: string, env: NodeJS.ProcessEnv = process.env, pre: readonly string[] = []) { this.exe = exe; this.env = dbfluxEnvironment(env); this.pre = pre; }

  private start(): void {
    const child = spawn(this.exe, [...this.pre, "mcp", "--client-id", CLIENT], { env: this.env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    const end = (why: string) => { if (this.dead) return; this.dead = why; for (const done of this.waiting.values()) done(null); this.waiting.clear(); };
    child.on("error", () => end("O DBFlux não abriu."));
    child.on("close", () => end(/not registered as a trusted client/i.test(this.errors) ? "O DBFlux não reconhece o Primorion." : "O DBFlux fechou."));
    child.stdin.on("error", () => { /* the close tells */ });
    child.stderr.on("data", (d: Buffer) => { if (this.errors.length < 4000) this.errors += d.toString("utf8"); });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.rest += chunk;
      if (this.rest.length > 32_000_000) { this.rest = ""; return void this.close("O DBFlux respondeu mais do que cabe."); }
      for (let cut = this.rest.indexOf("\n"); cut >= 0; cut = this.rest.indexOf("\n")) {
        const line = this.rest.slice(0, cut).trim(); this.rest = this.rest.slice(cut + 1);
        if (!line) continue;
        try { const m = JSON.parse(line); if (typeof m?.id === "number") { const done = this.waiting.get(m.id); this.waiting.delete(m.id); done?.(m); } } catch { /* not an answer */ }
      }
    });
  }
  private request(method: string, params: object, timeoutMs: number): Promise<any> {
    return new Promise((done, refuse) => {
      if (this.dead || !this.child) return refuse(new ClientError(this.dead || "O DBFlux não está aberto."));
      const id = ++this.next;
      const timer = setTimeout(() => { this.waiting.delete(id); this.close("O DBFlux demorou demais para responder."); refuse(new ClientError("O DBFlux demorou demais para responder. A consulta foi interrompida.")); }, timeoutMs);
      this.waiting.set(id, m => { clearTimeout(timer); if (m === null) refuse(new ClientError(this.dead || "O DBFlux fechou.")); else done(m); });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }
  /** Opens the program and says hello. Twice is once. */
  async open(timeoutMs = 20_000): Promise<void> {
    if (this.child) return;
    this.start();
    const hello = await this.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "primorion", version: "1" } }, timeoutMs);
    if (hello.error) { this.close("O DBFlux não aceitou a conversa."); throw new ClientError("O DBFlux não aceitou a conversa."); }
    this.child!.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  }
  async call(tool: string, args: object, timeoutMs: number): Promise<Said> {
    await this.open();
    const m = await this.request("tools/call", { name: tool, arguments: args }, timeoutMs);
    if (m.error) return { text: String(m.error.message ?? "erro").slice(0, 4000), isError: true, ...(typeof m.error.data?.code === "string" ? { code: m.error.data.code.slice(0, 80) } : {}) };
    const text = Array.isArray(m.result?.content) ? m.result.content.filter((c: any) => c?.type === "text" && typeof c.text === "string").map((c: any) => c.text).join("\n") : "";
    return { text, isError: m.result?.isError === true };
  }
  close(why = "Fechado."): void {
    this.dead ||= why;
    const child = this.child; if (!child) return;
    try { child.stdin.end(); } catch { /* gone */ }
    try { child.kill(); } catch { /* gone */ }
    for (const done of this.waiting.values()) done(null); this.waiting.clear();
  }
}

/** Makes the DBFlux create its file of data when it never ran: it does so at the start of `mcp`, before refusing a name it does not know. */
export function firstRun(exe: string, env: NodeJS.ProcessEnv = process.env, pre: readonly string[] = []): Promise<void> {
  return new Promise(done => {
    const child = spawn(exe, [...pre, "mcp", "--client-id", `${CLIENT}-primeira-vez`], { env: dbfluxEnvironment(env), windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
    const timer = setTimeout(() => child.kill(), 20_000);
    child.on("error", () => { clearTimeout(timer); done(); });
    child.on("close", () => { clearTimeout(timer); done(); });
    child.stdin.on("error", () => { /* it ends by itself */ });
    child.stdin.end();
  });
}
