/**
 * `npm run montar:programa`: puts together what the installer carries, in programa/recursos: Node.js, the Primorion and its dependencies.
 * Only what is listed here goes in. Data, vault, tests and settings of the operator never do.
 * Options: --node=<path to the node program of the target system> (default: this one).
 */
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LICENSES, licensesAreCurrent } from "./licencas.mjs";
import { forInstaller, origin } from "./montagem.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)), out = path.join(root, "programa", "recursos"), app = path.join(out, "harness");
const stop = message => { console.error(`\n${message}\n`); process.exit(1); };
const node = path.resolve(process.argv.find(a => a.startsWith("--node="))?.slice(7) ?? process.execPath);
if (!existsSync(node)) stop(`Não encontrei o Node.js em ${node}.`);
// The screen carries the version inside: it is always made again here, or the installer could take the one of before (teste 4, 28/12).
if (spawnSync(process.execPath, ["build-app.mjs"], { cwd: path.join(root, "src/ui"), stdio: "inherit" }).status !== 0) stop("A tela não montou. Rode antes: npm run preparar");
const { version, teste } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")), dist = path.join(root, "src/ui/dist/app"), full = version + (teste ? `-teste.${teste}` : "");
if (!readdirSync(dist).some(f => f.endsWith(".js") && readFileSync(path.join(dist, f), "utf8").includes(`"${full}"`))) stop(`A tela montada não é da versão ${full}.`);
const npm = process.env.npm_execpath;
if (!npm || !existsSync(npm)) stop("Rode com: npm run montar:programa");

if (!existsSync(path.join(root, "programa/chave-publica.pem"))) stop("Falta a chave das atualizações. Rode antes: npm run criar:chave");
if (!licensesAreCurrent()) stop("As licenças de terceiros não são destas dependências. Rode antes: node scripts/licencas.mjs");

rmSync(out, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
copyFileSync(node, path.join(out, node.endsWith(".exe") ? "node.exe" : "node"));
if (!node.endsWith(".exe")) chmodSync(path.join(out, "node"), 0o755);
for (const file of ["package.json", "package-lock.json", "docs/CHANGELOG.md", "scripts/verificar.ts", "scripts/verificar-codex.ts", "scripts/verificar-gemini.ts", "scripts/verificar-opencode.ts", "scripts/processos-de-teste.mjs", "programa/chave-publica.pem", "LICENSE", "docs/privacidade.md", LICENSES]) {
  mkdirSync(path.dirname(path.join(app, file)), { recursive: true });
  copyFileSync(path.join(root, file), path.join(app, file));
}
// Which code this is. The installer and the program both know it.
const from = origin(root);
writeFileSync(path.join(app, "montagem.json"), `${JSON.stringify(from, null, 2)}\n`);
writeFileSync(path.join(root, "programa/instalador/montagem.nsh"), forInstaller(from));
// The screen goes already built; its sources, its tools and the old preview do not.
const left = /(\.test\.ts|[\\/]preview-server\.ts)$/;
for (const entry of readdirSync(path.join(root, "src"))) if (entry !== "ui") cpSync(path.join(root, "src", entry), path.join(app, "src", entry), { recursive: true, filter: from => !left.test(from) });
cpSync(path.join(root, "src/ui/dist/app"), path.join(app, "src/ui/dist/app"), { recursive: true });
if (spawnSync(process.execPath, [npm, "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: app, stdio: "inherit" }).status !== 0) stop("Não consegui trazer as dependências.");
// Documentation, types and source maps of the dependencies are never read at work.
let count = 0, size = 0;
const walk = dir => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(at);
    else if (at.includes("node_modules") && /(\.map|\.d\.[cm]?ts|\.md|\.markdown)$/i.test(entry.name) && !/licen[sc]e|notice/i.test(entry.name)) rmSync(at);
    else { count++; size += statSync(at).size; }
  }
};
walk(out);
// Also where who looks at the folder of the program finds them.
for (const [from, to] of [["LICENSE", "LICENCA.txt"], [LICENSES, "LICENCAS-DE-TERCEIROS.txt"], ["docs/privacidade.md", "PRIVACIDADE.md"]]) copyFileSync(path.join(root, from), path.join(out, to));
console.log(`\nPronto em programa/recursos: ${count} arquivos, ${Math.round(size / 1e6)} MB.\n`);
