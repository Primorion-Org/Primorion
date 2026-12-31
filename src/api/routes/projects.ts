/** A project from nothing, what a folder has before it becomes a project, and the image of each project.
 * An image is kept as a small PNG beside the database, and never in the folder of the person: the settings only say its version. */
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { CatalogError, choice, record, text, type Catalog, type Project } from "../../catalog/registry.ts";
import { PART_KINDS, projectParts, slugify, type PartKind } from "../../catalog/parts.ts";
import { detectTests, type TestPreset } from "../../catalog/test-commands.ts";
import { ProjectPathError, readProjectContext, resolveFolder, resolveProjectRoot } from "../../context/project-reader.ts";
import { createFolder } from "../../integrations/folders.ts";
import { GitError, initializeRepository, inspectRepository } from "../../integrations/git/workspace.ts";

type Page = readonly [method: string, pattern: RegExp, handler: (args: string[], input: () => Promise<unknown>, gone: AbortSignal) => unknown];
export type FoundImage = Readonly<{ path: string; /** As it is in the folder: the screen draws it again and never keeps it. */ data: string }>;
export type FolderLook = Readonly<{ path: string; name: string; description: string; documents: readonly string[]; tests: readonly TestPreset[]; git: string; empty: boolean; images: readonly FoundImage[] }>;
export type Fresh = Readonly<{ project: Project; folder: string; warning: string }>;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), SIDE = 128, MOST = 200 * 1024, LARGEST = 1024 * 1024;
const bad = (): never => { throw new CatalogError("invalid", "Não consegui guardar esta imagem. Escolha outra."); };
/** Only the parts that draw. Anything else that came inside the file is left out. */
export function cleanPng(bytes: Buffer): Buffer {
  if (bytes.length > MOST || !bytes.subarray(0, 8).equals(PNG)) return bad();
  const kept: Buffer[] = [PNG]; let at = 8, ended = false, drawn = false;
  while (at + 12 <= bytes.length && !ended) {
    const size = bytes.readUInt32BE(at), kind = bytes.toString("latin1", at + 4, at + 8), end = at + 12 + size;
    if (end > bytes.length || at === 8 && (kind !== "IHDR" || size !== 13)) return bad();
    if (kind === "IHDR") { const w = bytes.readUInt32BE(at + 8), h = bytes.readUInt32BE(at + 12); if (!w || !h || w > SIDE || h > SIDE) return bad(); }
    if (["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(kind)) kept.push(bytes.subarray(at, end));
    drawn ||= kind === "IDAT"; ended = kind === "IEND"; at = end;
  }
  return ended && drawn ? Buffer.concat(kept) : bad();
}
/** By what is inside the file, and not by its name. */
function typeOf(bytes: Buffer): string {
  if (bytes.subarray(0, 8).equals(PNG)) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (bytes.length > 6 && bytes.readUInt32BE(0) === 0x00000100) return "image/x-icon";
  return /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(bytes.toString("utf8", 0, 2000)) ? "image/svg+xml" : "";
}
const LOGO = /(?:^|[-_. ])(logo|logotipo|logomarca|icon|icone|ícone|favicon|marca|brand|simbolo|símbolo)s?\d*(?:[-_. @][\w@. -]*)?\.(png|jpe?g|webp|ico|svg)$/i, EXACT = /^(logo|icon|icone|ícone|favicon)\.(png|jpe?g|webp|ico|svg)$/i;
/** Where there is no logo of the project, and a lot to read. */
const SKIP = /^(\..*|node_modules|dist|build|out|target|bin|obj|vendor|packages|coverage|temp|tmp|venv|__pycache__|testes?|tests?)$/i;
const DEEP = 4, FOLDERS = 400, OFFERED = 6;
/** The logo that the project already has. Only suggested: the person says whether to use it. No shortcut is followed. The nearest to the top and with the plainest name come first. */
export function imagesIn(root: string): readonly FoundImage[] {
  const names: Readonly<{ path: string; rank: number }>[] = [], queue: string[][] = [[]];
  for (let read = 0; queue.length && read < FOLDERS; read++) {
    const steps = queue.shift()!; let inside; try { inside = readdirSync(path.join(root, ...steps), { withFileTypes: true }); } catch { continue; }
    for (const it of inside.sort((a, b) => a.name.localeCompare(b.name))) {
      if (it.isDirectory()) { if (steps.length < DEEP && !SKIP.test(it.name)) queue.push([...steps, it.name]); }
      else if (it.isFile() && LOGO.test(it.name)) names.push({ path: [...steps, it.name].join("/"), rank: steps.length * 2 + (EXACT.test(it.name) ? 0 : 3) });
    }
  }
  const found: FoundImage[] = [], seen = new Set<string>();
  for (const { path: name } of names.sort((a, b) => a.rank - b.rank)) {
    if (found.length >= OFFERED) break;
    try { const file = path.join(root, ...name.split("/")), it = lstatSync(file); if (!it.isFile() || !it.size || it.size > LARGEST) continue; const bytes = readFileSync(file), type = typeOf(bytes), data = `data:${type};base64,${bytes.toString("base64")}`; if (type && !seen.has(data)) { seen.add(data); found.push({ path: name, data }); } } catch { /* it cannot be read: it is not offered */ }
  }
  return found;
}
/** The first words of the README that are a sentence. */
const about = (readme: string) => { const line = readme.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n\s*\r?\n/).map(p => p.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]+>/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim()).find(p => p && !/^(#|\||-{3}|=|```|>|[-+] |\d+\. )/.test(p)) ?? ""; return line.length > 300 ? `${line.slice(0, 297).replace(/\s+\S*$/, "")}...` : line; };

const RULES = (name: string) => `# Regras para as IAs em ${name}

Toda IA que trabalha neste projeto lê este arquivo. Mude o que quiser.

- Leia o README antes de começar: ele diz o que é este projeto e para quem.
- Faça só o que foi pedido. Na dúvida, pergunte antes.
- Não apague nem troque o que já funciona sem avisar.
- Nunca escreva senhas ou chaves em um arquivo.
- Escreva em português simples o que a pessoa vai ler.
`;

export class ProjectImages {
  private readonly folder: string;
  private readonly catalog: Catalog;
  constructor(folder: string, catalog: Catalog) { this.folder = folder; this.catalog = catalog; }
  private file(id: string) { return path.join(this.folder, `${this.catalog.project(id).id}.png`); }
  read(id: string): Readonly<{ image: string | null }> { try { return { image: `data:image/png;base64,${readFileSync(this.file(id)).toString("base64")}` }; } catch (e) { if (e instanceof CatalogError) throw e; return { image: null }; } }
  save(id: string, data: unknown): Readonly<{ version: string }> {
    const bytes = cleanPng(Buffer.from(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(typeof data === "string" ? data : "")?.[1] ?? "", "base64")), file = this.file(id), version = randomUUID().slice(0, 8);
    mkdirSync(this.folder, { recursive: true }); writeFileSync(`${file}.novo`, bytes); renameSync(`${file}.novo`, file);
    this.catalog.setProjectImage(id, version); return { version };
  }
  remove(id: string): Readonly<{ removed: true }> { const file = this.file(id); this.catalog.setProjectImage(id, null); rmSync(file, { force: true }); return { removed: true }; }
  backup(): Record<string, string> { return Object.fromEntries(this.catalog.projects().flatMap(p => { const { image } = this.read(p.id); return image ? [[p.id, image]] : []; })); }
  /** Only for a project that is here and has no image: nothing of now is changed. */
  restore(input: unknown): void { if (!input || typeof input !== "object") return; for (const p of this.catalog.projects()) { const data = (input as Record<string, unknown>)[p.id]; if (data && !this.read(p.id).image) try { this.save(p.id, data); } catch { /* a file changed by hand: the letters stay */ } } }
}

export function projectRoutes({ catalog, images, clock }: Readonly<{ catalog: Catalog; images: ProjectImages; clock: () => number }>): Readonly<{ pages: readonly Page[] }> {
  const look = async (input: unknown): Promise<FolderLook> => {
    const root = resolveProjectRoot(text(record(input, "Pasta").path, "Pasta", 500)), context = readProjectContext(root, clock()), documents = context.documents.filter(d => d.status === "loaded");
    let names: string[] = []; try { names = readdirSync(root); } catch { /* it cannot be read */ }
    return { path: root, name: path.basename(root), description: about(documents.find(d => d.name === "README.md")?.text ?? ""), documents: documents.map(d => d.name), tests: detectTests(root), git: (await inspectRepository(root).catch(() => null))?.status ?? "unavailable", empty: !names.length, images: imagesIn(root) };
  };
  const fresh = async (input: unknown): Promise<Fresh> => {
    const v = record(input, "Projeto"), name = text(v.name, "Nome", 120), description = text(v.description, "O que é", 1500, true), typed = text(v.folder, "Nome da pasta", 120), mainKind = choice(v.content ?? "completo", Object.keys(PART_KINDS) as PartKind[], "O que ele vai ter");
    if (/[\\/]/.test(typed) || typed === "." || typed === "..") throw new CatalogError("invalid", "O nome da pasta não pode ter outro caminho dentro dele.");
    let inside: string;
    try { inside = resolveFolder(text(v.inside, "Onde vai ficar", 500)); } catch (e) { throw new CatalogError("conflict", (e as Error).message, [], { needsFolder: true }); }
    const target = path.join(inside, typed), projects = catalog.projects(), holds = (a: string, b: string) => { const way = path.relative(a, b); return way !== ".." && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way); };
    const owner = projects.find(p => projectParts(p).some(x => holds(x.path, target))); if (owner) throw new CatalogError("conflict", `Este lugar fica dentro do projeto “${owner.name}”. Escolha outra pasta.`, [], { needsFolder: true });
    const there = lstatSync(target, { throwIfNoEntry: false });
    if (there && (!there.isDirectory() || readdirSync(target).length)) throw new CatalogError("conflict", `Já existe “${typed}” em ${inside}, e tem coisas dentro. Nada foi mudado. Use outro nome de pasta, ou “Adicionar pasta que já existe”.`, [], { taken: target });
    if (!there) createFolder(inside, typed);
    const written: string[] = [], write = (file: string, content: string) => { const at = path.join(target, file); writeFileSync(at, content, { flag: "wx" }); written.push(at); };
    let project: Project;
    try {
      write("README.md", `# ${name}\n${description ? `\n${description}\n` : ""}`); write("AGENTS.md", RULES(name));
      project = catalog.saveProject(null, { name, description, rootPath: target, workflowId: v.workflowId ?? catalog.list("workflow")[0]!.id, team: v.team ?? catalog.list("agent").map(a => a.id), allowAgents: v.allowAgents === true, checks: v.checks ?? [], mainKind, parts: [] });
    } catch (error) {
      // Nothing stays half made, and only what was made here leaves.
      for (const file of written) rmSync(file, { force: true });
      if (!there) try { rmdirSync(target); } catch { /* somebody put something in it */ }
      throw error;
    }
    const warnings: string[] = [], twin = projects.find(p => slugify(p.name) === slugify(name));
    if (twin) warnings.push(`Já existe outro projeto chamado “${twin.name}”. Mude o nome de um deles para não confundir.`);
    if (v.git === true) try { await initializeRepository(target); } catch (e) { if (!(e instanceof GitError)) throw e; warnings.push("O Git não começou nesta pasta. O projeto funciona sem ele, e dá para começar depois."); }
    return { project, folder: target, warning: warnings.join(" ") };
  };
  return { pages: [
    ["POST", /^\/api\/folders\/look$/, async (_, input) => { const v = await input(); try { return await look(v); } catch (e) { if (e instanceof ProjectPathError) throw new CatalogError("invalid", e.message); throw e; } }],
    ["POST", /^\/api\/projects\/fresh$/, async (_, input) => fresh(await input())],
    ["GET", /^\/api\/projects\/([\w-]+)\/image$/, ([id]) => images.read(id!)],
    ["POST", /^\/api\/projects\/([\w-]+)\/image$/, async ([id], input) => { const v = record(await input(), "Imagem"); return v.remove === true ? images.remove(id!) : images.save(id!, v.data); }],
  ] };
}
