/** How to prove that code works, guessed from the files of a folder. The operator confirms before anything is saved. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export type TestPreset = Readonly<{ language: string; commands: readonly string[]; /** The folder shows the language and no test: the AI makes the first ones, and this runs them. */ first?: true }>;
export const TEST_PRESETS: readonly TestPreset[] = [
  { language: "C# (.NET)", commands: ["dotnet build", "dotnet test"] },
  { language: "JavaScript", commands: ["npm install", "npm test"] },
  { language: "Python", commands: ["python -m unittest"] },
  { language: "Go", commands: ["go vet ./...", "go test ./..."] },
  { language: "Rust", commands: ["cargo test"] },
];
const preset = (language: string) => TEST_PRESETS.find(p => p.language === language)!;

/** The names that people give to the script of their tests, in the order of preference. */
const SCRIPTS = ["test", "testar", "tests", "testes", "teste", "test:unit", "test:all", "test:ci", "unit", "check", "checks", "ci"];
const filesOf = (folder: string) => { try { return readdirSync(folder); } catch { return []; } };
/** `inside`: a folder of the project, whose name goes in the command. */
function look(folder: string, inside = ""): TestPreset[] {
  const names = filesOf(folder), has = (test: RegExp) => names.some(n => test.test(n)), read = (file: string) => { try { return readFileSync(path.join(folder, file), "utf8"); } catch { return ""; } }, found: TestPreset[] = [];
  const add = (language: string, ...commands: string[]) => { found.push({ language: inside ? `${language}, em ${inside}` : language, commands }); }, first = (language: string, ...commands: string[]) => { if (!inside) found.push({ language, commands, first: true }); };
  if (has(/\.(sln|slnx|csproj|fsproj)$/i)) { if (inside) add("C# (.NET)", `dotnet test ${inside}`); else add("C# (.NET)", ...preset("C# (.NET)").commands); }
  if (names.includes("package.json")) {
    let scripts: Record<string, unknown> | null = null;
    try { scripts = JSON.parse(read("package.json")).scripts ?? {}; } catch { /* unreadable: nothing is offered for it */ }
    const tool = names.includes("pnpm-lock.yaml") ? "pnpm" : "npm", at = inside ? tool === "pnpm" ? ` -C ${inside}` : ` --prefix ${inside}` : "", install = tool === "pnpm" ? `pnpm${at} install --frozen-lockfile` : names.includes("package-lock.json") ? `npm${at} ci` : `npm${at} install`;
    const mine = scripts && SCRIPTS.find(k => typeof scripts![k] === "string" && !/no test specified/.test(String(scripts![k])));
    if (mine) add("JavaScript", install, mine === "test" ? `${tool}${at} test` : `${tool}${at} run ${mine}`); else if (scripts) first("JavaScript", install, `${tool} test`);
  }
  if (has(/^(pyproject\.toml|requirements\.txt|setup\.py)$/) || has(/\.py$/)) {
    const pytest = ["pyproject.toml", "requirements.txt", "requirements-dev.txt"].some(f => /\bpytest\b/.test(read(f)));
    if (inside) { if (pytest) add("Python", `python -m pytest ${inside}`); } else add("Python", ...(pytest ? ["python -m pytest"] : preset("Python").commands));
  }
  if (names.includes("go.mod")) { if (inside) add("Go", `go -C ${inside} test ./...`); else add("Go", ...preset("Go").commands); }
  if (names.includes("Cargo.toml")) add("Rust", inside ? `cargo test --manifest-path ${inside}/Cargo.toml` : "cargo test");
  return found;
}
/** What the folder shows, the best guess first. The folders right inside it count too, after what is in the folder itself. */
export function detectTests(folder: string): readonly TestPreset[] {
  const here = look(folder), inner: TestPreset[] = [];
  for (const name of filesOf(folder)) if (/^[A-Za-z0-9][\w.-]*$/.test(name) && !/^(node_modules|bin|obj|dist|build|target|vendor|venv|docs|tests?)$/i.test(name) && inner.length < 4) inner.push(...look(path.join(folder, name), name));
  return [...here.filter(p => !p.first), ...inner, ...here.filter(p => p.first)].slice(0, 6);
}

/** Nobody knows yet: it is looked at again after the AIs write, and before any test. It is never run. */
export const DISCOVER = "primorion:descobrir-testes";
const several = (all: readonly TestPreset[]): TestPreset => ({ language: [...new Set(all.map(p => p.language))].join(" e "), commands: [...new Set(all.flatMap(p => p.commands))] });
/** How this folder is tested. `known`: there is no doubt. With two languages side by side in it, each one is an option, and so are the two. With one in each folder inside it, all of them run. */
export function guessTests(folder: string): Readonly<{ known: TestPreset | null; options: readonly TestPreset[] }> {
  const found = detectTests(folder), first = found.filter(p => p.first), inner = found.filter(p => !p.first && / em /.test(p.language)), here = found.filter(p => !p.first && !inner.includes(p));
  const doubt = here.length > 1 ? here : first.length > 1 && !here.length && !inner.length ? first : [], both = doubt.length ? [several(doubt)] : [];
  return { known: here.length === 1 ? here[0]! : doubt.length ? null : inner.length ? several(inner) : first[0] ?? null, options: [...doubt, ...both] };
}
/** Everything that can be chosen by hand, by the name of the language. */
export const testChoices = (folder: string): readonly TestPreset[] => { const { known, options } = guessTests(folder), mine = [...(known ? [known] : []), ...options, ...detectTests(folder)]; return [...mine, ...TEST_PRESETS].filter((p, i, all) => all.findIndex(x => x.language === p.language) === i); };
