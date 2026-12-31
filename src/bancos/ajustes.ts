/**
 * What the Primorion remembers of the databases that the person connected: where each one is, whether personal columns stay hidden,
 * and which one each conversation uses. A file beside the data, as the other preferences. There is no field for a password here, and
 * `save` drops any key that it does not know: nothing else can ride in this file.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isKind, type Kind } from "./regras.ts";

export type Linked = Readonly<{ id: string; kind: Kind; name: string; host: string; port: number; database: string; user: string; file: string; secure: boolean; mask: boolean; createdAt: number; tested: Readonly<{ at: number; ok: boolean; detail: string }> | null }>;
export type Proof = Readonly<{ ok: boolean; why: string; at: number }>;
export type Saved = Readonly<{ connections: readonly Linked[]; chats: Readonly<Record<string, string>>; /** By AI and version: whether it was proven here that the AI with a bridge reaches nothing else. */ proofs?: Readonly<Record<string, Proof>> }>;
export const settingsFile = (folder: string) => path.join(folder, "bancos.json");
const str = (v: unknown, max: number) => typeof v === "string" ? v.slice(0, max) : "";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function linked(v: any): Linked | null {
  if (!v || typeof v !== "object" || !ID.test(v.id) || !isKind(v.kind)) return null;
  const tested = v.tested && typeof v.tested === "object" ? { at: Number(v.tested.at) || 0, ok: v.tested.ok === true, detail: str(v.tested.detail, 300) } : null;
  return { id: v.id, kind: v.kind, name: str(v.name, 80), host: str(v.host, 255), port: Number.isInteger(v.port) ? v.port : 0, database: str(v.database, 128), user: str(v.user, 128), file: str(v.file, 1000), secure: v.secure !== false, mask: v.mask !== false, createdAt: Number(v.createdAt) || 0, tested };
}
export function load(folder: string): Saved {
  try {
    const raw = JSON.parse(readFileSync(settingsFile(folder), "utf8"));
    const connections = (Array.isArray(raw.connections) ? raw.connections : []).map(linked).filter((c: Linked | null): c is Linked => !!c);
    const chats = Object.fromEntries(Object.entries(raw.chats && typeof raw.chats === "object" ? raw.chats : {}).filter(([k, v]) => /^[\w-]{1,80}$/.test(k) && typeof v === "string" && connections.some((c: Linked) => c.id === v))) as Record<string, string>;
    const proofs = Object.fromEntries(Object.entries(raw.proofs && typeof raw.proofs === "object" ? raw.proofs : {}).slice(-20).flatMap(([k, v]: [string, any]) => k.length <= 200 && v && typeof v === "object" ? [[k, { ok: v.ok === true, why: str(v.why, 300), at: Number(v.at) || 0 }]] : [])) as Record<string, Proof>;
    return { connections, chats, proofs };
  } catch { return { connections: [], chats: {}, proofs: {} }; }
}
export function save(folder: string, saved: Saved): void {
  mkdirSync(folder, { recursive: true });
  const file = settingsFile(folder), next = `${file}.novo`, clean = { version: 1, connections: saved.connections.map(linked).filter(Boolean), chats: saved.chats, proofs: saved.proofs ?? {} };
  writeFileSync(next, JSON.stringify(clean, null, 2), { mode: 0o600 });
  renameSync(next, file);
}
