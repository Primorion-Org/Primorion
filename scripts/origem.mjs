/** Which code an installer came from: the content that Git keeps of what goes in it. The same code gives the same answer in any computer. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const PARTS = ["src", "scripts", "programa", "docs/CHANGELOG.md", "docs/privacidade.md", "LICENSE", "package.json", "package-lock.json"];
/** Of the last commit. Changes without a commit, new files too, make it another one: they went in the installer and are not in the commit. */
export function sourceDigest(root) {
  const git = (...args) => { const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1e9 }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout; };
  const changed = git("status", "--porcelain", "--", ...PARTS);
  return createHash("sha256").update(git("ls-tree", "-r", "HEAD", "--", ...PARTS)).update(changed ? `${changed}${git("diff", "HEAD", "--", ...PARTS)}` : "").digest("hex");
}
