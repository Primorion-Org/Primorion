/**
 * What the person attaches to a conversation: pictures, PDF and text. The files stay beside the database, one folder for each
 * conversation, and leave with it. The message only keeps their names. Nothing here opens a file of the person by a path: the
 * screen sends the content, and what each one is comes from its first bytes, never from its name.
 */
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CatalogError, record, text } from "../catalog/registry.ts";
import { redactSecrets } from "../telemetry/secrets.ts";
import { PICTURES, type Sight } from "./visao.ts";

export type ChatFile = Readonly<{ id: string; name: string; kind: "imagem" | "pdf" | "texto"; size: number }>;
/** What an AI that opens files receives: where it is, and how it is called in the folder of the question. */
export type Handed = Readonly<{ from: string; as: string; name: string; kind: ChatFile["kind"]; /** The smaller copy that the screen made of a picture, when the limit of an AI asked for it. */ light?: string }>;
export const MANY = 5, MAX_FILE = 10 * 1024 * 1024, MAX_WORDS = 1024 * 1024, FOLDER = "_anexos";
const MAX_LIGHT = 2.6 * 1024 * 1024, LIGHT = "_menor", NEW = "_novos", DAY = 86_400_000, ID = /^[0-9a-f]{12}$/, CHAT = /^c-[\w-]{1,40}$/;
const no = (message: string): never => { throw new CatalogError("invalid", message); };
const TYPES: readonly (readonly [type: string, is: (b: Buffer) => boolean])[] = [
  ["image/png", b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))], ["image/jpeg", b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/gif", b => /^GIF8[79]a/.test(b.toString("latin1", 0, 6))], ["image/webp", b => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"], ["application/pdf", b => b.toString("latin1", 0, 5) === "%PDF-"],
];
const typeOf = (b: Buffer) => TYPES.find(([, is]) => is(b))?.[0] ?? "";
/** Text in UTF-8, or in the one of Windows. Null when it is not text. */
function words(b: Buffer): string | null {
  if (b.includes(0)) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return /[\x01-\x08\x0e-\x1f]/.test(b.toString("latin1")) ? null : new TextDecoder("windows-1252").decode(b); }
}
/** A name that any system takes, and that says nothing about folders. */
const safe = (name: string) => { const last = name.split(/[\\/]/).at(-1)!.replace(/[<>:"|?*\x00-\x1f]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "").trim(), dot = last.lastIndexOf("."), end = dot > 0 ? last.slice(dot).slice(0, 12) : ""; return `${last.slice(0, dot > 0 ? dot : undefined).slice(0, 80) || "arquivo"}${end}`; };

export class Attachments {
  private readonly folder: string;
  private readonly clock: () => number;
  constructor(folder: string, clock: () => number = Date.now) { this.folder = folder; this.clock = clock; this.sweep(); }
  /** What was chosen and never sent leaves after a day. */
  private sweep(): void { try { for (const id of readdirSync(path.join(this.folder, NEW))) { const at = path.join(this.folder, NEW, id); if (this.clock() - statSync(at).mtimeMs > DAY) rmSync(at, { recursive: true, force: true }); } } catch { /* there is none yet */ } }
  private at(place: string, id: string): string { if (!ID.test(id) || place !== NEW && !CHAT.test(place)) return no("Este anexo não existe."); return path.join(this.folder, place, id); }
  private one(place: string, id: string): ChatFile & { path: string } {
    const at = this.at(place, id); let name: string;
    try { name = readdirSync(at, { withFileTypes: true }).find(f => f.isFile())?.name ?? ""; if (!name) throw new Error("empty"); } catch { throw new CatalogError("not-found", "Este anexo não está mais neste computador. Anexe de novo."); }
    const file = path.join(at, name), head = readFileSync(file), type = typeOf(head);
    return { id, name, size: head.length, kind: type === "application/pdf" ? "pdf" : type ? "imagem" : "texto", path: file };
  }
  add(input: unknown): ChatFile {
    const v = record(input, "Anexo"), name = safe(text(v.name, "Nome do arquivo", 260));
    if (/^\.?env(\..*)?$/i.test(name) || /\.(pem|key|pfx|p12)$/i.test(name) || /^\.env/i.test(String(v.name).split(/[\\/]/).at(-1)!)) return no(`“${name}” costuma guardar senhas e chaves, e não vai para nenhuma IA.`);
    if (typeof v.data !== "string" || v.data.length > MAX_FILE * 1.4) return no("O arquivo passa de 10 MB.");
    const data = Buffer.from(v.data, "base64"), type = typeOf(data);
    if (!data.length) return no(`“${name}” está vazio.`);
    if (data.length > MAX_FILE) return no(`“${name}” passa de 10 MB.`);
    if (!type && words(data) === null) return no(`Ainda não leio este tipo de arquivo: “${name}”. Vale imagem (PNG, JPG, GIF, WebP), PDF e texto. Do Word ou do Excel, salve como PDF e anexe.`);
    if (!type && data.length > MAX_WORDS) return no(`“${name}” tem texto demais. O limite de um texto é 1 MB.`);
    const id = randomUUID().replaceAll("-", "").slice(0, 12), at = this.at(NEW, id);
    mkdirSync(at, { recursive: true }); writeFileSync(path.join(at, name), data, { mode: 0o600 });
    return this.public(this.one(NEW, id));
  }
  /** The smaller copy of a picture still to be sent, made by the screen for an AI with a limit. What the person attached does not change. */
  lighten(id: string, input: unknown): Readonly<{ ok: true }> {
    const { kind } = this.one(NEW, id), v = record(input, "Anexo"), data = typeof v.data === "string" && v.data.length <= MAX_LIGHT * 1.4 ? Buffer.from(v.data, "base64") : Buffer.alloc(0);
    if (kind !== "imagem" || data.length > MAX_LIGHT || typeOf(data) !== "image/jpeg") return no("Não consegui preparar a imagem menor. Anexe de novo.");
    const at = path.join(this.at(NEW, id), LIGHT); mkdirSync(at, { recursive: true }); writeFileSync(path.join(at, "menor.jpg"), data, { mode: 0o600 });
    return { ok: true };
  }
  private public({ id, name, kind, size }: ChatFile): ChatFile { return { id, name, kind, size }; }
  /** The ones of a message, before it is written: all of them have to be there. */
  waiting(ids: unknown): readonly ChatFile[] {
    if (ids === undefined || ids === null) return [];
    if (!Array.isArray(ids) || ids.some(i => typeof i !== "string")) return no("Anexos: lista inválida.");
    if (ids.length > MANY) return no(`Cabem até ${MANY} anexos por mensagem.`);
    return [...new Set(ids as string[])].map(id => this.public(this.one(NEW, id)));
  }
  /** They belong to the conversation from now on. */
  keep(chat: string, files: readonly ChatFile[]): void { if (!files.length) return; mkdirSync(path.join(this.folder, chat), { recursive: true }); for (const f of files) renameSync(this.at(NEW, f.id), this.at(chat, f.id)); }
  discard(id: string): void { rmSync(this.at(NEW, id), { recursive: true, force: true }); }
  drop(chat: string): void { if (CHAT.test(chat)) rmSync(path.join(this.folder, chat), { recursive: true, force: true }); }
  /** For the screen. */
  show(chat: string, id: string): Readonly<{ name: string; type: string; data: string }> { const f = this.one(chat, id), data = readFileSync(f.path); return { name: f.name, type: typeOf(data) || "text/plain", data: data.toString("base64") }; }
  /** The words of one, without what looks like a password. `null`: it left this computer. */
  words(chat: string, file: ChatFile, most: number): string | null { try { const all = redactSecrets(words(readFileSync(this.one(chat, file.id).path)) ?? ""); return all.length > most ? `${all.slice(0, most)}\n(cortado aqui: o arquivo tem ${all.length} letras)` : all; } catch { return null; } }
  hand(chat: string, file: ChatFile): Handed | null { try { const from = this.one(chat, file.id).path, light = path.join(path.dirname(from), LIGHT, "menor.jpg"); return { from, as: `${file.id}${path.extname(file.name).toLowerCase()}`, name: file.name, kind: file.kind, ...(existsSync(light) ? { light } : {}) }; } catch { return null; } }
}
/** The picture that goes inside the question: the one of the person when it fits, or the smaller copy. Null: neither fits in this AI. */
export function pictureOf(file: Handed, sight: Sight): Readonly<{ type: string; data: string }> | null {
  for (const at of sight.side ? [file.light, file.from] : [file.from, file.light]) if (at) try { const b = readFileSync(at), type = typeOf(b); if ((sight.types ?? PICTURES).includes(type) && b.length <= (sight.most ?? Infinity)) return { type, data: b.toString("base64") }; } catch { /* the other one */ }
  return null;
}
export const cannotFit = (name: string, ai: string) => `A imagem “${name}” passa do que cabe nesta IA: ${ai}. Anexe de novo e envie: o Primorion diminui a imagem antes de mandar.`;
/** Puts them in the folder of the question. The return takes them away. */
export function handOver(files: readonly Handed[], folder: string): () => void {
  if (!files.length) return () => {};
  const at = path.join(folder, FOLDER); mkdirSync(at, { recursive: true });
  for (const f of files) copyFileSync(f.from, path.join(at, f.as));
  return () => { try { rmSync(at, { recursive: true, force: true }); } catch { /* the folder of the question goes later */ } };
}
