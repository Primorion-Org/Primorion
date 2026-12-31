/** Reads the names of the classes in the CSS of the interface, for the test that keeps two screens from using the same name. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Whoever makes a new class begins it with one of these. A new screen adds its own here, in one line. */
export const PREFIXES: readonly string[] = [
  "mold", // the frame: menu, top and header of the screens
  "busca", // the search of the whole program
  "talk2", // the conversation
  "cnv", // the pieces of the conversation, in the places that are not the Início
  "viv", // the request that lives in the conversation, and a problem in the corner
  "doced", // the documents
  "docv", // the page of a document that is written as it is read
  "fb", // the board of the Estúdio
  "brd", // the bars and the pictures of the board
  "flx", // from the flow to the project
  "season", // the themes of the time of the year
  "skeleton", // the shape of a screen that is still coming
  "aik", // the AIs with a key, only for talking
  "cm", // the names that the CodeMirror gives to its own pieces
  "cod", // the files and the editor of a project
  "con", // the connections, in the Configurações
  "bnc", // the databases: in the Configurações, and the one of each conversation
  "bon", // the one of the closed menu
  "som", // the sounds, in the Configurações
  "sit", // how a request is: went wrong, waits, works, ended
  "ped", // the open request and the open project
  "fls", // the list of flows of the Estúdio
  "conta", // the accounts of the AIs, and who works
  "bib", // the explanations of the Biblioteca
  "inicio",
  "painel",
  "projetos",
  "projeto",
  "pedidos",
  "pedido",
  "etapas",
  "limites",
  "loja",
  "config",
  "ajuda",
  "erros",
  "chaves",
];
const own = (name: string) => PREFIXES.some(p => name.startsWith(`${p}-`));
export type Rule = Readonly<{ /** Every class written in the selector. */ all: readonly string[]; /** The ones that the rule dresses. */ dressed: readonly string[] }>;

/** Splits by a comma or by a space that is not inside parentheses or brackets. */
function cut(text: string, at: RegExp): string[] {
  const parts: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) { const c = text[i]!; if (c === "(" || c === "[") depth++; else if (c === ")" || c === "]") depth--; else if (!depth && at.test(c)) { parts.push(text.slice(from, i)); from = i + 1; } }
  return [...parts, text.slice(from)].map(p => p.trim()).filter(Boolean);
}
const names = (selector: string) => [...new Set([...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]!))];
/** What only asks a question, as `:not(.x)`, does not dress `.x`. */
function answered(compound: string): string {
  const at = compound.search(/:(not|has|nth-[\w-]+)\(/); if (at < 0) return compound;
  let depth = 0, end = at; for (; end < compound.length; end++) { if (compound[end] === "(") depth++; else if (compound[end] === ")" && !--depth) break; }
  return answered(compound.slice(0, at) + compound.slice(end + 1));
}
export function rulesOf(css: string): readonly Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""'), found: Rule[] = [];
  const walk = (from: number, to: number) => {
    let start = from;
    for (let i = from; i < to; i++) {
      if (text[i] === ";") { start = i + 1; continue; }
      if (text[i] !== "{") continue;
      let depth = 1, end = i + 1; for (; end < to && depth; end++) { if (text[end] === "{") depth++; else if (text[end] === "}") depth--; }
      const head = text.slice(start, i).trim();
      if (/^@(media|supports|container|layer|starting-style)/.test(head)) walk(i + 1, end - 1);
      else if (!head.startsWith("@")) for (const one of cut(head, /,/)) found.push({ all: names(one), dressed: names(answered(cut(one, /[\s>+~]/).at(-1) ?? "")) });
      i = end - 1; start = end;
    }
  };
  walk(0, text.length);
  return found;
}
/** Without a prefix, and which files dress each class without being inside something of their own. */
export function classesOf(files: ReadonlyMap<string, string>): Readonly<{ loose: readonly string[]; twice: Readonly<Record<string, readonly string[]>> }> {
  const loose = new Set<string>(), where = new Map<string, Set<string>>();
  for (const [file, css] of files) for (const rule of rulesOf(css)) {
    for (const name of rule.all) if (!own(name)) loose.add(name);
    for (const name of rule.dressed) if (own(name) || !rule.all.some(own)) where.set(name, (where.get(name) ?? new Set()).add(file));
  }
  return { loose: [...loose].sort(), twice: Object.fromEntries([...where].filter(([, at]) => at.size > 1).map(([name, at]) => [name, [...at].sort()] as const).sort(([a], [b]) => a < b ? -1 : 1)) };
}
export function cssFiles(dir: string): ReadonlyMap<string, string> {
  const all = readdirSync(dir, { recursive: true, encoding: "utf8" }).map(f => f.replaceAll("\\", "/")).filter(f => f.endsWith(".css")).sort();
  return new Map(all.map(f => [f, readFileSync(path.join(dir, f), "utf8")]));
}
