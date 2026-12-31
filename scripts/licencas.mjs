/**
 * `node scripts/licencas.mjs`: writes programa/licencas/LICENCAS-DE-TERCEIROS.txt from what really goes in the installer: the packages
 * of the server, the ones inside the built screen, the Rust libraries of the program, Node.js and the fonts.
 * Needs the dependencies installed (npm run preparar) and Rust. Again whenever a lock file changes: `montar:programa` refuses an old one.
 * Options: --node=<LICENSE file of the Node.js that is shipped>.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)), at = file => path.join(root, file), read = file => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
export const LICENSES = "programa/licencas/LICENCAS-DE-TERCEIROS.txt";
const LOCKS = ["package-lock.json", "src/ui/package-lock.json", "programa/Cargo.lock"];
/** The version of the Primorion itself does not count. */
export const locksDigest = () => createHash("sha256").update(LOCKS.map(f => f.endsWith(".json") ? JSON.stringify(Object.entries(JSON.parse(read(at(f))).packages).filter(([name]) => name).map(([name, p]) => [name, p.version])) : read(at(f))).join("\n")).digest("hex");
export const licensesAreCurrent = () => existsSync(at(LICENSES)) && read(at(LICENSES)).includes(locksDigest());

const textsIn = folder => readdirSync(folder, { withFileTypes: true }).filter(e => e.isFile() && /^(licen[sc]e|copying|notice|unlicense)/i.test(e.name)).map(e => read(path.join(folder, e.name)).trim()).filter(Boolean);
function make() {
  const stop = message => { console.error(`\n${message}\n`); process.exit(1); };
  const found = [];
  const npm = (lock, modules, only) => { for (const [where, p] of Object.entries(JSON.parse(read(at(lock))).packages)) if (where && !p.dev && !p.devOptional && !p.peer && existsSync(at(path.join(modules, where))) && (!only || only(where))) found.push({ name: `${where.split("node_modules/").at(-1)} ${p.version}`, license: String(p.license ?? JSON.parse(read(at(path.join(modules, where, "package.json")))).license ?? ""), texts: textsIn(at(path.join(modules, where))), site: `https://www.npmjs.com/package/${where.split("node_modules/").at(-1)}` }); };
  npm("package-lock.json", ".");
  // Of the tools of the screen, only what ends inside the built page: React, and the editor of “Código” with what it needs.
  npm("src/ui/package-lock.json", "src/ui", where => /node_modules\/(react|react-dom|scheduler|@codemirror\/[\w-]+|@lezer\/[\w-]+|@marijn\/find-cluster-break|crelt|style-mod|w3c-keyname)$/.test(where));
  const crates = new Map();
  for (const target of ["x86_64-pc-windows-msvc", "x86_64-pc-windows-gnu"]) {
    const r = spawnSync("cargo", ["metadata", "--format-version=1", "--locked", "--filter-platform", target], { cwd: at("programa"), encoding: "utf8", maxBuffer: 1e9 });
    const tree = spawnSync("cargo", ["tree", "--locked", "--target", target, "-e", "normal", "--prefix", "none", "-f", "{p}"], { cwd: at("programa"), encoding: "utf8", maxBuffer: 1e9 });
    if (r.status !== 0 || tree.status !== 0) stop(`O Cargo não respondeu:\n${r.stderr || tree.stderr}`);
    const used = new Set(tree.stdout.split("\n").map(l => l.split(" ").slice(0, 2).join(" ")));
    for (const p of JSON.parse(r.stdout).packages) if (p.source && used.has(`${p.name} v${p.version}`)) crates.set(`${p.name} ${p.version}`, { name: `${p.name} ${p.version}`, license: p.license ?? "", texts: textsIn(path.dirname(p.manifest_path)), site: `https://crates.io/crates/${p.name}/${p.version}` });
  }
  found.push(...[...crates.values()].sort((a, b) => a.name.localeCompare(b.name)));
  for (const font of ["inter", "sora"]) found.push({ name: `Fonte ${font[0].toUpperCase()}${font.slice(1)}`, license: "OFL-1.1", texts: [read(at(`src/ui/app/fontes/LICENCA-${font}.txt`)).trim()], site: "https://openfontlicense.org" });
  const node = process.argv.find(a => a.startsWith("--node="))?.slice(7) ?? path.resolve(process.execPath, "../../LICENSE");
  if (!existsSync(node) || !/^Node\.js is licensed/m.test(read(node))) stop("Informe a licença do Node.js com --node=<arquivo LICENSE que vem com ele>.");
  found.push({ name: "Node.js", license: "MIT e outras, abaixo", texts: [read(node).trim()], site: "https://nodejs.org" });
  const groups = new Map();
  for (const f of found) for (const text of f.texts) groups.set(text, [...(groups.get(text) ?? []), f.name]);
  const line = "=".repeat(80), bare = found.filter(f => !f.texts.length);
  const out = [`O Primorion usa os programas e as fontes abaixo, feitos por outras pessoas. Obrigado a elas.`, `Feito por scripts/licencas.mjs. Não edite. Base: ${locksDigest()}`, "", "O código de cada um, inclusive os de licença MPL-2.0, está no endereço ao lado, sem mudanças nossas.", "", ...found.map(f => `- ${f.name} · ${f.license} · ${f.site}`),
    ...(bare.length ? ["", `Sem um texto de licença dentro do pacote. Vale a licença indicada acima, cujo texto está em https://spdx.org/licenses: ${bare.map(f => f.name).join(", ")}.`] : []),
    ...[...groups].flatMap(([text, names]) => ["", line, [...new Set(names)].join(", "), line, "", text])].join("\n");
  mkdirSync(path.dirname(at(LICENSES)), { recursive: true });
  writeFileSync(at(LICENSES), `${out}\n`);
  console.log(`${found.length} itens, ${groups.size} textos, ${bare.length} sem texto próprio: ${bare.map(f => f.name).join(", ")}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) make();
