/** The MCPs of the catalogue with what this computer has of each one. Everything a screen can ask goes through here, and no secret comes out. */
import { createHash } from "node:crypto";
import { mcpCommand, mcpFault, mcpOffer, MCPS, type McpLaunch, type McpOffer, type McpReady, type McpResult } from "../../catalog/mcps.ts";
import { isFolderHere, tryMcp } from "./connect.ts";
import { McpVault, SecretError } from "./secrets.ts";

export class McpError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export type OwnMcp = Readonly<{ id: string; name: string; transport: "stdio" | "http"; target: string }>;
const ownKey = (id: string) => `meu-${createHash("sha256").update(id).digest("hex").slice(0, 24)}`;
/** How to open what is written in one line, as in the other programs. No shell: each part goes as it is. A sentence when it cannot be opened from here. */
export function launchOf(m: OwnMcp): McpLaunch | string {
  if (/•••/.test(m.target)) return "Este MCP usa uma chave que está escondida no outro programa, e o Primorion não lê chaves de outros programas. Instale o mesmo pela Loja, ou em “Adicionar outro”, para testar aqui.";
  if (m.transport === "http") { try { const u = new URL(m.target); if (u.protocol !== "https:" && !(u.protocol === "http:" && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(u.hostname))) return "O endereço precisa começar com https."; return { transport: "http", url: m.target.replace(/[{}]/g, "") }; } catch { return "O endereço deste MCP não está certo. Abra em “Editar” e confira."; } }
  let parts = [...m.target.matchAll(/"([^"]*)"|(\S+)/g)].map(p => p[1] ?? p[2]!);
  // On Windows others write “cmd /c npx”: the shell is not needed here.
  if (/^cmd(\.exe)?$/i.test(parts[0] ?? "") && /^\/c$/i.test(parts[1] ?? "")) parts = parts.slice(2);
  const [program, ...args] = parts; if (!program) return "Este MCP não diz o que abrir. Abra em “Editar” e confira.";
  if (/(^|[\\/])npx(\.cmd|\.exe)?$/i.test(program)) { const rest = args.filter(a => a !== "-y" && a !== "--yes"), [name, ...more] = rest; return name && !name.startsWith("-") ? { transport: "npx", package: name, args: more, node: "18" } : "Não reconheci o que este MCP baixa. Abra em “Editar” e confira."; }
  return { transport: "program", program, args };
}
const stopped = () => new McpError(409, "A conexão foi interrompida.");
export class McpConnections {
  private readonly vault: McpVault;
  private readonly offers: readonly McpOffer[];
  private readonly test: typeof tryMcp;
  private readonly clock: () => number;
  private readonly paused: () => boolean;
  private readonly going = new Map<string, AbortController>();
  private readonly ending = new Set<Promise<unknown>>();
  constructor(options: Readonly<{ vault: McpVault; clock: () => number; paused: () => boolean; offers?: readonly McpOffer[]; test?: typeof tryMcp }>) {
    this.vault = options.vault; this.clock = options.clock; this.paused = options.paused; this.offers = options.offers ?? MCPS; this.test = options.test ?? tryMcp;
  }
  private offer(id: string): McpOffer & { launch: NonNullable<McpOffer["launch"]> } {
    const m = this.offers.find(o => o.id === id) ?? (this.offers === MCPS ? mcpOffer(id) : undefined);
    if (!m) throw new McpError(404, "MCP não encontrado.");
    if (!m.launch) throw new McpError(409, m.why ?? "Ainda não dá para conectar por aqui.");
    return m as ReturnType<McpConnections["offer"]>;
  }
  private seen(m: McpOffer): McpReady { const k = this.vault.about(m.id); return { ...m, command: mcpCommand(m), saved: !!k, values: k?.values ?? {}, kept: k?.keys ?? [], result: k?.result ?? null }; }
  list(): readonly McpReady[] { return this.offers.map(m => this.seen(m)); }

  /** Keeps what was filled in and tests. A secret left empty stays the one that was here. */
  async connect(id: string, input: unknown): Promise<McpReady> {
    const m = this.offer(id), typed = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
    this.free(id);
    const had = this.vault.about(id), given = m.fields.map(f => [f, typeof typed[f.key] === "string" ? (typed[f.key] as string).trim() : ""] as const);
    const faults = given.flatMap(([f, v]) => mcpFault(f, v, f.secret && !!had?.keys.includes(f.key)) || (f.folder && v && !isFolderHere(v) ? `${f.label}: não encontrei esta pasta.` : "") || []);
    if (faults.length) throw new McpError(400, faults[0]!);
    const abort = this.start(id);
    try {
      const old = given.some(([f, v]) => f.secret && !v && had?.keys.includes(f.key)) ? await this.opened(() => this.vault.secrets(id)) : {};
      const secrets = Object.fromEntries(given.flatMap(([f, v]) => f.secret && (v || old[f.key]) ? [[f.key, v || old[f.key]!]] : [])), values = Object.fromEntries(given.flatMap(([f, v]) => !f.secret && v ? [[f.key, v]] : []));
      if (abort.signal.aborted) throw stopped();
      await this.opened(() => this.vault.keep(id, values, secrets));
      return await this.run(m, values, secrets, abort);
    } finally { this.end(id); }
  }
  async again(id: string): Promise<McpReady> {
    const m = this.offer(id), k = this.vault.about(id);
    if (!k) throw new McpError(409, "Preencha e conecte primeiro.");
    this.free(id); const abort = this.start(id);
    try { return await this.run(m, k.values, await this.opened(() => this.vault.secrets(id)), abort); } finally { this.end(id); }
  }
  /** The ones that the person installed from another program, or wrote. Only after a click: it opens, says what it can do and closes. */
  own(mcps: readonly OwnMcp[]): Readonly<Record<string, McpResult>> { return Object.fromEntries(mcps.flatMap(m => { const r = this.vault.about(ownKey(m.id))?.result; return r ? [[m.id, r]] : []; })); }
  async tryOwn(mcp: OwnMcp): Promise<McpResult> {
    const id = ownKey(mcp.id), launch = launchOf(mcp);
    if (typeof launch === "string") throw new McpError(409, launch);
    this.free(id); const abort = this.start(id);
    try {
      const result = await this.test({ id, name: mcp.name, summary: "", about: "", group: "Código", maker: "", official: false, site: "", launch, needs: [], fields: [], can: [], risk: "" }, { values: {}, secrets: {} }, { clock: this.clock, signal: abort.signal });
      if (abort.signal.aborted) throw stopped();
      await this.vault.keep(id, {}, {}); this.vault.tell(id, result); return result;
    } finally { this.end(id); }
  }
  forgetOwn(id: string): void { this.vault.forget(ownKey(id)); }
  async disconnect(id: string): Promise<McpReady> {
    const m = this.offers.find(o => o.id === id);
    if (!m) throw new McpError(404, "MCP não encontrado.");
    this.going.get(id)?.abort();
    await Promise.all(this.ending);
    this.vault.forget(id);
    return this.seen(m);
  }
  /** Everything that is open ends with the program and with “Parar os agentes”. */
  async stop(): Promise<void> { for (const a of this.going.values()) a.abort(); await Promise.all(this.ending); }

  private free(id: string): void {
    if (this.paused()) throw new McpError(409, "Tudo está parado. Clique em “Voltar a trabalhar” antes de conectar.");
    if (this.going.has(id)) throw new McpError(409, "Este MCP já está sendo testado. Espere terminar.");
  }
  private async opened<T>(work: () => Promise<T>): Promise<T> { try { return await work(); } catch (e) { throw e instanceof SecretError ? new McpError(409, e.message) : e; } }
  /** Taken from the first moment, also while a key is being sealed: who disconnects waits for this and only then erases. */
  private start(id: string): AbortController {
    const abort = new AbortController(); this.going.set(id, abort);
    const all = new Promise<void>(done => abort.signal.addEventListener("fim", () => done(), { once: true })); this.ending.add(all); void all.then(() => this.ending.delete(all));
    return abort;
  }
  private end(id: string): void { const abort = this.going.get(id); this.going.delete(id); abort?.signal.dispatchEvent(new Event("fim")); }
  private async run(m: McpOffer, values: Record<string, string>, secrets: Record<string, string>, abort: AbortController): Promise<McpReady> {
    if (abort.signal.aborted) throw stopped();
    const result = await this.test(m, { values, secrets }, { clock: this.clock, signal: abort.signal });
    if (!abort.signal.aborted) this.vault.tell(m.id, result);
    return { ...this.seen(m), result };
  }
}
