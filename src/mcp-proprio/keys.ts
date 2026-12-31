/**
 * The keys of the other AIs of the person: one per connection. Only the digest of the secret is kept, so nothing read from the
 * file of data opens the door. What each one asked is written down and never erased. The limit per hour lives in memory.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Level } from "./tools.ts";

export type Client = "claude-app" | "claude-code" | "codex" | "outra";
export const CLIENTS: readonly Client[] = ["claude-app", "claude-code", "codex", "outra"];
/** What the Primorion wrote in a file of another program, to take it away later. Never the key. */
export type Wrote = Readonly<{ file: string; copy: string | null; at: number }>;
export type McpKey = Readonly<{
  id: string; name: string; client: Client; on: boolean; mayStart: boolean;
  /** Empty: every project. */
  projects: readonly string[]; perHour: number; wrote: Wrote | null; createdAt: number; lastAt: number | null;
}>;
export type LogLine = Readonly<{ id: number; keyId: string; tool: string; summary: string; outcome: string; at: number }>;
export class KeyError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

const HOUR = 3_600_000;
/** Reading is cheap, but an AI lost in a loop must stop somewhere. */
export const READS_PER_HOUR = 600;
const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");
const row = (r: Record<string, unknown>): McpKey => ({
  id: String(r.id), name: String(r.name), client: r.client as Client, on: Number(r.active) === 1, mayStart: Number(r.may_start) === 1,
  projects: String(r.projects).split(",").filter(Boolean), perHour: Number(r.per_hour), wrote: r.wrote ? JSON.parse(String(r.wrote)) as Wrote : null,
  createdAt: Number(r.created_at), lastAt: r.last_at === null ? null : Number(r.last_at),
});

export class McpKeys {
  private readonly db: DatabaseSync;
  private readonly clock: () => number;
  /** When each one that counts was asked, by key. */
  private readonly asked = new Map<string, { reads: number[]; writes: number[] }>();
  /** The last thing read by each key, so that following an execution does not fill the record. */
  private readonly lastRead = new Map<string, Readonly<{ what: string; at: number }>>();
  constructor(db: DatabaseSync, clock: () => number) { this.db = db; this.clock = clock; }

  list(): McpKey[] { return this.db.prepare("SELECT * FROM mcp_keys WHERE removed_at IS NULL ORDER BY created_at DESC, id").all().map(row); }
  get(id: string): McpKey {
    const r = this.db.prepare("SELECT * FROM mcp_keys WHERE id=? AND removed_at IS NULL").get(id);
    return r ? row(r) : (() => { throw new KeyError(404, "Esta conexão não existe mais."); })();
  }
  /** The secret leaves here once, and is not kept. */
  create(name: string, client: Client): Readonly<{ key: McpKey; secret: string }> {
    const id = randomBytes(5).toString("hex"), secret = `pmcp_${id}_${randomBytes(24).toString("base64url")}`;
    this.db.prepare("INSERT INTO mcp_keys (id, name, client, hash, created_at) VALUES (?,?,?,?,?)").run(id, name, client, digest(secret), this.clock());
    return { key: this.get(id), secret };
  }
  change(id: string, to: Readonly<{ on?: boolean; mayStart?: boolean; perHour?: number; projects?: readonly string[]; wrote?: Wrote | null }>): McpKey {
    const now = this.get(id);
    this.db.prepare("UPDATE mcp_keys SET active=?, may_start=?, per_hour=?, projects=?, wrote=? WHERE id=?").run(
      (to.on ?? now.on) ? 1 : 0, (to.mayStart ?? now.mayStart) ? 1 : 0, to.perHour ?? now.perHour, (to.projects ?? now.projects).join(","),
      to.wrote === undefined ? (now.wrote ? JSON.stringify(now.wrote) : "") : to.wrote ? JSON.stringify(to.wrote) : "", id);
    return this.get(id);
  }
  /** It leaves the screen and never opens again. What it asked stays written. */
  remove(id: string): void { this.get(id); this.db.prepare("UPDATE mcp_keys SET active=0, may_start=0, removed_at=? WHERE id=?").run(this.clock(), id); this.asked.delete(id); }

  /** Who is asking, by `Authorization: Bearer pmcp_<id>_<secret>`. The same answer for a key that never existed, was removed or is wrong. */
  enter(authorization: string | undefined): McpKey {
    const refuse = (): never => { throw new KeyError(401, "Esta conexão não é reconhecida pelo Primorion. Peça à pessoa para conectar de novo em Configurações, Conexões."); };
    const found = /^Bearer (pmcp_([0-9a-f]{10})_[\w-]{20,80})$/.exec(authorization ?? "");
    if (!found) return refuse();
    const r = this.db.prepare("SELECT * FROM mcp_keys WHERE id=? AND removed_at IS NULL").get(found[2]!);
    const have = Buffer.from(String(r?.hash ?? "0".repeat(64)), "hex"), given = Buffer.from(digest(found[1]!), "hex");
    if (!timingSafeEqual(have, given) || !r) return refuse();
    const key = row(r);
    if (!key.on) throw new KeyError(403, "A pessoa desligou esta conexão no Primorion. Só ela liga de novo, em Configurações, Conexões.");
    return key;
  }
  /** Counts one more, or refuses when the hour is full. Reading has its own, larger, count. */
  spend(key: McpKey, level: Level): void {
    const now = this.clock(), mine = this.asked.get(key.id) ?? { reads: [], writes: [] };
    this.asked.set(key.id, mine);
    const list = level === "le" ? mine.reads : mine.writes, limit = level === "le" ? READS_PER_HOUR : key.perHour;
    while (list.length && list[0]! <= now - HOUR) list.shift();
    if (list.length >= limit) {
      const minutes = Math.max(1, Math.ceil((list[0]! + HOUR - now) / 60_000));
      throw new KeyError(429, level === "le" ? `Muitas consultas na última hora (${limit}). Espere ${minutes} min e pergunte com menos frequência.` : `Esta conexão chegou ao limite de ${limit} ${limit === 1 ? "pedido" : "pedidos"} por hora, escolhido pela pessoa. Espere ${minutes} min. Não tente de outro jeito.`);
    }
    list.push(now);
  }
  /** How many of the ones that count were asked in the last hour. */
  used(id: string): number { const now = this.clock(); return (this.asked.get(id)?.writes ?? []).filter(at => at > now - HOUR).length; }

  /** The AI opened and found the Primorion. */
  heard(id: string): void { this.db.prepare("UPDATE mcp_keys SET last_at=? WHERE id=?").run(this.clock(), id); }
  /** Writes what was asked. The same reading again within ten minutes is one line. */
  note(key: McpKey, tool: string, level: Level, summary: string, outcome: string): void {
    const now = this.clock(), what = `${tool} ${summary} ${outcome}`;
    this.db.prepare("UPDATE mcp_keys SET last_at=? WHERE id=?").run(now, key.id);
    if (level === "le") { const last = this.lastRead.get(key.id); if (last && last.what === what && now - last.at < 600_000) return; this.lastRead.set(key.id, { what, at: now }); }
    this.db.prepare("INSERT INTO mcp_log (key_id, tool, summary, outcome, at) VALUES (?,?,?,?,?)").run(key.id, tool, summary.slice(0, 300), outcome.slice(0, 300), now);
  }
  /** The newest first, in parts. */
  log(keyId: string | null, before = 0, size = 30): LogLine[] {
    return this.db.prepare("SELECT * FROM mcp_log WHERE (? IS NULL OR key_id=?) AND (?=0 OR id<?) ORDER BY id DESC LIMIT ?").all(keyId, keyId, before, before, size)
      .map(r => ({ id: Number(r.id), keyId: String(r.key_id), tool: String(r.tool), summary: String(r.summary), outcome: String(r.outcome), at: Number(r.at) }));
  }
}
