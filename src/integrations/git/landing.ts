/**
 * Brings an approved result into a project with Git: a merge in the branch that is open, asked by the person.
 * Nothing is sent anywhere. A folder with changes that are not in a commit is refused, so that every merge can be taken back.
 */
import { existsSync, lstatSync } from "node:fs";
import path from "node:path";
import { isSecretFile } from "../../telemetry/secret-files.ts";
import { git, GitError, IDENTITY, inspectRepository } from "./workspace.ts";

export type MergeResult = Readonly<{ root: string; candidate: string; message: string }>;
export type MergePreview = Readonly<{ files: number; conflicts: readonly string[]; refusal: string | null }>;
const names = (text: string) => text.split("\0").filter(Boolean);
const head = async (root: string) => (await git(root, ["rev-parse", "HEAD"])).trim();

/** Something is already at this path, or is a file where one of its folders would be. */
function inTheWay(root: string, file: string, known: ReadonlySet<string>): boolean {
  const steps = file.split("/");
  for (let i = 1; i <= steps.length; i++) {
    const stat = lstatSync(path.join(root, ...steps.slice(0, i)), { throwIfNoEntry: false });
    if (!stat) return false;
    if (i === steps.length) return true;
    if (!stat.isDirectory()) return !known.has(steps.slice(0, i).join("/"));
  }
  return false;
}

/** Why the folder cannot receive anything now, or null. */
export async function unready(root: string): Promise<string | null> {
  const state = await inspectRepository(root).catch(() => null);
  if (!state) return `Não consegui ler ${root}. Confira se a pasta ainda está lá.`;
  if (state.status !== "ready") return `${root} não é mais um repositório Git com commits.`;
  if (["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"].some(f => existsSync(path.join(root, ".git", f)))) return `Há uma junção do Git pela metade em ${root}. Termine ou desfaça antes.`;
  if (!state.branch) return `${root} não está em nenhum ramo do Git. Volte para um ramo antes.`;
  if ((await git(root, ["status", "--porcelain", "--untracked-files=no"])).trim()) return `Há mudanças sem commit em ${root}. Faça um commit antes, para nada seu se misturar nem se perder.`;
  return null;
}

/** Changes nothing in the folder nor in the branch. */
export async function previewMerge({ root, candidate }: MergeResult): Promise<MergePreview> {
  const refusal = await unready(root);
  if (refusal) return { files: 0, conflicts: [], refusal };
  const base = (await git(root, ["merge-base", "HEAD", candidate]).catch(() => "")).trim();
  if (!base) return { files: 0, conflicts: [], refusal: `O histórico de ${root} foi trocado, e este resultado não se liga mais a ele.` };
  const changed = names(await git(root, ["diff", "--name-only", "--no-renames", "-z", base, candidate])), conflicts = new Set<string>();
  // A file that Git does not know, in the place of a new one, would stop the merge.
  const known = new Set(names(await git(root, ["ls-files", "-z"])));
  const there = new Set(names(await git(root, ["ls-tree", "-r", "--name-only", "-z", candidate])));
  // Also one in the place of a folder that the result needs, and one that the person told Git to overlook: `status` says nothing of
  // both, and Git would write over them.
  const overlooked = new Set(names(await git(root, ["ls-files", "-v", "-z"])).filter(l => /^[a-zS]/.test(l)).map(l => l.slice(2)));
  for (const file of changed) if ((known.has(file) ? overlooked.has(file) : there.has(file)) && inTheWay(root, file, known)) conflicts.add(file);
  // A result never takes a file of credentials away from the project.
  for (const file of changed) if (isSecretFile(file) && !there.has(file) && known.has(file)) conflicts.add(file);
  try { await git(root, ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", "HEAD", candidate]); }
  catch (error) {
    // 1: there are conflicts, and the first name is the one of the tree. Anything else is an older Git, and the merge itself will tell.
    if (error instanceof GitError && error.code === 1) for (const file of names(error.stdout ?? "").slice(1)) conflicts.add(file);
  }
  return { files: changed.length, conflicts: [...conflicts], refusal: null };
}

/** All or nothing: a folder that fails takes back the merges of the others. Returns how many files changed, and how to take it back. */
export async function mergeResults(results: readonly MergeResult[]): Promise<Readonly<{ count: number; undo: () => Promise<void> }>> {
  for (const result of results) {
    const { refusal, conflicts } = await previewMerge(result);
    if (refusal) throw new GitError(`${refusal} Nada foi alterado.`);
    if (conflicts.length) throw new GitError(`Estes arquivos mudaram no projeto depois do início do pedido: ${conflicts.slice(0, 8).join(", ")}${conflicts.length > 8 ? ` e mais ${conflicts.length - 8}` : ""}. Nada foi alterado.`);
  }
  const done: { root: string; before: string; after: string }[] = [];
  // `--keep` refuses to touch what the person changed in the meantime, and only a branch that is still where the merge left it goes back.
  const undo = async () => { for (const { root, before, after } of done.reverse()) if (await head(root) === after) await git(root, ["reset", "--keep", before]); };
  let count = 0;
  try {
    for (const { root, candidate, message } of results) {
      const before = await head(root);
      try { await git(root, [...IDENTITY, "merge", "--no-ff", "-m", message, candidate]); }
      catch (error) { await git(root, ["merge", "--abort"]).catch(() => {}); throw new GitError(`Não consegui juntar o resultado em ${root}. Nada foi alterado. ${error instanceof Error ? error.message : ""}`.trim()); }
      const after = await head(root);
      done.push({ root, before, after });
      count += names(await git(root, ["diff", "--name-only", "-z", before, after])).length;
    }
  } catch (error) { await undo(); throw error; }
  return { count, undo };
}
