/**
 * "Ligar um banco": the person gives the kind, the address, the user and the password, and clicks once. The Primorion writes the
 * connection in the DBFlux as read-only, puts the password in the safe that the DBFlux reads, opens it, lists the tables and proves
 * that a write is refused. If any step fails, everything that was written is taken back.
 *
 * The password lives in one variable of `connect`, for the time of that call. It is not kept, logged, returned or passed as an argument.
 */
import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CatalogError } from "../catalog/registry.ts";
import { load, save, type Linked, type Saved } from "./ajustes.ts";
import { DbfluxClient, firstRun } from "./cliente.ts";
import { MAX_PASSWORD, VaultError, type Vault } from "./cofre.ts";
import { DbfluxError, FORMATS, locate, lockProblem, register, unregister, type Places, type Target } from "./dbflux.ts";
import { recent, type Entry } from "./registro.ts";
import { check, isKind, KINDS, LEFT_OUT, LIMITS, Refused, shape, TOOLS, type Kind } from "./regras.ts";

/** The same shape that the locked file of the Claude Code takes (see contratos.md, "rápida → bancos"). Kept here so that this folder depends on nothing of it. */
export type Bridge = Readonly<{ name: string; command: string; args: readonly string[]; env?: Readonly<Record<string, string>>; tools: readonly string[] }>;
export const BRIDGE_NAME = "primorion-banco";
/** In the place of the id of a conversation that does not exist yet. */
export const NEW = "nova";
const SCRIPT = fileURLToPath(new URL("./stdio.ts", import.meta.url));

export type Shown = Linked & Readonly<{ /** `pronto`: as the Primorion left it. `mudou`: the second lock is not the same, and no AI reads it until fixed. */ state: "pronto" | "mudou"; why: string; chats: number }>;
export type Board = Readonly<{
  dbflux: Readonly<{ found: boolean; known: readonly string[] }>;
  kinds: readonly Readonly<{ id: Kind; name: string; port: number; file: boolean }>[];
  leftOut: typeof LEFT_OUT; limits: Readonly<{ rows: number; seconds: number }>;
  connections: readonly Shown[]; log: readonly Entry[];
  /** Which AI consults, and whether this computer already proved that it reaches only the database. */ ai: Readonly<{ ai: string; proven: boolean | null; why: string }>;
}>;
export type Proof = Readonly<{ tables: number; writeRefused: true }>;

const bad = (message: string): never => { throw new CatalogError("invalid", message); };
const line = (value: unknown, label: string, max: number, optional = false): string => {
  if (optional && (value === undefined || value === null || value === "")) return "";
  if (typeof value !== "string" || !value.trim()) return bad(`Falta preencher: ${label}.`);
  const text = value.trim();
  return text.length > max || /[\u0000-\u001f\u007f]/.test(text) ? bad(`${label}: texto longo demais ou com caractere estranho.`) : text;
};

export class Bancos {
  private readonly folder: string;
  private readonly vault: Vault;
  private readonly clock: () => number;
  private readonly places: () => Places;
  private readonly env: NodeJS.ProcessEnv;
  private busy: Promise<unknown> = Promise.resolve();
  /** Set by the server. Before the first database: the proof, on this computer, that the AI with a bridge reaches only the bridge. Without it passing, nothing is connected. */
  gate: Readonly<{ prover: (signal?: AbortSignal) => Promise<Readonly<{ ok: boolean; why: string }>>; ready: () => Readonly<{ ai: string; proven: boolean | null; why: string }> }> | null = null;
  constructor(options: Readonly<{ folder: string; vault: Vault; clock?: () => number; places?: () => Places; env?: NodeJS.ProcessEnv }>) {
    this.folder = options.folder; this.vault = options.vault; this.clock = options.clock ?? Date.now; this.env = options.env ?? process.env; this.places = options.places ?? (() => locate(this.env));
  }
  /** One change at a time: two clicks never write the DBFlux together. */
  private alone<T>(work: () => Promise<T>): Promise<T> { const next = this.busy.then(work, work); this.busy = next.catch(() => {}); return next; }
  private saved(): Saved { return load(this.folder); }
  private one(id: string): Linked { return this.saved().connections.find(c => c.id === id) ?? (() => { throw new CatalogError("not-found", "Este banco não está mais ligado."); })(); }

  state(): Board {
    const places = this.places(), saved = this.saved();
    return {
      dbflux: { found: !!places.exe, known: FORMATS.map(f => f.dbflux) },
      kinds: (Object.keys(KINDS) as Kind[]).map(id => ({ id, name: KINDS[id].name, port: KINDS[id].port, file: KINDS[id].file })),
      leftOut: LEFT_OUT, limits: { rows: LIMITS.maxRows, seconds: LIMITS.callMs / 1000 },
      connections: saved.connections.map(c => { const why = lockProblem(places.db, c.id, c); return { ...c, state: why ? "mudou" as const : "pronto" as const, why: why ?? "", chats: Object.entries(saved.chats).filter(([k, v]) => v === c.id && k !== NEW).length }; }),
      log: recent(this.folder, { limit: 30 }),
      ai: this.gate?.ready() ?? { ai: "", proven: null, why: "" },
    };
  }

  /** Opens the connection through the DBFlux, counts the tables, and proves that a write is refused, with a write that could not happen even if it were not: the table does not exist. */
  private async prove(linked: Linked, places: Places): Promise<Proof> {
    const client = new DbfluxClient(places.exe!, this.env, places.pre);
    try {
      const opened = await client.call("connect", { connection_id: linked.id }, LIMITS.callMs);
      if (opened.isError) { if (/requires secure connection|does not (have|support) (this capability|ssl|tls)|server does not support (ssl|tls)|ssl.*(not supported|unsupported|off)|(not supported|unsupported).*(ssl|tls)/i.test(first(opened.text))) throw new NoSsl(); throw new CatalogError("conflict", `O DBFlux não conseguiu abrir o banco. ${hint(opened.text)}`); }
      // The same question that the bridge will make, checked by the same rules.
      const asked = check("list_tables", {}, { kind: linked.kind, connection: linked.id, mask: true, ...(linked.database ? { database: linked.database } : {}) });
      const listed = asked.send ? await client.call(asked.send.tool, asked.send.args, LIMITS.callMs) : await client.call(asked.tool, asked.args, LIMITS.callMs);
      if (listed.isError) throw new CatalogError("conflict", "O banco abriu, mas não deu para listar as tabelas. O usuário informado pode não ter permissão de leitura.");
      const tables = shape(asked, listed.text, { kind: linked.kind, connection: linked.id, mask: true, name: linked.name }).rows ?? 0;
      const write = await client.call("insert_record", { connection_id: linked.id, table: "primorion_prova_de_so_leitura", records: [{ id: 0 }] }, LIMITS.callMs);
      if (!write.isError || write.code !== "connection_read_only") throw new CatalogError("conflict", "O DBFlux não recusou a gravação do jeito esperado. Por segurança, o banco não foi ligado.");
      return { tables, writeRefused: true };
    } catch (error) {
      if (error instanceof CatalogError) throw error;
      if (error instanceof Refused) throw new CatalogError("conflict", linked.database ? "O DBFlux respondeu ao teste de um jeito inesperado." : "Para MySQL e MariaDB, diga o nome do banco de dados.");
      throw new CatalogError("conflict", error instanceof Error && /demorou/.test(error.message) ? "O banco não respondeu a tempo. Confira o endereço e a porta." : "O DBFlux não respondeu ao teste.");
    } finally { client.close(); }
  }

  connect(input: Record<string, unknown>, gone?: AbortSignal): Promise<Board & Readonly<{ made: Readonly<{ id: string; name: string; tables: number; copy: string; secure: boolean }> }>> {
    return this.alone(async () => {
      const kind = isKind(input.kind) ? input.kind : bad("Escolha o tipo do banco."), about = KINDS[kind];
      // The password: read here, used below, and never copied to anything that lasts.
      const password = about.file ? "" : typeof input.password === "string" && input.password.length >= 1 && input.password.length <= MAX_PASSWORD ? input.password : bad(`Falta a senha (até ${MAX_PASSWORD} letras).`);
      const scrub = (text: string) => password ? text.split(password).join("(senha)") : text;
      let target: Target;
      if (about.file) {
        const file = line(input.file, "o arquivo do banco", 1000);
        if (!path.isAbsolute(file)) bad("Diga o caminho inteiro do arquivo, começando pela unidade ou pela raiz.");
        if (!existsSync(file) || !statSync(file).isFile()) bad("Não achei esse arquivo.");
        target = { kind, name: line(input.name, "o nome", 60, true) || path.basename(file).replace(/\.[^.]+$/, "").slice(0, 60) || "Banco", host: "", port: 0, database: "", user: "", file, secure: true };
      } else {
        const host = line(input.host, "o endereço", 253);
        if (!/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host) && !/^[0-9A-Fa-f:]+$/.test(host)) bad("O endereço precisa ser um nome de servidor ou um número de IP, sem “http://” e sem a porta.");
        const port = input.port === undefined || input.port === null || input.port === "" ? about.port : Number(input.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) bad("A porta precisa ser um número de 1 a 65535.");
        const database = line(input.database, "o nome do banco de dados", 128), user = line(input.user, "o usuário", 128);
        target = { kind, name: line(input.name, "o nome", 60, true) || (database || host).slice(0, 60), host, port, database, user, file: "", secure: true };
      }
      if (password && [target.name, target.host, target.database, target.user].includes(password)) bad("A senha não pode ser igual ao nome, ao endereço, ao banco ou ao usuário.");
      const before = this.saved();
      if (before.connections.some(c => c.name === target.name)) throw new CatalogError("conflict", `Já existe um banco ligado com o nome “${target.name}”. Escolha outro nome.`);
      if (before.connections.length >= 30) bad("Há bancos ligados demais. Desligue algum antes.");
      const places = this.places();
      if (!places.exe) throw new CatalogError("conflict", "O DBFlux não foi encontrado neste computador. Instale o DBFlux e clique de novo.", [], { needsDbflux: true });
      // Nothing is written before this: a database that no AI could consult safely is not connected at all.
      if (this.gate) { const verdict = await this.gate.prover(gone); if (!verdict.ok) throw new CatalogError("conflict", `Não dá para ligar um banco neste computador agora. ${verdict.why} Nada foi gravado.`, [], { proof: false }); }
      if (!existsSync(places.db)) await firstRun(places.exe, this.env, places.pre);
      const id = randomUUID();
      const attempt = async (target: Target): Promise<Readonly<{ linked: Linked; proof: Proof; copy: string }>> => {
        const linked: Linked = { ...target, id, mask: true, createdAt: this.clock(), tested: null };
        let copy: string;
        try { copy = register(places.db, id, target, this.clock); } catch (error) { throw new CatalogError("conflict", error instanceof DbfluxError ? error.message : "Não consegui gravar no DBFlux. Nada foi mudado."); }
        try {
          if (password) await this.vault.keep(id, password);
          return { linked, proof: await this.prove(linked, places), copy };
        } catch (error) {
          try { unregister(places.db, id, this.clock); } catch { /* the lock check refuses it anyway */ }
          if (password) await this.vault.forget(id).catch(() => {});
          throw error;
        }
      };
      try {
        let done;
        try { done = await attempt(target); }
        catch (error) {
          // The first try asks for an encrypted connection. A server without one refuses: it is tried once more without, and the person is told.
          if (!(error instanceof NoSsl) || about.file) throw error;
          done = await attempt({ ...target, secure: false });
        }
        const { linked, proof, copy } = done, open = linked.secure ? "" : " Atenção: este servidor não oferece conexão cifrada (SSL). A senha e os dados passam abertos pela rede até ele.";
        save(this.folder, { ...before, connections: [...before.connections, { ...linked, tested: { at: this.clock(), ok: true, detail: `${proof.tables} tabelas à vista. Gravar foi recusado.${open}` } }] });
        return { ...this.state(), made: { id, name: target.name, tables: proof.tables, copy, secure: linked.secure } };
      } catch (error) {
        if (error instanceof CatalogError) throw new CatalogError(error.code, `${scrub(error.message)} Nada ficou ligado.`, [], error.extra);
        if (error instanceof VaultError) throw new CatalogError("conflict", `${error.message} Nada ficou ligado.`);
        throw new CatalogError("conflict", "Não deu certo, e nada ficou ligado.");
      }
    });
  }

  test(id: string): Promise<Board & Readonly<{ tested: Readonly<{ ok: boolean; detail: string }> }>> {
    return this.alone(async () => {
      const linked = this.one(id), places = this.places();
      let tested: { ok: boolean; detail: string };
      const loose = lockProblem(places.db, linked.id, linked);
      if (!places.exe) tested = { ok: false, detail: "O DBFlux não foi encontrado neste computador." };
      else if (loose) tested = { ok: false, detail: loose };
      else try { const proof = await this.prove(linked, places); tested = { ok: true, detail: `${proof.tables} tabelas à vista. Gravar foi recusado.` }; } catch (error) { tested = { ok: false, detail: error instanceof CatalogError ? error.message : "O teste não terminou." }; }
      const saved = this.saved();
      save(this.folder, { ...saved, connections: saved.connections.map(c => c.id === id ? { ...c, tested: { at: this.clock(), ...tested } } : c) });
      return { ...this.state(), tested };
    });
  }

  /** Writes again, exactly as it was, what the Primorion had put in the DBFlux. The password stays where it is. */
  repair(id: string): Promise<Board> {
    return this.alone(async () => {
      const linked = this.one(id), places = this.places();
      try { register(places.db, id, linked, this.clock); } catch (error) { throw new CatalogError("conflict", error instanceof DbfluxError ? error.message : "Não consegui gravar no DBFlux. Nada foi mudado."); }
      return this.state();
    });
  }

  /** Takes the connection, the permission and the password. The conversations that used it are left with no database. */
  remove(id: string): Promise<Board & Readonly<{ left: readonly string[] }>> {
    return this.alone(async () => {
      const linked = this.one(id), places = this.places(), left: string[] = [];
      if (existsSync(places.db)) try { unregister(places.db, id, this.clock); } catch (error) { left.push(error instanceof DbfluxError ? error.message : "Não consegui tirar a conexão do DBFlux."); }
      if (!KINDS[linked.kind].file) try { await this.vault.forget(id); } catch (error) { left.push(error instanceof VaultError ? error.message : "Não consegui tirar a senha do cofre."); }
      // With something left behind it stays in the list, so that the person can try again. An AI no longer reaches it: the lock check refuses.
      if (!left.length) { const saved = this.saved(); save(this.folder, { ...saved, connections: saved.connections.filter(c => c.id !== id), chats: Object.fromEntries(Object.entries(saved.chats).filter(([, v]) => v !== id)) }); }
      return { ...this.state(), left };
    });
  }

  mask(id: string, on: boolean): Board {
    this.one(id); const saved = this.saved();
    save(this.folder, { ...saved, connections: saved.connections.map(c => c.id === id ? { ...c, mask: on } : c) });
    return this.state();
  }

  /** A proof that passed counts for 30 days. One that failed is tried again after an hour: the person may have updated the AI. */
  proof(stamp: string): Readonly<{ ok: boolean; why: string }> | null { const p = this.saved().proofs?.[stamp]; return p && this.clock() - p.at < (p.ok ? 30 * 86_400_000 : 3_600_000) ? { ok: p.ok, why: p.why } : null; }
  setProof(stamp: string, verdict: Readonly<{ ok: boolean; why: string }>): void { const saved = this.saved(); save(this.folder, { ...saved, proofs: { ...saved.proofs, [stamp]: { ...verdict, at: this.clock() } } }); }

  /** Which database a conversation uses. `null` takes it. */
  choose(chat: string, id: string | null): Readonly<{ chosen: string | null }> {
    if (!/^[\w-]{1,80}$/.test(chat)) bad("Conversa inválida.");
    const saved = this.saved(), { [chat]: _, ...others } = saved.chats;
    if (id !== null) this.one(id);
    save(this.folder, { ...saved, chats: id === null ? others : { ...others, [chat]: id } });
    return { chosen: id };
  }
  /** A conversation that was just born takes the database chosen while it had no id yet (kept under `nova`), once. */
  adopt(chat: string): void { const saved = this.saved(), waiting = saved.chats[NEW]; if (!waiting || chat === NEW || saved.chats[chat]) return; const { [NEW]: _, ...others } = saved.chats; save(this.folder, { ...saved, chats: { ...others, [chat]: waiting } }); }
  chosen(chat: string): Linked | null { const saved = this.saved(), id = saved.chats[chat]; return saved.connections.find(c => c.id === id) ?? null; }
  /** What the conversation screen needs: the databases to choose from and the one of this conversation. Cheap: no file of the DBFlux is opened. */
  forChat(chat: string): Readonly<{ chosen: string | null; connections: readonly Readonly<{ id: string; name: string; kind: string }>[] }> {
    const saved = this.saved();
    return { chosen: saved.chats[chat] && saved.connections.some(c => c.id === saved.chats[chat]) ? saved.chats[chat]! : null, connections: saved.connections.map(c => ({ id: c.id, name: c.name, kind: KINDS[c.kind].name })) };
  }
  log(filter: Readonly<{ chat?: string; connection?: string; limit?: number }>): readonly Entry[] { return recent(this.folder, filter); }

  /**
   * The bridge of one conversation, for one answer, or `null` when the conversation has no database. Nothing here is a secret:
   * the folder of data, the id of the connection and the id of the conversation.
   */
  bridgeOf(chat: string, node: string = process.execPath): Bridge | null {
    const linked = chat === NEW ? null : this.chosen(chat); if (!linked) return null;
    // Where the DBFlux is goes written down: the program of the AI may give its helpers fewer variables than the Primorion has.
    const places = this.places(), found = places.exe && !places.pre?.length ? [`--dbflux=${places.exe}`, `--arquivo-do-dbflux=${places.db}`] : [];
    return { name: BRIDGE_NAME, command: node, args: ["--disable-warning=ExperimentalWarning", SCRIPT, `--dados=${path.resolve(this.folder)}`, `--conexao=${linked.id}`, `--conversa=${chat}`, ...found], tools: [...TOOLS] };
  }
}
/** A short hint from the words of the DBFlux, without repeating them: they may quote what was typed. */
const first = (text: string) => text.split("\n")[0] ?? "";
class NoSsl extends CatalogError { constructor() { super("conflict", "O DBFlux não conseguiu abrir o banco. O servidor não aceitou a conexão cifrada (SSL)."); } }
function hint(whole: string): string {
  // Only the first line is the cause. The rest is a list of usual causes, the same for every failure.
  const text = first(whole);
  if (/ssl|tls|certificate|secure connection/i.test(text)) return "O servidor e o DBFlux não se entenderam sobre a conexão cifrada (SSL).";
  if (/password|authentication|access denied|login failed/i.test(text)) return "O usuário ou a senha não foram aceitos.";
  if (/keyring|secret service|locked/i.test(text)) return "O DBFlux não conseguiu ler a senha no cofre do sistema.";
  if (/refused|timed? ?out|unreachable|resolve|dns|no such host|connect/i.test(text)) return "Não deu para chegar ao servidor. Confira o endereço e a porta.";
  if (/does not exist|unknown database|not found|no such file/i.test(text)) return "O banco de dados informado não existe nesse servidor.";
  return "Confira o endereço, o usuário e a senha.";
}
