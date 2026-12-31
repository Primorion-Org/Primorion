/**
 * The documents of a project, read and written by the person who owns them. It is not the work of an AI: nothing here depends on
 * the permission for agents, and no agent reaches this file.
 *
 * Only texts, only inside the folder of the project, never through a link and never a file of credentials. What was on the disk
 * is kept aside before it changes or goes away, and a file that changed in the meantime is never written over in silence.
 */
import { createHash, randomUUID } from "node:crypto";
import { accessSync, chmodSync, closeSync, constants, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { MAIN_PART, type Part } from "../catalog/parts.ts";
import { CatalogError } from "../catalog/registry.ts";
import { ProjectPathError, resolveProjectRoot } from "../context/project-reader.ts";
import { isSecretFile } from "../telemetry/secret-files.ts";
import { secretsIn } from "../telemetry/secrets.ts";

export const MAX_DOCUMENT = 512 * 1024;
const MAX_LISTED = 500, MAX_SEEN = 20_000, MAX_DEPTH = 8, MAX_VERSIONS = 30;
const KINDS: Readonly<Record<string, "md" | "text">> = { ".md": "md", ".markdown": "md", ".mdx": "md", ".txt": "text", ".rst": "text", ".adoc": "text" };
/** Texts that never had an ending. */
const PLAIN = /^(readme|licen[cs]e|copying|changelog|contributing|authors|notice|security|code_of_conduct|todo|leiame)$/i;
/** Made by tools, or of others. The list and the opening follow the same rule. */
const APART = /^(node_modules|bower_components|vendor|bin|obj|dist|build|target|coverage|venv|__pycache__)$/i, SHOWN = /^\.github$/i;

export type DocumentKind = "md" | "text";
export type ListedDocument = Readonly<{ part: string; path: string; kind: DocumentKind }>;
export type ErasedDocument = Readonly<{ id: string; part: string; path: string; at: number }>;
export type DocumentList = Readonly<{
  status: "loaded" | "not-linked" | "unavailable"; detail: string; documents: readonly ListedDocument[]; /** Not all of them are here. */ cut: boolean;
  erased: readonly ErasedDocument[]; /** Extra folders that did not answer. */ away: readonly string[];
}>;
export type OpenDocument = Readonly<{
  part: string; path: string; kind: DocumentKind; status: "loaded" | "big" | "binary"; text: string; /** Of the exact bytes. */ version: string; size: number; modifiedAt: number;
  readOnly: boolean; encoding: Encoding; bom: boolean; eol: "lf" | "crlf" | "mixed";
  /** When the version that is on the disk was saved here: it can be taken back, or done again. */ back: number | null; forward: number | null;
}>;
export type Encoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";
type Decoded = Readonly<{ text: string; encoding: Encoding; bom: boolean }>;
/** `before` and `after` are the versions of the file at each side of a save. */
type Kept = Readonly<{ id: string; kind: "save" | "erase"; root: string; path: string; at: number; before: string; after: string; undone?: boolean }>;

const no = (code: "invalid" | "not-found" | "conflict", message: string, extra: Record<string, unknown> = {}): never => { throw new CatalogError(code, message, [], extra); };
export const versionOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/* ---------- letters and endings of the lines ---------- */

const OLD = new TextDecoder("windows-1252"), OLD_BYTES = new Map(Array.from({ length: 256 }, (_, i) => [OLD.decode(new Uint8Array([i])), i]));
export function toBytes(text: string, encoding: Encoding, bom: boolean): Buffer | string {
  if (encoding === "utf-8") return Buffer.from((bom ? "\uFEFF" : "") + text, "utf8");
  if (encoding !== "windows-1252") { const bytes = Buffer.from(`\uFEFF${text}`, "utf16le"); return encoding === "utf-16be" ? bytes.swap16() : bytes; }
  const out = Buffer.alloc(text.length);
  for (let i = 0; i < text.length; i++) { const byte = OLD_BYTES.get(text[i]!); if (byte === undefined) return String.fromCodePoint(text.codePointAt(i)!); out[i] = byte; }
  return out;
}
/** Null: it is not a text, or it would not come back the same. */
export function decode(bytes: Buffer): Decoded | null {
  const starts = (...first: number[]) => first.every((b, i) => bytes[i] === b), fatal = { fatal: true, ignoreBOM: true };
  try {
    const guess = (): Decoded => {
      if (starts(0xef, 0xbb, 0xbf)) return { text: new TextDecoder("utf-8", fatal).decode(bytes.subarray(3)), encoding: "utf-8", bom: true };
      if (starts(0xff, 0xfe)) return { text: new TextDecoder("utf-16le", fatal).decode(bytes.subarray(2)), encoding: "utf-16le", bom: true };
      if (starts(0xfe, 0xff)) return { text: new TextDecoder("utf-16be", fatal).decode(bytes.subarray(2)), encoding: "utf-16be", bom: true };
      try { return { text: new TextDecoder("utf-8", fatal).decode(bytes), encoding: "utf-8", bom: false }; }
      catch { const text = OLD.decode(bytes); if (/[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/.test(text)) throw new Error("binary"); return { text, encoding: "windows-1252", bom: false }; }
    };
    const found = guess(), again = toBytes(found.text, found.encoding, found.bom);
    return found.text.includes("\0") || typeof again === "string" || !again.equals(bytes) ? null : found;
  } catch { return null; }
}
const linesOf = (text: string) => [...text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)].filter((m, i, all) => i < all.length - 1 || m[0] || !i || all[i - 1]![2]).map(m => ({ text: m[1]!, end: m[2]! }));
export const plain = (text: string) => text.replace(/\r\n?/g, "\n");
export function endingOf(text: string): "lf" | "crlf" | "mixed" {
  const crlf = text.match(/\r\n/g)?.length ?? 0, all = text.match(/\r\n|\n|\r/g)?.length ?? 0;
  return crlf === all && all ? "crlf" : (text.match(/(?<!\r)\n/g)?.length ?? 0) === all ? "lf" : "mixed";
}
/** The new text with the endings that each line already had. A line that is new follows the most common one. */
export function keepEndings(before: string, next: string): string {
  const wanted = plain(next), kind = endingOf(before);
  if (kind !== "mixed") return kind === "crlf" ? wanted.replace(/\n/g, "\r\n") : wanted;
  const old = linesOf(before), lines = wanted.split("\n"), count = (e: string) => old.filter(l => l.end === e).length;
  const usual = ["\n", "\r\n", "\r"].sort((a, b) => count(b) - count(a))[0]!;
  let first = 0, last = 0;
  while (first < old.length && first < lines.length && old[first]!.text === lines[first]) first++;
  while (last < old.length - first && last < lines.length - first && old[old.length - 1 - last]!.text === lines[lines.length - 1 - last]) last++;
  return lines.map((line, i) => {
    if (i === lines.length - 1) return line;
    const same = i < first ? old[i] : i >= lines.length - last ? old[old.length - (lines.length - i)] : undefined;
    return line + (same?.end || usual);
  }).join("");
}

/* ---------- where a document can be ---------- */

const kindOf = (name: string): DocumentKind | null => KINDS[path.extname(name).toLowerCase()] ?? (PLAIN.test(name) ? "text" : null);
const isApart = (folder: string) => APART.test(folder) || (folder.startsWith(".") && !SHOWN.test(folder));
/** The steps of a path written with `/`, or the reason why it cannot be one here. */
function stepsOf(relative: unknown): string[] {
  if (typeof relative !== "string" || !relative || relative.length > 400) return no("invalid", "Informe o documento.");
  const steps = relative.split("/");
  // Windows reads “a.md.” and “a.md ” as “a.md”, “a.md:b” as something hidden inside it, and CON as a device.
  if (steps.some(s => !s || s === "." || s === ".." || /[\\:*?"<>|\u0000-\u001f]/.test(s) || /[. ]$/.test(s) || /^ /.test(s) || /^(con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³]) *(\..*)?$/i.test(s))) no("invalid", 'Este nome não serve. Não use \\ / : * ? " < > | nem espaço ou ponto no fim.');
  if (steps.slice(0, -1).some(isApart)) no("invalid", "Esta pasta é de ferramentas, e não de documentos.");
  if (isSecretFile(relative)) no("invalid", "Este nome é de arquivo que guarda senhas. O Primorion não abre nem cria arquivos assim.");
  if (!kindOf(steps.at(-1)!)) no("invalid", "Aqui entram só textos: .md, .markdown, .mdx, .txt, .rst e .adoc.");
  return steps;
}
export const same = (a: string, b: string) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
/** The folder is still the one that was registered. */
export function standing(root: string): void { if (resolveProjectRoot(root) !== root) throw new ProjectPathError("A pasta registrada agora aponta para outro local."); }
/** Each folder on the way is a real one, and what the system calls it is what was asked: a link, a junction or a short name of Windows does not pass. */
function walk(root: string, steps: readonly string[]): string {
  let at = root;
  for (const step of steps) {
    at = path.join(at, step);
    const it = lstatSync(at, { throwIfNoEntry: false });
    if (!it) no("not-found", "Este documento não está mais na pasta do projeto.");
    if (it!.isSymbolicLink() || !same(realpathSync.native(at), at)) no("invalid", "Este documento é um atalho para outro lugar, e não é aberto aqui.");
  }
  return realpathSync.native(at);
}
type Place = Readonly<{ root: string; file: string; /** As the disk writes it. */ path: string; kind: DocumentKind }>;
function find(root: string, relative: unknown): Place {
  standing(root);
  const file = walk(root, stepsOf(relative)), own = path.relative(root, file).split(path.sep).join("/");
  // Again, now with the name that is on the disk.
  const steps = stepsOf(own);
  if (!lstatSync(file).isFile()) no("not-found", "Este documento não está mais na pasta do projeto.");
  return { root, file, path: own, kind: kindOf(steps.at(-1)!)! };
}
/** A place where nothing is yet. The folders on the way are made only when `make`. */
function free(root: string, relative: unknown, make = false): Place {
  standing(root);
  const steps = stepsOf(relative), folders = steps.slice(0, -1);
  for (let i = 1; i <= folders.length; i++) {
    const at = path.join(root, ...folders.slice(0, i)), it = lstatSync(at, { throwIfNoEntry: false });
    if (!it) { if (!make) break; writing(() => mkdirSync(at)); }
    else if (!it.isDirectory()) no("conflict", `“${folders.slice(0, i).join("/")}” não é uma pasta.`);
    walk(root, folders.slice(0, i));
  }
  const file = path.join(root, ...steps);
  if (lstatSync(file, { throwIfNoEntry: false })) no("conflict", `Já existe “${steps.at(-1)}” nesta pasta. Escolha outro nome.`, { taken: true });
  return { root, file, path: steps.join("/"), kind: kindOf(steps.at(-1)!)! };
}

/* ---------- reading and writing ---------- */

function readBytes(file: string): Readonly<{ bytes: Buffer | null; size: number; modifiedAt: number; mode: number }> {
  const fd = openSync(file, "r");
  try {
    const it = fstatSync(fd), about = { size: it.size, modifiedAt: Math.trunc(it.mtimeMs), mode: it.mode };
    if (!it.isFile()) no("not-found", "Este documento não está mais na pasta do projeto.");
    return { ...about, bytes: it.size > MAX_DOCUMENT ? null : readFileSync(fd) };
  } finally { closeSync(fd); }
}
export function writing<T>(work: () => T): T {
  try { return work(); } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (code === "EEXIST") no("conflict", "Já existe um arquivo com este nome. Escolha outro.", { taken: true });
    if (code === "ENOSPC" || code === "EDQUOT") no("conflict", "Não há espaço no disco. Nada mudou no arquivo.");
    if (["EACCES", "EPERM", "EROFS", "EBUSY"].includes(code)) no("conflict", "O computador não deixou gravar aqui. O arquivo pode estar aberto em outro programa ou protegido. Nada mudou nele.");
    if (code === "ENAMETOOLONG") no("invalid", "O nome ficou longo demais.");
    throw error;
  }
}
/** An antivirus or the OneDrive can hold a file for a moment. */
export function patiently(work: () => void): void {
  for (let turn = 0; ; turn++) try { return work(); } catch (error) {
    if (turn >= 5 || process.platform !== "win32" || !["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
  }
}
export function put(file: string, bytes: Uint8Array, mode?: number): void {
  const fd = openSync(file, "wx", mode);
  try { for (let at = 0; at < bytes.length;) at += writeSync(fd, bytes, at); fsyncSync(fd); } catch (error) { closeSync(fd); rmSync(file, { force: true }); throw error; }
  closeSync(fd);
}
/** Whole or nothing: written beside it, and then put in its place, if it is still the one that was read. */
function replace(place: Place, bytes: Buffer, expected: string): void {
  const partial = path.join(path.dirname(place.file), `.${path.basename(place.file).slice(0, 60)}.${randomUUID().slice(0, 8)}.tmp`), { mode } = lstatSync(place.file);
  writing(() => {
    try {
      put(partial, bytes);
      if (process.platform !== "win32") chmodSync(partial, mode & 0o777);
      const now = find(place.root, place.path);
      if (versionOf(readFileSync(now.file)) !== expected) no("conflict", "O arquivo mudou agora mesmo, fora do Primorion. Nada foi gravado por cima.", { changed: true });
      patiently(() => renameSync(partial, now.file));
    } finally { rmSync(partial, { force: true }); }
  });
}
export const mayWrite = (file: string, mode: number) => { if (!(mode & 0o200)) return false; try { accessSync(file, constants.W_OK); return true; } catch { return false; } };

/** `aside` is where what was changed or erased is kept: in the data of the Primorion, never in the project. */
export class Documents {
  private readonly aside: () => string;
  private readonly clock: () => number;
  constructor(aside: () => string, clock: () => number = Date.now) { this.aside = aside; this.clock = clock; }

  private root(parts: readonly Part[], id: unknown): string {
    if (!parts.length) no("conflict", "Este projeto não tem uma pasta vinculada.");
    return (parts.find(p => p.id === (id ?? MAIN_PART)) ?? no("not-found", "Esta pasta não faz mais parte do projeto.")).path;
  }

  async list(project: string, parts: readonly Part[]): Promise<DocumentList> {
    const nothing = { documents: [], cut: false, erased: [], away: [] };
    if (!parts.length) return { ...nothing, status: "not-linked", detail: "Nenhuma pasta vinculada a este projeto." };
    const documents: ListedDocument[] = [], away: string[] = [];
    let seen = 0, cut = false;
    const roots = new Set(parts.map(p => p.path));
    for (const part of parts) {
      try { standing(part.path); } catch (error) {
        if (part.id === MAIN_PART) return { ...nothing, status: "unavailable", detail: error instanceof ProjectPathError ? error.message : "Pasta indisponível." };
        away.push(part.name); continue;
      }
      // The folder of the project, then all of `docs`, then the others: what is cut is what is last, and deepest.
      const turns: { level: string[]; depth: number }[] = [{ level: [""], depth: 0 }];
      for (let turn = turns.shift(); turn; turn = turns.shift()) {
        const { level, depth } = turn;
        const next: string[] = [];
        for (const folder of level) {
          if (cut) break;
          for (const entry of await readdir(path.join(part.path, folder), { withFileTypes: true }).catch(() => [])) {
            if (++seen > MAX_SEEN || documents.length >= MAX_LISTED) { cut = true; break; }
            const at = folder ? `${folder}/${entry.name}` : entry.name;
            // A folder that is already in the project by itself appears once.
            if (entry.isDirectory()) { if (!isApart(entry.name) && !roots.has(path.join(part.path, at))) next.push(at); continue; }
            const kind = entry.isFile() ? kindOf(entry.name) : null;
            if (!kind || isSecretFile(at)) continue;
            try { stepsOf(at); } catch { continue; }
            // Only the names: no file is opened nor asked about.
            documents.push({ part: part.id, path: at, kind });
          }
        }
        if (!next.length) continue;
        if (depth === MAX_DEPTH) { cut = true; continue; }
        const own = next.filter(f => /^docs(\/|$)/i.test(f)), rest = next.filter(f => !own.includes(f));
        if (rest.length) turns.unshift({ level: rest, depth: depth + 1 });
        if (own.length) turns.unshift({ level: own, depth: depth + 1 });
      }
    }
    return { status: "loaded", detail: "", documents, cut, away, erased: this.erased(project, parts) };
  }

  /** With `known`, answers only that nothing changed. */
  open(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument | Readonly<{ same: true }> {
    const opened = this.look(project, String(input.part ?? MAIN_PART), find(this.root(parts, input.part), input.path));
    return opened.version === input.known ? { same: true } : opened;
  }
  private look(project: string, part: string, place: Place): OpenDocument {
    const { bytes, size, modifiedAt, mode } = readBytes(place.file), about = { part, path: place.path, kind: place.kind, size, modifiedAt };
    const none = { text: "", readOnly: true, encoding: "utf-8" as const, bom: false, eol: "lf" as const, back: null, forward: null };
    if (!bytes) return { ...about, ...none, status: "big", version: `${size}-${modifiedAt}` };
    const version = versionOf(bytes), found = decode(bytes);
    if (!found) return { ...about, ...none, status: "binary", version };
    const { back, forward } = this.around(project, place, version);
    return { ...about, status: "loaded", text: plain(found.text), version, readOnly: !mayWrite(place.file, mode), encoding: found.encoding, bom: found.bom, eol: endingOf(found.text), back: back?.at ?? null, forward: forward?.at ?? null };
  }

  /** The bytes on the disk, when they are the ones that the person has seen. */
  private current(project: string, parts: readonly Part[], input: Record<string, unknown>) {
    const part = String(input.part ?? MAIN_PART), place = find(this.root(parts, input.part), input.path), { bytes, mode, size, modifiedAt } = readBytes(place.file), version = bytes ? versionOf(bytes) : `${size}-${modifiedAt}`;
    if (typeof input.version !== "string") no("invalid", "Versão do documento não informada.");
    if (version !== input.version) no("conflict", "Este documento mudou fora do Primorion. Nada foi gravado por cima.", { changed: true, now: this.look(project, part, place) });
    return { part, place, bytes, version, writable: mayWrite(place.file, mode) };
  }
  private static readonly LOCKED = "Este arquivo está marcado como somente leitura. Tire essa marca nas propriedades dele, no computador, e tente de novo.";

  save(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument {
    const { part, place, bytes, version, writable } = this.current(project, parts, input), text = this.text(input.text);
    if (!bytes) return no("conflict", "Este arquivo é grande demais para editar aqui.");
    if (!writable) no("conflict", Documents.LOCKED);
    const old = decode(bytes) ?? no("conflict", "Este arquivo não é um texto.");
    const wanted = keepEndings(old.text, text), next = input.convert === true ? toBytes(wanted, "utf-8", false) : toBytes(wanted, old.encoding, old.bom);
    if (typeof next === "string") return no("conflict", `Este arquivo usa um formato de letras antigo, que não tem “${next}”. Salve no formato atual, ou tire esse sinal do texto.`, { convert: true });
    // Only one that is new: what was already in the file is not a decision of this moment.
    const had = new Set(secretsIn(old.text));
    if (input.sure !== true && secretsIn(wanted).some(k => !had.has(k))) no("conflict", "Este texto parece ter uma senha ou chave. Nada foi gravado.", { secret: true });
    this.fits(next);
    if (next.equals(bytes)) return this.look(project, part, place);
    this.change(project, place, bytes, next, version);
    return this.look(project, part, place);
  }
  private text(value: unknown): string {
    if (typeof value !== "string") return no("invalid", "Texto não informado.");
    if (value.includes("\0") || !value.isWellFormed()) no("invalid", "O texto tem um sinal que não pode ser gravado.");
    return value;
  }
  private fits(bytes: Uint8Array): void { if (bytes.length > MAX_DOCUMENT) no("invalid", `O documento passou de ${MAX_DOCUMENT / 1024} KB, o máximo daqui. Divida em mais de um.`); }
  /** What was there is kept before anything is written. */
  private change(project: string, place: Place, before: Buffer, next: Buffer, version: string): void {
    const kept: Kept = { id: randomUUID(), kind: "save", root: place.root, path: place.path, at: this.clock(), before: version, after: versionOf(next) };
    const folder = this.folder(project), all = this.kept(project), mine = all.filter(k => this.of(k, place));
    // Another way was taken: what had been undone from here on is left behind, as in any editor.
    const old = [...mine.filter(k => k.undone), ...mine.filter(k => !k.undone).slice(0, -(MAX_VERSIONS - 1))];
    writing(() => { put(path.join(folder, `${kept.id}.antes`), before); this.write(project, [...all, kept]); });
    try { replace(place, next, version); } catch (error) { this.write(project, all); this.drop(folder, [kept]); throw error; }
    if (old.length) { this.write(project, [...all.filter(k => !old.includes(k)), kept]); this.drop(folder, old); }
  }

  /** Takes back what was saved here last, or does it again. */
  undo(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument {
    const { part, place, bytes, version, writable } = this.current(project, parts, input), again = input.again === true;
    if (!writable || !bytes) return no("conflict", Documents.LOCKED);
    const { back, forward } = this.around(project, place, version), step = again ? forward : back;
    if (!step) return no("conflict", again ? "Não há nada para refazer neste documento." : "Não há versão anterior guardada para este documento.");
    const folder = this.folder(project), later = path.join(folder, `${step.id}.depois`);
    let wanted: Buffer;
    try { wanted = readFileSync(again ? later : path.join(folder, `${step.id}.antes`)); } catch { return no("conflict", "A versão guardada não foi encontrada. Nada mudou no arquivo."); }
    if (versionOf(wanted) !== (again ? step.after : step.before)) no("conflict", "A versão guardada está com defeito. Nada mudou no arquivo.");
    if (!again) { rmSync(later, { force: true }); writing(() => put(later, bytes)); }
    replace(place, wanted, version);
    this.write(project, this.kept(project).map(k => k.id === step.id ? { ...k, undone: !again } : k));
    return this.look(project, part, place);
  }

  create(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument {
    const root = this.root(parts, input.part), bytes = Buffer.from(plain(this.text(input.text ?? "")), "utf8");
    this.fits(bytes); free(root, input.path);
    const place = free(root, input.path, true);
    writing(() => put(place.file, bytes));
    return this.look(project, String(input.part ?? MAIN_PART), find(root, place.path));
  }

  /** The name only: it stays in the same folder. */
  rename(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument {
    const { part, place } = this.current(project, parts, input), typed = typeof input.name === "string" ? input.name.trim() : "";
    if (!typed || typed.includes("/")) no("invalid", "Escreva o nome novo, sem barras.");
    // “.sql” or “.png” would leave this list, and nobody would find it here again. A dot in the middle of a name, as in “v2.0 final”, is only a name.
    if (!kindOf(typed) && /\.[a-z][a-z0-9]{0,5}$/i.test(typed)) no("invalid", "Aqui um documento pode terminar em .md, .markdown, .mdx, .txt, .rst ou .adoc.");
    const name = kindOf(typed) ? typed : typed + path.extname(place.file), to = [...place.path.split("/").slice(0, -1), name].join("/");
    if (to === place.path) return this.look(project, part, place);
    // Only capital letters changed: where they make no difference, the file in the way is this one.
    const target = same(to, place.path) ? { file: path.join(place.root, ...stepsOf(to)) } : free(place.root, to);
    writing(() => patiently(() => renameSync(place.file, target.file)));
    const all = this.kept(project);
    if (all.some(k => k.kind === "save" && this.of(k, place))) this.write(project, all.map(k => k.kind === "save" && this.of(k, place) ? { ...k, path: to } : k));
    return this.look(project, part, find(place.root, to));
  }

  /** It leaves the folder only after a copy of it is safe. */
  erase(project: string, parts: readonly Part[], input: Record<string, unknown>): ErasedDocument {
    const { part, place, bytes, version, writable } = this.current(project, parts, input);
    if (!writable) no("conflict", Documents.LOCKED);
    const kept: Kept = { id: randomUUID(), kind: "erase", root: place.root, path: place.path, at: this.clock(), before: version, after: "" }, folder = this.folder(project), all = this.kept(project);
    writing(() => { put(path.join(folder, `${kept.id}.antes`), bytes ?? readFileSync(place.file)); this.write(project, [...all, kept]); });
    try { writing(() => patiently(() => unlinkSync(place.file))); } catch (error) { this.write(project, all); this.drop(folder, [kept]); throw error; }
    return { id: kept.id, part, path: kept.path, at: kept.at };
  }
  /** Back to where it was. If the name was taken, beside it. */
  restore(project: string, parts: readonly Part[], input: Record<string, unknown>): OpenDocument {
    const all = this.kept(project), kept = all.find(k => k.id === input.id && k.kind === "erase"), part = kept && parts.find(p => p.path === kept.root);
    if (!kept || !part) return no("not-found", "Este documento não está mais guardado.");
    let bytes: Buffer;
    const folder = this.folder(project);
    try { bytes = readFileSync(path.join(folder, `${kept.id}.antes`)); } catch { return no("not-found", "A cópia guardada deste documento não foi encontrada."); }
    const end = path.extname(kept.path), stem = kept.path.slice(0, kept.path.length - end.length);
    let to = kept.path;
    for (let n = 1; existsSync(path.join(kept.root, ...to.split("/"))); n++) to = `${stem} (recuperado${n > 1 ? ` ${n}` : ""})${end || ".txt"}`;
    const place = free(kept.root, to, true);
    writing(() => put(place.file, bytes));
    this.write(project, all.filter(k => k !== kept)); this.drop(folder, [kept]);
    return this.look(project, part.id, find(kept.root, place.path));
  }

  /* What is kept: one list by project, and the bytes beside it. */
  private folder(project: string): string { const at = path.join(this.aside(), project); mkdirSync(at, { recursive: true }); return at; }
  private kept(project: string): Kept[] {
    const file = path.join(this.aside(), project, "lista.json");
    if (!existsSync(file)) return [];
    try { const all = JSON.parse(readFileSync(file, "utf8")); if (Array.isArray(all)) return all; } catch { /* put aside below */ }
    // It cannot be read: the bytes stay where they are, and a new list begins.
    renameSync(file, `${file}.com-defeito-${this.clock()}`);
    return [];
  }
  private write(project: string, all: readonly Kept[]): void {
    const file = path.join(this.folder(project), "lista.json"), partial = `${file}.${randomUUID().slice(0, 8)}.novo`;
    try { put(partial, Buffer.from(JSON.stringify(all))); patiently(() => renameSync(partial, file)); } finally { rmSync(partial, { force: true }); }
  }
  private drop(folder: string, gone: readonly Kept[]): void { for (const k of gone) for (const end of ["antes", "depois"]) rmSync(path.join(folder, `${k.id}.${end}`), { force: true }); }
  private of(k: Kept, place: Place): boolean { return k.kind === "save" && k.root === place.root && k.path === place.path; }
  private around(project: string, place: Place, version: string) {
    const mine = this.kept(project).filter(k => this.of(k, place)), back = mine.findLast(k => !k.undone), forward = mine.find(k => k.undone);
    return { back: back?.after === version ? back : null, forward: forward?.before === version ? forward : null };
  }
  private erased(project: string, parts: readonly Part[]): ErasedDocument[] {
    return this.kept(project).filter(k => k.kind === "erase").flatMap(k => { const part = parts.find(p => p.path === k.root); return part ? [{ id: k.id, part: part.id, path: k.path, at: k.at }] : []; }).reverse();
  }
}
