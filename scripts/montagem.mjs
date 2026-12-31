/**
 * Where a build came from, and what its file is called. A build for tests has its own name and its own folder, so that it is never
 * taken for the published one, and the published one says from which commit it came.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sourceDigest } from "./origem.mjs";

export const PROGRAM = ["src", "scripts", "programa", "docs", "package.json", "package-lock.json"];
const git = (root, args) => { const r = spawnSync("git", args, { cwd: root, encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : null; };
/** `clean`: everything that goes in the program is in the commit, new files too. */
export function origin(root, now = new Date()) {
  const { version, teste } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")), commit = git(root, ["rev-parse", "HEAD"]) ?? "";
  return { version, teste: teste ?? 0, commit, clean: !!commit && git(root, ["status", "--porcelain", "--", ...PROGRAM]) === "", at: now.toISOString(), source: commit ? sourceDigest(root) : "" };
}
export const when = at => new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
export const fileName = b => b.teste ? `Primorion-TESTE-${b.version}-teste${b.teste}-${b.commit.slice(0, 7) || "sem-commit"}${b.clean ? "" : "-mudado"}.exe` : `Primorion_${b.version}_x64-setup.exe`;
/** What the installer is told. Only numbers, letters and a date go in it. */
export const forInstaller = b => `; Made by scripts/montar-programa.mjs. Do not edit.\n${b.teste ? `!define TESTE "${Number(b.teste)}"\n` : ""}!define MONTAGEM "${when(b.at)}, ${b.commit.slice(0, 7) || "sem commit"}"\n`;
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
/** Why this installer cannot be published, or null. `source`: the content of the program that is going to GitHub, which is the same in any computer. */
export function refused(note, version, bytes, source) {
  if (!note) return "Falta a nota de onde este instalador veio. Monte de novo e rode: npm run guardar:instalador";
  if (note.teste) return "Este instalador é de teste. Monte o da versão que vai ser publicada.";
  if (note.version !== version) return `Este instalador é da ${note.version}, e a versão daqui é a ${version}. Monte de novo.`;
  if (note.sha256 !== sha256(bytes)) return "O arquivo do instalador mudou depois de guardado. Monte de novo.";
  if (!note.clean || !note.commit) return "Este instalador foi montado com mudanças que não estavam em um commit. Faça o commit e monte de novo.";
  if (note.source !== source) return "O programa mudou depois que este instalador foi montado. Monte de novo, para ele ser do mesmo código que vai para o GitHub.";
  return null;
}

/** `npm run guardar:instalador -- <file made by Tauri>` */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url)), stop = message => { console.error(`\n${message}\n`); process.exit(1); };
  const from = process.argv[2], packed = path.join(root, "programa/recursos/harness/montagem.json");
  if (!from || !existsSync(from)) stop("Diga qual é o instalador: npm run guardar:instalador -- caminho\\do\\instalador.exe");
  if (!existsSync(packed)) stop("Não sei de onde ele veio. Rode antes: npm run montar:programa");
  const b = JSON.parse(readFileSync(packed, "utf8")), folder = path.join(root, ".runtime", b.teste ? "teste" : "instalador"), to = path.join(folder, fileName(b));
  // Tauri leaves the installers of before in the same folder.
  if (statSync(from).mtimeMs < Date.parse(b.at)) stop("Este instalador é mais antigo que a última montagem: ele é de outro código. Rode o tauri build de novo e guarde o que ele fizer.");
  if (!b.teste && !b.clean) stop("Há mudanças no programa sem commit. O instalador que vai ser publicado precisa ser de um commit.");
  mkdirSync(folder, { recursive: true });
  copyFileSync(from, to);
  writeFileSync(to.replace(/\.exe$/, ".json"), `${JSON.stringify({ ...b, sha256: sha256(readFileSync(to)) }, null, 2)}\n`);
  console.log(`\n${b.teste ? "De teste, para não publicar" : "Pronto para publicar"}: ${to}\n`);
}
