/**
 * The copy of a project that a conversation reads. Until now each message made a new copy and threw it away,
 * which on a slow disk takes as long as the answer. Here the copy stays with the conversation: the next message
 * uses the same one, and only what changed in the project is brought.
 * The rules are the ones of every question: it is a copy (never the folder of the person), it is only read,
 * and the files of credentials are never in it. Each use begins with the copy put back exactly as the project is.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { MAIN_PART, PART_KINDS, projectParts, slugify, type PartKind } from "../catalog/parts.ts";
import type { Catalog } from "../catalog/registry.ts";
import type { RealExecutor } from "../core/runs/real-executor.ts";
import { isPlainFolder, snapshotFolder } from "../integrations/git/folder.ts";
import { RunWorkspace } from "../integrations/git/run-workspace.ts";
import { git, GitError } from "../integrations/git/workspace.ts";
import { isSecretFile, isSettings } from "../telemetry/secret-files.ts";
import { hideSecrets } from "../telemetry/secrets.ts";

type Part = Readonly<{ slug: string; kind: PartKind; path: string; write: false; root: string }>;
type Held = { projectId: string; made: string; workspace: RunWorkspace; parts: readonly Part[]; busy: boolean; used: number; apart: readonly string[] };
export type OpenCopy = Readonly<{ folder: string; /** The folders, one per line, as the AI is told. */ folders: string; reused: boolean; /** What stayed out of the copy, because it may hold passwords or data of people. */ apart: readonly string[]; /** `ended`: the program and all that it started are over. Without that the copy is left alone, and never used again. */ close: (ended: boolean) => void }>;
const NAME = "conversa-", BRANCH = "sem-branch";

export class Copies {
  private readonly held = new Map<string, Held>();
  private readonly catalog: Catalog;
  private readonly real: RealExecutor;
  private readonly clock: () => number;
  /** How many stay, and for how long without use. */
  private readonly most: number;
  private readonly idleMs: number;
  constructor(catalog: Catalog, real: RealExecutor, clock: () => number = Date.now, most = 3, idleMs = 30 * 60_000) { this.catalog = catalog; this.real = real; this.clock = clock; this.most = most; this.idleMs = idleMs; }

  /** At the start: what a closed program left. Nobody is using them. It does not hold the start. */
  sweep(): void {
    const at = this.real.workspaces.at; let names: string[] = [];
    try { names = readdirSync(at).filter(n => n.startsWith(NAME)); } catch { /* nothing was ever copied */ }
    for (const name of names) void rm(path.join(at, name), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
  private partsOf(projectId: string): Part[] {
    const project = this.catalog.project(projectId), ws = this.real.workspaces;
    // An extra folder that is gone does not stop a question.
    return projectParts(project).filter(p => p.id === MAIN_PART || existsSync(p.path)).map(p => ({ slug: slugify(p.name), kind: p.kind, path: p.path, write: false as const,
      root: isPlainFolder(p.path) ? ws.folderRepository(p.id === MAIN_PART ? project.id : `${project.id}-${p.id}`) : p.path }));
  }
  /** The copy of this conversation, as the project is now. `key`: the conversation. */
  async open(key: string, projectId: string): Promise<OpenCopy> {
    if (!/^[\w-]{1,40}$/.test(key)) throw new Error("Invalid copy key");
    const parts = this.partsOf(projectId), made = JSON.stringify(parts.map(p => [p.slug, p.root]));
    const plain: string[] = [];
    for (const part of parts) if (part.root !== part.path) plain.push(...(await snapshotFolder(part.path, part.root)).map(f => parts.length > 1 ? `${part.slug}/${f}` : f));
    let held = this.held.get(key), reused = false;
    if (held?.busy) throw new GitError("A cópia desta conversa ainda está em uso. Espere a resposta anterior terminar.");
    if (held && (held.projectId !== projectId || held.made !== made)) { await this.end(key); held = undefined; }
    if (held) try { await this.refresh(held); reused = true; } catch { await this.end(key); held = undefined; }
    if (!held) {
      const name = `${NAME}${key}`;
      // What a start that was cut left, here and in what Git remembers of the project.
      await RunWorkspace.reclaim(this.real.workspaces, name, BRANCH, parts.map(p => ({ ...p })));
      for (const part of parts) await git(part.root, ["worktree", "prune"]).catch(() => {});
      const { workspace, secrets } = await RunWorkspace.create(this.real.workspaces, name, BRANCH, parts);
      held = { projectId, made, workspace, parts, busy: false, used: 0, apart: secrets.map(f => parts.length > 1 ? f : f.replace(/^[^/]+\//, "")) }; this.held.set(key, held);
    }
    held.busy = true; held.used = this.clock();
    void this.trim(key);
    const mine = held;
    // Only in the copy, and at each question, because it goes back to what the project has. A copy that could not be cleaned is not lent.
    try { for (const part of parts) await hideIn(mine.workspace.at(part)); } catch (e) { mine.busy = false; await this.end(key); throw e; }
    return { folder: mine.workspace.folder, reused, apart: [...new Set([...plain, ...mine.apart])], folders: parts.map(p => `- ${p.slug}/ (${PART_KINDS[p.kind]})`).join("\n"),
      close: ended => { mine.busy = false; mine.used = this.clock(); if (!ended && this.held.get(key) === mine) this.held.delete(key); } };
  }
  /** Back to exactly what the project has now. Throws when it is safer to make a new one. */
  private async refresh(held: Held): Promise<void> {
    const { workspace, parts } = held;
    // Whatever was left in it goes away, and the files of credentials are taken out again.
    await workspace.restore();
    const now: string[] = []; let moved = false;
    for (const part of parts) {
      const head = (await git(part.root, ["rev-parse", "HEAD"])).trim(), mine = (await git(workspace.at(part), ["rev-parse", "HEAD"])).trim();
      now.push(`${part.slug}=${head}`);
      if (head === mine) continue;
      moved = true;
      // A new version that brings a file of credentials: only a copy made from nothing is sure of never writing it.
      if ((await git(part.root, ["ls-tree", "-r", "--name-only", "-z", head], {}, 256 * 1024 * 1024)).split("\0").some(f => f && isSecretFile(f))) throw new GitError("refazer");
    }
    if (moved) await workspace.rewind(now.join(";"));
  }
  private async end(key: string): Promise<void> {
    const held = this.held.get(key); if (!held || held.busy) return;
    this.held.delete(key);
    try { await held.workspace.discard(); } catch { /* the next start takes it away */ }
  }
  /** The ones that nobody used for long, and the oldest when they are many. */
  private async trim(keep: string): Promise<void> {
    const now = this.clock(), free = [...this.held].filter(([k, h]) => k !== keep && !h.busy).sort((a, b) => a[1].used - b[1].used);
    for (const [k, h] of free) if (now - h.used > this.idleMs || this.held.size > this.most) await this.end(k);
  }
  /** The conversation was removed, or the Primorion is closing. */
  async drop(key: string): Promise<void> { await this.end(key); }
  has(key: string): boolean { return this.held.has(key); }
}
/** The settings of the project keep their shape, and lose the values of the passwords. */
export async function hideIn(folder: string): Promise<string[]> {
  const done: string[] = [];
  for (const name of (await git(folder, ["ls-files", "-z"], {}, 256 * 1024 * 1024)).split("\0").filter(f => f && isSettings(f))) {
    const file = path.join(folder, ...name.split("/")), at = lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile() || at.size > 2_000_000) continue;
    const text = readFileSync(file, "utf8"), clean = hideSecrets(text);
    if (clean !== text) { writeFileSync(file, clean); done.push(name); }
  }
  return done;
}
