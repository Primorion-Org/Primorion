/**
 * Working copies of one run. A project with one folder uses the worktree
 * itself. With several, they sit side by side inside one folder, so the agent
 * sees all of them and nothing else. Folders marked as reference are put back
 * as they were after every stage.
 */
import { lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";
import { git, GitError, type Copy, type Workspaces } from "./workspace.ts";

/** `slug` is null for the single-folder layout. `root` is the repository behind the copy. */
export type WorkspacePart = Readonly<{ slug: string | null; root: string; write: boolean }>;

/** One commit, or `slug=commit` pairs. Stored as text so a run always points to one exact state. */
export function commitOf(state: string, slug: string | null): string {
  if (slug === null) return state;
  return state.split(";").find(p => p.startsWith(`${slug}=`))?.slice(slug.length + 1) ?? (() => { throw new GitError(`Falta o ponto de partida da pasta ${slug}.`); })();
}
const join = (parts: readonly WorkspacePart[], commits: readonly string[]) =>
  parts.length === 1 && parts[0]!.slug === null ? commits[0]! : parts.map((p, i) => `${p.slug}=${commits[i]}`).join(";");
export const shortState = (state: string) => state.split(";").map(p => p.includes("=") ? `${p.split("=")[0]} ${p.split("=")[1]!.slice(0, 7)}` : p.slice(0, 10)).join(", ");

export class RunWorkspace {
  readonly folder: string;
  /** Reserved for the run. Every folder it may change is on this branch, and references are on none. */
  readonly branch: string | null;
  readonly parts: readonly WorkspacePart[];
  private readonly git: Workspaces;
  constructor(git: Workspaces, folder: string, branch: string | null, parts: readonly WorkspacePart[]) {
    if (!parts.length || parts.some(p => (p.slug === null) !== (parts.length === 1 && parts[0]!.slug === null))) throw new Error("Invalid workspace parts");
    this.git = git;
    this.folder = folder;
    this.branch = branch;
    this.parts = parts;
  }

  /** Undoes a preparation that was cut in the middle, see `Workspaces.reclaim`. */
  static async reclaim(git: Workspaces, name: string, branch: string, parts: readonly WorkspacePart[]): Promise<void> {
    if (!git.has(name)) return;
    for (const part of parts) await git.reclaim(part.root, part.slug === null ? name : path.join(name, part.slug), part.write ? branch : null);
    if (parts[0]!.slug !== null) await git.erase({ folder: path.join(git.at, name), root: git.at, branch: null });
  }
  /** The name itself, or the next one that no folder has. An older database may have left the same name, with work in it. */
  static async freeBranch(branch: string, parts: readonly WorkspacePart[]): Promise<string> {
    for (let n = 1; ; n++) {
      const name = n === 1 ? branch : `${branch}-${n}`, taken = await Promise.all(parts.filter(p => p.write).map(p => git(p.root, ["rev-parse", "-q", "--verify", `refs/heads/${name}`]).then(() => true, () => false)));
      if (!taken.some(Boolean)) return name;
    }
  }
  /** Creates every copy, or none. References get no branch. */
  static async create(git: Workspaces, name: string, branch: string, parts: readonly WorkspacePart[]): Promise<Readonly<{ workspace: RunWorkspace; base: string; /** Files of credentials that the copies do not have. */ secrets: readonly string[] }>> {
    if (parts.length === 1 && parts[0]!.slug === null) {
      const created = await git.create(parts[0]!.root, name, branch);
      return { workspace: new RunWorkspace(git, created.path, branch, parts), base: created.base, secrets: created.secrets };
    }
    const folder = git.prepareGroup(name);
    const workspace = new RunWorkspace(git, folder, branch, parts);
    const commits: string[] = [], secrets: string[] = [];
    try {
      for (const part of parts) { const made = await git.create(part.root, path.join(name, part.slug!), part.write ? branch : null); commits.push(made.base); secrets.push(...made.secrets.map(f => `${part.slug}/${f}`)); }
    } catch (error) {
      for (const part of parts.slice(0, commits.length)) await git.discard(workspace.copy(part), part.write ? branch : null).catch(() => {});
      try { rmdirSync(folder); } catch { /* reported by the next attempt */ }
      throw error;
    }
    return { workspace, base: join(parts, commits), secrets };
  }

  at(part: WorkspacePart): string { return part.slug === null ? this.folder : path.join(this.folder, part.slug); }
  private copy(part: WorkspacePart): Copy { return { folder: this.at(part), root: part.root, branch: part.write ? this.branch : null }; }
  async head(): Promise<string> {
    const commits: string[] = [];
    for (const part of this.parts) commits.push(await this.git.head(this.copy(part)));
    return join(this.parts, commits);
  }

  /** Every folder is where it should be. Checked for all of them before any is touched, so a refusal leaves none half done. */
  private async ready(): Promise<void> { await this.head(); }

  /** Commits what the agent left in the folders it may change. Anything else is undone and reported. */
  async commit(message: string): Promise<Readonly<{ changed: boolean; discarded: readonly string[] }>> {
    await this.ready();
    const discarded = this.removeStrays();
    let changed = false;
    for (const part of this.parts) {
      if (part.write) {
        const { id, dropped } = await this.git.commit(this.copy(part), message);
        changed ||= id !== null;
        discarded.push(...dropped.map(f => `${part.slug ? `${part.slug}/` : ""}${f} (poderia guardar credenciais)`));
      }
      else if (await this.git.dirty(this.copy(part))) {
        discarded.push(`${part.slug}/ (só leitura)`);
        await this.git.restore(this.copy(part));
      }
    }
    return { changed, discarded };
  }
  /** The exact files of the current commits, with nothing else around. */
  async pristine(): Promise<void> { await this.ready(); for (const part of this.parts) await this.git.pristine(this.copy(part)); this.removeStrays(); }
  ignored(part: WorkspacePart, file: string): Promise<boolean> { return this.git.ignored(this.copy(part), file); }
  async rewind(state: string): Promise<void> { await this.ready(); for (const part of this.parts) await this.git.rewind(this.copy(part), commitOf(state, part.slug)); this.removeStrays(); }
  async restore(): Promise<void> {
    await this.ready();
    for (const part of this.parts) await this.git.restore(this.copy(part));
    this.removeStrays();
  }
  /** Keeps apart what the folders have beyond `base`, before it is undone. */
  async keep(base: string, name: string): Promise<Readonly<{ state: string; files: number }> | null> {
    const commits: string[] = [];
    let files = 0;
    for (const part of this.parts) {
      const from = commitOf(base, part.slug), kept = part.write ? await this.git.keep(this.copy(part), from, part.slug ? `${name}/${part.slug}` : name) : null;
      commits.push(kept?.commit ?? from); files += kept?.files ?? 0;
    }
    return files ? { state: join(this.parts, commits), files } : null;
  }
  async take(state: string): Promise<void> { await this.ready(); for (const part of this.parts) if (part.write) await this.git.take(this.copy(part), commitOf(state, part.slug)); }
  /** Joins the current state of the project into every folder that may change. Returns the new starting point and the files in conflict. */
  async bring(base: string, current: (part: WorkspacePart) => Promise<string>): Promise<Readonly<{ base: string; conflicts: readonly string[] }>> {
    await this.ready();
    const commits: string[] = [], conflicts: string[] = [];
    for (const part of this.parts) {
      if (!part.write) { commits.push(commitOf(base, part.slug)); continue; }
      const now = await current(part);
      conflicts.push(...(await this.git.bring(this.copy(part), now)).map(f => part.slug ? `${part.slug}/${f}` : f));
      commits.push(now);
    }
    return { base: join(this.parts, commits), conflicts };
  }
  /** Asked by the person: the copies go, and with `branch` also the work in them. Works even when the project moved. */
  async erase(branch: boolean, run: string): Promise<void> {
    for (const part of this.parts) {
      await this.git.erase({ ...this.copy(part), branch: branch && part.write ? this.branch : null });
      if (part.write) await this.git.forget(part.root, run);
    }
    if (this.parts[0]!.slug !== null) await this.git.erase({ folder: this.folder, root: this.folder, branch: null });
  }
  /** Ends the copies. Only for work that produced nothing to keep. */
  async discard(): Promise<void> {
    for (const part of this.parts) await this.git.discard(this.copy(part), null);
    if (this.parts[0]!.slug !== null) { this.removeStrays(); rmdirSync(this.folder); }
  }
  private removeStrays(): string[] {
    if (this.parts[0]!.slug === null) return [];
    const known = new Set(this.parts.map(p => p.slug));
    const strays = readdirSync(this.folder).filter(name => !known.has(name));
    for (const name of strays) rmSync(path.join(this.folder, name), { recursive: true, force: true });
    return strays;
  }

  async diff(base: string, limit = 300_000): Promise<Readonly<{ files: readonly string[]; patch: string; truncated: boolean }>> {
    const files: string[] = [];
    let patch = "";
    let truncated = false;
    for (const part of this.parts.filter(p => p.write)) {
      const one = await this.git.diff(this.copy(part), commitOf(base, part.slug), Math.max(0, limit - patch.length), part.slug ?? "");
      files.push(...one.files);
      patch += one.patch;
      truncated ||= one.truncated;
    }
    return { files, patch, truncated };
  }
  /** One changed file, by the path that `diff` lists. */
  async file(base: string, name: string) {
    for (const part of this.parts.filter(p => p.write && (p.slug === null || name.startsWith(`${p.slug}/`)))) {
      const found = await this.git.file(this.copy(part), commitOf(base, part.slug), part.slug === null ? name : name.slice(part.slug.length + 1));
      if (found) return found;
    }
    return null;
  }
  /** Writes the operator's version of a file that `file` lists as editable. Not committed yet. */
  async write(base: string, name: string, content: string): Promise<void> {
    if (!(await this.file(base, name))?.editable) throw new GitError("Este arquivo não pode ser editado aqui.");
    const part = this.parts.find(p => p.write && (p.slug === null || name.startsWith(`${p.slug}/`)))!;
    await this.git.write(this.copy(part), part.slug === null ? name : name.slice(part.slug.length + 1), content);
  }
  changes(part: WorkspacePart, base: string) { return this.git.changes(this.copy(part), commitOf(base, part.slug)); }
}

/** A folder with nothing in it, created when missing. Its parent must exist. */
export function newFolder(target: string): () => void {
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat) {
    if (!stat.isDirectory() || readdirSync(target).length) throw new GitError(`Já existe conteúdo em ${target}. Escolha uma pasta nova ou vazia.`);
    return () => {};
  }
  try { mkdirSync(target); } catch { throw new GitError(`Não foi possível criar ${target}. Confira se a pasta acima existe.`); }
  return () => { try { rmdirSync(target); } catch { /* no longer empty */ } };
}
