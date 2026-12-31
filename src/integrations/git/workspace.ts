/**
 * Git worktrees owned by the Primorion. Each real run works on its own branch
 * and folder; the operator's checkout is never edited, and nothing is merged
 * or pushed. A worktree separates changes, it is not a security sandbox.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { reducedEnvironment } from "../../execution/supervisor/supervisor.ts";
import { emptyTemplate, MAX_CHECKED, newSecrets } from "../../core/runs/credential-check.ts";
import { isSecretFile, isTemplate } from "../../telemetry/secret-files.ts";
import { redactSecrets } from "../../telemetry/secrets.ts";

/** `code` and `stdout` are there when Git ran and answered no, as in a conflict. */
export class GitError extends Error { code?: unknown; stdout?: string; }

/** Repository hooks and file watchers are programs; none of them runs here. The path never exists, also in Git for Windows. */
export const SAFE = ["-c", "core.longpaths=true", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "commit.gpgSign=false", "-c", "merge.verifySignatures=false"];
export const IDENTITY = ["-c", "user.name=Primorion", "-c", "user.email=agent-harness@localhost"];

export const git = async (cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = {}, maxBuffer = 16 * 1024 * 1024): Promise<string> =>
  (await gitBytes(cwd, args, env, maxBuffer)).toString("utf8");
export async function gitBytes(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = {}, maxBuffer = 64 * 1024 * 1024): Promise<Buffer> {
  const { error, stdout, stderr } = await start(cwd, args, { ...env, ...await withoutFilters(cwd, args) }, maxBuffer);
  if (error) throw Object.assign(new GitError(redactSecrets((stderr.toString("utf8") || error.message).trim().split("\n").slice(0, 3).join(" ").slice(0, 500))), { code: error.code, stdout: stdout.toString("utf8") });
  return stdout;
}
/** Windows looks for a program first in the folder where it works, which here is a project of anyone. This turns that off, also for what Git itself opens. */
process.env.NoDefaultCurrentDirectoryInExePath = "1";
let known = "";
const isFile = (file: string) => { try { return statSync(file).isFile(); } catch { return false; } };
/** The Git installed in the computer, by its whole path, and never one that is inside the folder where it will work. */
export function locateGit(cwd: string, windows = process.platform === "win32"): string | null {
  const outside = (file: string) => { const way = path.relative(cwd, file); return way.startsWith("..") || path.isAbsolute(way); };
  if (known && outside(known) && isFile(known)) return known;
  const folders = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(p => path.isAbsolute(p));
  known = folders.map(f => path.join(f, windows ? "git.exe" : "git")).find(f => outside(f) && isFile(f)) ?? "";
  return known || null;
}
type Answer = Readonly<{ error: (Error & { code?: unknown }) | null; stdout: Buffer; stderr: Buffer }>;
function start(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv, maxBuffer: number): Promise<Answer> {
  const program = locateGit(cwd);
  if (!program) return Promise.reject(new GitError("Não encontrei o Git neste computador (ENOENT). Instale pelo Diagnóstico."));
  return new Promise(done => {
    execFile(program, [...SAFE, ...args], {
      cwd, maxBuffer, timeout: 120_000, windowsHide: true, encoding: "buffer",
      env: { ...reducedEnvironment(), NoDefaultCurrentDirectoryInExePath: "1", ...env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_PAGER: "cat" },
    }, (error, stdout, stderr) => done({ error, stdout, stderr }));
  });
}

/** Commands that pass the files through the filters of the settings. */
const FILTERED = new Set(["status", "add", "reset", "worktree", "commit", "rm", "checkout-index", "checkout", "read-tree", "merge", "merge-tree", "stash", "clean"]);
const LFS = /^git-lfs (?:clean -- %f|smudge (?:--skip )?-- %f|filter-process(?: --skip)?)$/;
/** What Git does by itself with two versions of a text. */
const PLAIN_MERGE = "git merge-file --marker-size=%L %A %O %B";
/** The settings kept inside a repository, or in the one behind a copy. Null when they are not where they usually are. */
function ownSettings(cwd: string): string | null {
  try {
    let store = path.join(cwd, ".git");
    if (lstatSync(store).isFile()) { const there = path.resolve(cwd, /^gitdir: (.+)$/m.exec(readFileSync(store, "utf8"))![1]!.trim()); store = path.resolve(there, readFileSync(path.join(there, "commondir"), "utf8").trim()); }
    return readFileSync(path.join(store, "config"), "utf8");
  } catch { return null; }
}
/**
 * A filter is a program that Git runs on the files. One written in the settings of the project came with its folder, and would
 * run just by looking at it: it is switched off here. So is a program that joins two versions. The ones of the computer stay, and Git LFS too.
 */
export async function withoutFilters(cwd: string, args: readonly string[]): Promise<NodeJS.ProcessEnv> {
  if (!FILTERED.has(args.find((a, i) => !a.startsWith("-") && args[i - 1] !== "-c") ?? "")) return {};
  const text = ownSettings(cwd);
  if (text !== null && !/\[\s*(?:filter|merge|include)|worktreeconfig/i.test(text)) return {};
  const { error, stdout, stderr } = await start(cwd, ["config", "--show-scope", "--null", "--get-regexp", "^(filter\\..*\\.(clean|smudge|process)|merge\\..*\\.driver)$"], {}, 1024 * 1024);
  if (error && error.code !== 1 && !/not in a git directory/i.test(stderr.toString("utf8"))) throw new GitError("Não consegui conferir as configurações do Git deste projeto. Atualize o Git pelo Diagnóstico e tente de novo.");
  const parts = stdout.toString("utf8").split("\0"), off = new Map<string, string>();
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const cut = parts[i + 1]!.indexOf("\n"), key = cut < 0 ? parts[i + 1]! : parts[i + 1]!.slice(0, cut), value = cut < 0 ? "" : parts[i + 1]!.slice(cut + 1), name = key.slice("filter.".length, key.lastIndexOf("."));
    if (!["local", "worktree"].includes(parts[i]!) || LFS.test(value)) continue;
    if (key.startsWith("merge.")) { off.set(key, PLAIN_MERGE); continue; }
    for (const kind of ["clean", "smudge", "process"]) off.set(`filter.${name}.${kind}`, "");
    off.set(`filter.${name}.required`, "false");
  }
  return Object.fromEntries([["GIT_CONFIG_COUNT", String(off.size)], ...[...off].flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])]);
}

export type RepositoryState = Readonly<{ status: "ready" | "no-commits" | "not-a-repository" | "inside-another"; branch: string | null; dirty: boolean; /** Files of credentials that this repository keeps. They stay out of the copies. */ secrets?: readonly string[] }>;
export async function inspectRepository(root: string): Promise<RepositoryState> {
  if (!existsSync(path.join(root, ".git"))) {
    const outer = await git(root, ["rev-parse", "--show-toplevel"]).catch(() => null);
    return { status: outer ? "inside-another" : "not-a-repository", branch: null, dirty: false };
  }
  const branch = (await git(root, ["symbolic-ref", "--short", "-q", "HEAD"]).catch(() => "")).trim() || null;
  const dirty = (await git(root, ["status", "--porcelain", "--ignore-submodules=dirty"])).trim() !== "";
  const head = await git(root, ["rev-parse", "--verify", "HEAD"]).catch(() => null);
  return { status: head ? "ready" : "no-commits", branch, dirty, ...(head ? { secrets: (await listed(root)).filter(isSecretFile) } : {}) };
}

const listed = async (folder: string, ...more: string[]) => (await git(folder, ["ls-files", "-z", ...more], {}, 256 * 1024 * 1024)).split("\0").filter(Boolean);
/** A few at a time: Windows limits the size of a command. */
async function each(names: readonly string[], work: (some: readonly string[]) => Promise<unknown>): Promise<void> { for (let i = 0; i < names.length; i += 100) await work(names.slice(i, i + 100)); }

/** First commit of a new project folder, on explicit request. Files of credentials stay out of it, in the .gitignore, and are given back to be shown. */
export async function initializeRepository(root: string, /** Who signs it: the person, when it is the person who begins. */ who: readonly string[] = IDENTITY): Promise<readonly string[]> {
  const state = await inspectRepository(root);
  if (state.status === "ready") throw new GitError("A pasta já é um repositório com commits.");
  if (state.status === "inside-another") throw new GitError("A pasta fica dentro de outro repositório. Escolha uma pasta separada.");
  if (state.status === "not-a-repository") await git(root, ["init", "-b", "main"]);
  const rules = path.join(root, ".gitignore");
  // Found before anything is added: Git keeps the content of a file from the moment it is added, also if it leaves later.
  const secret = [...new Set([...await listed(root, "--others", "--exclude-standard"), ...await listed(root)])].filter(isSecretFile);
  if (secret.length) {
    if (lstatSync(rules, { throwIfNoEntry: false })?.isFile() === false) throw new GitError("O .gitignore desta pasta não é um arquivo comum, e sem ele as senhas iriam para o Git. Nada foi feito.");
    const now = existsSync(rules) ? readFileSync(rules, "utf8") : "";
    appendFileSync(rules, `${now && !now.endsWith("\n") ? "\n" : ""}${now ? "\n" : ""}# Podem guardar senhas. O Primorion deixou fora do Git.\n.env\n.env.*\n!.env.example\n${secret.map(f => `/${f.replace(/[\\*?[\]!# ]/g, "\\$&")}`).join("\n")}\n`);
  }
  await git(root, ["add", "-A"]);
  // Another .gitignore, in a folder below, may bring one back.
  await each((await listed(root)).filter(isSecretFile), some => git(root, ["rm", "--cached", "-q", "-f", "--", ...some.map(f => `:(literal)${f}`)]));
  if ((await listed(root)).some(isSecretFile)) throw new GitError("Não consegui deixar os arquivos de senha fora do Git. Nenhum commit foi feito.");
  await git(root, [...who, "commit", "--allow-empty", "-m", "Início do projeto"]);
  return secret;
}

function plainText(bytes: Uint8Array): boolean {
  try { return !new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\0"); } catch { return false; }
}
/** One working copy: its folder, the project behind it and the branch reserved for it. Null for a reference, which has no branch. */
export type Copy = Readonly<{ folder: string; root: string; branch: string | null }>;
type Change = Readonly<{ path: string; before: string | null; after: string | null; link: boolean }>;
/** Larger than this, a file cannot be searched for credentials. */
const MAX_FILE = 64 * 1024 * 1024;

export class Workspaces {
  private readonly directory: string;
  get at(): string { return this.directory; }
  /** History of a project that is a plain folder, see folder.ts. */
  folderRepository(projectId: string): string { return path.join(this.directory, "_pastas", projectId); }
  constructor(directory: string) {
    if (!path.isAbsolute(directory)) throw new Error("Workspaces directory must be absolute");
    this.directory = directory;
  }

  /** Without a branch the copy is only a reference. */
  async create(root: string, name: string, branch: string | null): Promise<Readonly<{ path: string; base: string; /** Files of credentials of the project that are not in the copy. */ secrets: readonly string[] }>> {
    const state = await inspectRepository(root);
    if (state.status !== "ready") throw new GitError("O projeto precisa ser um repositório Git com ao menos um commit.");
    if (!lstatSync(path.join(root, ".git")).isDirectory()) throw new GitError("Vincule o repositório principal, não uma worktree ou submódulo.");
    mkdirSync(this.directory, { recursive: true });
    const folder = path.join(realpathSync.native(this.directory), name);
    if (existsSync(folder)) throw new GitError(`A pasta de trabalho já existe: ${folder}`);
    const base = (await git(root, ["rev-parse", "HEAD"])).trim();
    const secrets = (await git(root, ["ls-tree", "-r", "--name-only", "-z", base])).split("\0").filter(f => f && isSecretFile(f));
    await git(root, ["worktree", "add", ...(secrets.length ? ["--no-checkout"] : []), ...(branch ? ["-b", branch] : ["--detach"]), folder, base]);
    // The files are written only after the ones of credentials were marked: they are never on the disk of the copy, not even for a moment.
    if (secrets.length) { await git(folder, ["read-tree", "HEAD"]); await this.hide(folder); await git(folder, ["checkout-index", "-a", "-f", "-q", "-u"]); }
    return { path: folder, base, secrets };
  }
  /**
   * Keeps the files of credentials of the project out of the folder of the copy. Git remembers them as they are, so the result
   * neither changes nor removes them. Needed again whenever what Git remembers changes. What the agent wrote in their place goes away.
   */
  private async hide(folder: string): Promise<readonly string[]> {
    const secret = (await listed(folder)).filter(isSecretFile);
    await each(secret, some => git(folder, ["update-index", "--skip-worktree", "--", ...some]));
    const written = new Set<string>();
    for (const f of secret) {
      // One step at a time, and never through a link: a folder of the copy that points to the project would lead to the file of the person.
      const steps = f.split("/");
      for (let i = 1; i <= steps.length; i++) {
        const name = steps.slice(0, i).join("/"), stat = lstatSync(path.join(folder, ...steps.slice(0, i)), { throwIfNoEntry: false });
        if (!stat) break;
        if (i < steps.length && stat.isDirectory()) continue;
        rmSync(path.join(folder, ...steps.slice(0, i)), { recursive: true, force: true });
        written.add(name);
        break;
      }
    }
    return [...written];
  }
  /**
   * The files of credentials in the result are always the ones of the project. The agent does not see them, so taking one out of
   * Git, or committing without it, is never a decision about it, and joining that result would erase the file of the person.
   */
  private async keepSecrets(folder: string, from: string): Promise<Readonly<{ files: ReadonlySet<string>; changed: boolean }>> {
    const entries = async (args: string[]) => new Map((await git(folder, args, {}, 256 * 1024 * 1024)).split("\0").filter(Boolean).map(l => { const cut = l.indexOf("\t"); return [l.slice(cut + 1), l.slice(0, cut)] as const; }).filter(([f]) => isSecretFile(f)));
    const wanted = await entries(["ls-tree", "-r", "-z", from]);
    const now = wanted.size ? await entries(["ls-files", "-s", "-z"]) : new Map<string, string>();
    let changed = false;
    for (const [file, about] of wanted) {
      const [mode, kind, id] = about.split(" ") as [string, string, string];
      if (kind !== "blob" || now.get(file) === `${mode} ${id} 0`) continue;
      await git(folder, ["update-index", "--add", "--replace", "--cacheinfo", `${mode},${id},${file}`]);
      changed = true;
    }
    return { files: new Set(wanted.keys()), changed };
  }
  /** The last point that the copy and the project have in common. */
  private async common(folder: string, root: string): Promise<string> {
    const at = (await git(root, ["rev-parse", "HEAD"])).trim();
    return (await git(folder, ["merge-base", "HEAD", at]).catch(() => "")).trim() || "HEAD";
  }

  /**
   * What a preparation that was cut in the middle left behind: the run was never told of it, so nobody worked there.
   * The branch only goes when it holds nothing of its own.
   */
  async reclaim(root: string, name: string, branch: string | null): Promise<void> {
    await this.erase({ folder: path.join(realpathSync.native(this.directory), name), root, branch: null });
    if (branch && (await git(root, ["rev-list", "--count", `refs/heads/${branch}`, "--not", "HEAD"]).catch(() => "1")).trim() === "0") await git(root, ["branch", "-D", branch]).catch(() => {});
  }
  has(name: string): boolean { return existsSync(path.join(this.directory, name)); }
  /** Removes a copy even when the project behind it moved or is gone. Never anything outside the folder of the copies. */
  async erase({ folder, root, branch }: Copy): Promise<void> {
    if (existsSync(folder)) {
      const owner = realpathSync.native(this.directory), parent = path.dirname(realpathSync.native(folder));
      if (parent !== owner && path.dirname(parent) !== owner) throw new GitError("Esta pasta não é uma cópia de trabalho do Primorion. Nada foi apagado.");
      try { this.linked(folder, root); await git(root, ["worktree", "remove", "--force", folder]); } catch { rmSync(folder, { recursive: true, force: true, maxRetries: 3 }); }
    }
    if (!existsSync(path.join(root, ".git"))) return;
    await git(root, ["worktree", "prune"]).catch(() => {});
    if (branch) await git(root, ["branch", "-D", branch]).catch(() => {});
  }

  /** Folder that will hold the copies of a project with several folders. */
  prepareGroup(name: string): string {
    mkdirSync(this.directory, { recursive: true });
    const folder = path.join(realpathSync.native(this.directory), name);
    try { mkdirSync(folder); } catch { throw new GitError(`A pasta de trabalho já existe: ${folder}`); }
    return folder;
  }
  async dirty(copy: Copy): Promise<boolean> { await this.own(copy); const { folder } = copy; return (await git(folder, ["status", "--porcelain"])).trim() !== ""; }
  /** Removes a copy created here and, when given, the branch created with it. */
  async discard({ folder, root }: Copy, branch: string | null): Promise<void> {
    this.linked(folder, root);
    await git(root, ["worktree", "remove", "--force", folder]);
    if (branch) await git(root, ["branch", "-D", branch]);
  }

  /**
   * Checked before any Git command in the folder: it was created by this class
   * and its `.git` file still points to the project. An agent that redirected
   * it could otherwise make Git run programs from another configuration.
   */
  private linked(folder: string, root: string): void {
    try {
      const pointer = path.join(folder, ".git");
      const target = /^gitdir: (.+)$/.exec(readFileSync(pointer, "utf8").trim())?.[1];
      const owner = realpathSync.native(this.directory);
      const parent = path.dirname(realpathSync.native(folder));
      if (lstatSync(pointer).isFile() && target && (parent === owner || path.dirname(parent) === owner) &&
          path.dirname(realpathSync.native(target)) === realpathSync.native(path.join(root, ".git", "worktrees")) &&
          // Git keeps the way back too: the copy of another run of the same project is not this one.
          realpathSync.native(readFileSync(path.join(target, "gitdir"), "utf8").trim()) === realpathSync.native(pointer)) return;
    } catch { /* reported below */ }
    throw new GitError("A pasta de trabalho não corresponde mais ao projeto. Nada foi executado nela.");
  }

  /**
   * Also checked right before writing: HEAD is still on the branch reserved for
   * the run. The same commit on another branch is not enough, because what is
   * recorded or undone would move that branch. Links between branches are followed.
   */
  private async own({ folder, root, branch }: Copy): Promise<void> {
    this.linked(folder, root);
    const expected = branch === null ? "HEAD" : `refs/heads/${branch}`;
    const found = (await git(folder, ["rev-parse", "--symbolic-full-name", "HEAD"])).trim();
    if (found !== expected) throw new GitError(`A cópia de trabalho está em ${found === "HEAD" ? "um commit sem ramo" : `“${found.replace("refs/heads/", "")}”`}, e não ${branch === null ? "no commit de referência" : `no ramo deste pedido, “${branch}”`}. Nada foi gravado nem desfeito. Volte ${folder} para ${branch === null ? "o commit original" : "o ramo certo"} e tente de novo.`);
  }

  async head(copy: Copy): Promise<string> { await this.own(copy); const { folder } = copy; return (await git(folder, ["rev-parse", "HEAD"])).trim(); }

  /** Commits everything the agent left. `id` is null when nothing changed, and `dropped` is what was left out for holding credentials. */
  async commit(copy: Copy, message: string): Promise<Readonly<{ id: string | null; dropped: readonly string[] }>> {
    await this.own(copy); const { folder } = copy;
    const { files: own } = await this.keepSecrets(folder, await this.common(folder, copy.root));
    const hidden = await this.hide(folder);
    await git(folder, ["add", "-A"]);
    if (!(await git(folder, ["status", "--porcelain"])).trim()) return { id: null, dropped: hidden };
    const dropped = [...hidden, ...await this.keepClean(folder, own)];
    if (!(await git(folder, ["diff", "--cached", "--name-only"])).trim()) return { id: null, dropped };
    await this.own(copy);
    await git(folder, [...IDENTITY, "commit", "-m", message]);
    return { id: await this.head(copy), dropped };
  }

  /** Keeps the unfinished work of a refused stage in a commit apart, on no branch, without what could be a credential. Null when there is nothing to keep. */
  async keep(copy: Copy, base: string, name: string): Promise<Readonly<{ commit: string; files: number }> | null> {
    await this.own(copy); const { folder, root } = copy;
    await this.hide(folder);
    const index = path.join(root, ".git", `guardar-${randomUUID()}`), env = { GIT_INDEX_FILE: index };
    try {
      await git(folder, ["read-tree", "HEAD"], env);
      await git(folder, ["add", "-A"], env);
      let files = 0;
      for (const change of await this.list(folder, ["--cached", base], env)) {
        let safe = !change.link && !isSecretFile(change.path);
        if (safe && change.after !== null) try {
          const { before, after } = await this.both(folder, change);
          safe = after!.length <= MAX_CHECKED && !newSecrets(before, after!) && !(isTemplate(change.path) && emptyTemplate(after!.toString("utf8")) !== null);
        } catch { safe = false; }
        if (safe) files++; else await git(folder, ["reset", "-q", "HEAD", "--", change.path], env);
      }
      if (!files) return null;
      const tree = (await git(folder, ["write-tree"], env)).trim(), commit = (await git(folder, [...IDENTITY, "commit-tree", tree, "-p", base, "-m", "Trabalho de uma etapa desfeita"])).trim();
      await git(folder, ["update-ref", `refs/primorion/desfeito/${name}`, commit]);
      return { commit, files };
    } finally { rmSync(index, { force: true }); rmSync(`${index}.lock`, { force: true }); }
  }
  /** The kept work of one run. */
  async forget(root: string, run: string): Promise<void> {
    if (existsSync(path.join(root, ".git"))) for (const ref of (await git(root, ["for-each-ref", "--format=%(refname)", "refs/primorion/desfeito"]).catch(() => "")).split("\n")) if (ref.startsWith(`refs/primorion/desfeito/${run}-`)) await git(root, ["update-ref", "-d", ref]).catch(() => {});
  }
  /** Puts kept work back in the folder. Not committed yet. */
  async take(copy: Copy, commit: string): Promise<void> { await this.own(copy); await git(copy.folder, ["read-tree", "--reset", "-u", commit]); await this.hide(copy.folder); }

  /** Joins what the project has now into the copy, and returns the files where both changed the same place. The marks stay in them, for the agent to solve. */
  async bring(copy: Copy, from: string): Promise<readonly string[]> {
    await this.own(copy); const { folder } = copy;
    const joining = async () => (await git(folder, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).catch(() => "")).trim() !== "";
    let conflicts: string[] = [];
    try { await git(folder, [...IDENTITY, "merge", "--no-ff", "--no-commit", from]); }
    catch (error) {
      if (!await joining()) throw error;
      conflicts = (await git(folder, ["diff", "--name-only", "--diff-filter=U", "-z"])).split("\0").filter(Boolean);
    }
    if (await joining()) { await git(folder, ["add", "-A"]); await git(folder, [...IDENTITY, "commit", "-m", "Junta a pasta atual do projeto"]); }
    if ((await this.keepSecrets(folder, from)).changed) await git(folder, [...IDENTITY, "commit", "-m", "Mantém os arquivos de senha do projeto"]);
    await this.hide(folder);
    return conflicts;
  }

  /** What changed, as Git recorded it. A side is null only when Git says that there is no file there. */
  private async list(folder: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): Promise<Change[]> {
    const raw = (await git(folder, ["diff", "--raw", "-z", "--no-renames", "--no-abbrev", "--no-ext-diff", "--ignore-submodules=none", ...args], env, MAX_FILE)).split("\0").filter(Boolean);
    const found: Change[] = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const [oldMode, newMode, before, after] = raw[i]!.slice(1).split(" ") as [string, string, string, string];
      // Another repository inside this one has no content here before; after, it could not be searched.
      found.push({ path: raw[i + 1]!, before: /^(000000|160000)$/.test(oldMode) ? null : before, after: newMode === "000000" ? null : after, link: newMode === "160000" });
    }
    return found;
  }
  /** Content of one side. A failure is never taken for an absent file: whoever asked has to stop. */
  private async read(folder: string, name: string, id: string): Promise<Buffer> {
    try { return await gitBytes(folder, ["cat-file", "blob", id], {}, MAX_FILE); }
    catch { throw new GitError(`Não consegui ler ${name} para conferir se tem credencial. O arquivo pode ser grande demais ou estar danificado. Nada foi aceito sem essa conferência.`); }
  }
  private async both(folder: string, change: Change): Promise<Readonly<{ before: Buffer | null; after: Buffer | null }>> {
    if (change.link) throw new GitError(`${change.path} é outro repositório Git dentro da cópia de trabalho, e o conteúdo dele não pode ser conferido.`);
    // Of a removed file only the name matters.
    if (change.after === null) return { before: null, after: null };
    return { before: change.before === null ? null : await this.read(folder, change.path, change.before), after: await this.read(folder, change.path, change.after) };
  }

  /** What is about to be recorded, without credentials: a commit keeps them forever, even if a later one removes the file. */
  private async keepClean(folder: string, own: ReadonlySet<string>): Promise<string[]> {
    const exposed: string[] = [], dropped: string[] = [];
    for (const change of await this.list(folder, ["--cached"])) {
      const name = change.path;
      if (change.after === null || own.has(name)) continue;
      if (isSecretFile(name) && change.before === null && !change.link) {
        await git(folder, ["rm", "--cached", "-q", "--", `:(literal)${name}`]);
        rmSync(path.join(folder, ...name.split("/")), { force: true });
        dropped.push(name);
        continue;
      }
      const content = await this.both(folder, change), { before } = content;
      let after = content.after!;
      if (after.length > MAX_CHECKED) throw new GitError(`${name} é grande demais para conferir se tem credencial. Nada foi gravado.`);
      const clean = isTemplate(name) ? emptyTemplate(after.toString("utf8")) : null;
      if (clean !== null) {
        writeFileSync(path.join(folder, ...name.split("/")), clean);
        await git(folder, ["add", "--", `:(literal)${name}`]);
        after = Buffer.from(clean);
        dropped.push(`valores preenchidos em ${name}`);
      }
      if (newSecrets(before, after)) exposed.push(name);
    }
    if (exposed.length) throw new GitError(`Parece haver uma credencial de verdade em ${exposed.slice(0, 5).join(", ")}. Nada foi gravado.`);
    return dropped;
  }

  /** Exactly the last commit: ignored files, which no one sees in the changes, go too. */
  async pristine(copy: Copy): Promise<void> {
    await this.own(copy); const { folder } = copy;
    await git(folder, ["reset", "--hard", "HEAD"]);
    await this.hide(folder);
    await git(folder, ["clean", "-ffdx"]);
    if ((await git(folder, ["status", "--porcelain", "--ignored"])).trim()) throw new GitError("Não foi possível limpar a cópia de trabalho antes dos testes.");
  }
  /** Whether a .gitignore of the project keeps this path out. Rules of this computer do not count. */
  async ignored(copy: Copy, file: string): Promise<boolean> {
    await this.own(copy); const { folder } = copy;
    const line = await git(folder, ["check-ignore", "-v", "--no-index", "--", file]).catch(() => "");
    const [, source, rule] = /^(.*?):\d+:(.*?)\t/.exec(line) ?? [];
    return !!source && /(^|\/)\.gitignore$/.test(source) && !rule!.startsWith("!");
  }
  /** Undoes commits of a stage whose result was refused. */
  async rewind(copy: Copy, commit: string): Promise<void> { await this.own(copy); const { folder } = copy; await git(folder, ["reset", "--hard", commit]); await this.hide(folder); await git(folder, ["clean", "-fd"]); }

  /** Back to the last commit. Ignored files, such as installed packages, stay. */
  async restore(copy: Copy): Promise<void> {
    await this.own(copy); const { folder } = copy;
    await git(folder, ["reset", "--hard", "HEAD"]);
    await this.hide(folder);
    await git(folder, ["clean", "-fd"]);
  }

  async diff(copy: Copy, base: string, limit = 300_000, label = ""): Promise<Readonly<{ files: readonly string[]; patch: string; truncated: boolean }>> {
    await this.own(copy); const { folder } = copy;
    const files = (await git(folder, ["-c", "core.quotePath=false", "diff", "--name-status", "--no-renames", "--no-ext-diff", `${base}..HEAD`])).trim().split("\n").filter(Boolean)
      .map(line => label ? line.replace(/\t/g, `\t${label}/`) : line);
    const patch = await git(folder, ["-c", "core.quotePath=false", "diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", ...(label ? [`--src-prefix=a/${label}/`, `--dst-prefix=b/${label}/`] : []), `${base}..HEAD`], {}, 64 * 1024 * 1024);
    return { files, patch: redactSecrets(patch.slice(0, limit)), truncated: patch.length > limit };
  }

  /** One changed file, in full. Null when the run did not change it. */
  async file(copy: Copy, base: string, name: string, limit = 1_000_000) {
    await this.own(copy); const { folder } = copy;
    const change = (await this.list(folder, [`${base}..HEAD`])).find(c => c.path === name);
    if (!name || !change) return null;
    const sides = change.link ? [] : [change.before, change.after];
    const sizes = await Promise.all(sides.map(async id => id === null ? 0 : Number(await git(folder, ["cat-file", "-s", id]))));
    if (sizes.some(size => size > limit)) return { before: null, after: null, patch: "", tooBig: true, editable: false, image: null };
    const [before = null, after = null] = await Promise.all(sides.map(id => id === null ? null : this.read(folder, name, id)));
    const patch = await git(folder, ["diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", `${base}..HEAD`, "--", `:(literal)${name}`], {}, 64 * 1024 * 1024);
    const text = (bytes: Uint8Array | null) => bytes && redactSecrets(Buffer.from(bytes).toString("utf8"));
    const kind = /\.(png|jpe?g|webp|gif)$/i.exec(name)?.[1]?.toLowerCase();
    if (kind) return { before: null, after: null, patch: "", tooBig: false, editable: false, image: after && `data:image/${kind === "jpg" ? "jpeg" : kind};base64,${Buffer.from(after).toString("base64")}` };
    // What the screen shows must be exactly what is in the file, or saving it would write the redaction.
    return { before: text(before), after: text(after), patch: redactSecrets(patch), tooBig: false, editable: after !== null && plainText(after) && text(after) === Buffer.from(after).toString("utf8") && (await git(folder, ["ls-tree", "HEAD", "--", `:(literal)${name}`])).startsWith("100"), image: null as string | null };
  }

  /** The operator's own version of one changed text file. Line endings and the initial mark of the file are kept. */
  async write(copy: Copy, name: string, content: string): Promise<void> {
    await this.own(copy); const { folder } = copy;
    const file = path.join(folder, ...name.split("/"));
    if (path.relative(realpathSync.native(folder), realpathSync.native(path.dirname(file))).split(path.sep)[0] === ".." || !lstatSync(file).isFile()) throw new GitError(`${name} não pode ser editado aqui.`);
    const old = readFileSync(file, "utf8");
    const lines = content.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
    writeFileSync(file, (old.startsWith("\uFEFF") ? "\uFEFF" : "") + (old.includes("\r\n") ? lines.replaceAll("\n", "\r\n") : lines));
  }

  /** Changed files with their content before and after, and every file of the result. */
  async changes(copy: Copy, base: string) {
    await this.own(copy); const { folder } = copy;
    const all = (await git(folder, ["ls-tree", "-r", "--name-only", "-z", "HEAD"])).split("\0").filter(Boolean);
    const changed = [];
    for (const change of await this.list(folder, [`${base}..HEAD`])) changed.push({ path: change.path, ...await this.both(folder, change) });
    return { changed, all };
  }
}
