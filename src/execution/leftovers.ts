/**
 * What a fall of the Primorion left in the temporary folder of the computer: the folders where a question and its answer
 * are kept while an AI works. They leave at the end of each use; when the program dies in the middle, they stay, with the
 * text of the request inside. Here the old ones go at the start. Only folders with the names that the Primorion itself
 * gives, only the ones that nobody touched for a day, and never one whose program is still alive.
 */
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** Followed by what `mkdtemp` adds. Nothing else is ever removed. */
export const OURS = /^(?:agent-harness|harness-codex|harness-wsl|harness-ponte|harness-gemini-conta|primorion-mcp)-[A-Za-z0-9_]{6}$/;
const DAY = 24 * 60 * 60_000;
const alive = (pid: unknown): boolean => {
  if (!Number.isSafeInteger(pid) || (pid as number) <= 0) return false;
  try { process.kill(pid as number, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
};
/** The newest moment of the folder and of what is right inside it. */
async function touched(folder: string): Promise<number> {
  let newest = (await stat(folder)).mtimeMs;
  for (const name of await readdir(folder)) try { newest = Math.max(newest, (await stat(path.join(folder, name))).mtimeMs); } catch { /* it left meanwhile */ }
  return newest;
}
/** The programs that the supervisor wrote down as the owner of the folder and as what runs in it. */
async function owners(folder: string): Promise<unknown[]> {
  const pids: unknown[] = [];
  for (const [file, key] of [["spec.json", "owner"], ["started.json", "pid"]] as const) try { pids.push(JSON.parse(await readFile(path.join(folder, file), "utf8"))[key]); } catch { /* not there */ }
  return pids;
}
/** Removes the old ones and gives back their names. It never throws: what does not leave now is tried at the next start. */
export async function sweepLeftovers(now = Date.now(), dir = tmpdir(), olderThan = DAY): Promise<string[]> {
  const gone: string[] = [];
  let names: string[] = [];
  try { names = (await readdir(dir)).filter(n => OURS.test(n)); } catch { return gone; }
  for (const name of names) try {
    const folder = path.join(dir, name), about = await stat(folder);
    // A link is never followed: it could lead to a folder of the person.
    if (!about.isDirectory() || about.isSymbolicLink()) continue;
    if (now - await touched(folder) < olderThan) continue;
    if ((await owners(folder)).some(alive)) continue;
    await rm(folder, { recursive: true, force: true, maxRetries: 2 });
    gone.push(name);
  } catch { /* the next start tries again */ }
  return gone;
}
