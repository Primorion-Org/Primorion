/**
 * What each MCP is, in words for who does not program. Pure code, shared with the interface: the commands and the paths
 * of a server never have to be read by the person to know what it does.
 */
type About = Readonly<{ title: string; about: string; /** A part of another program: there is nothing for the person to do with it. */ inner?: boolean }>;
const KNOWN: readonly (readonly [RegExp, About])[] = [
  [/node[_-]?repl|cua[_-]?node|codex[\\/ _-]runtimes/i, { title: "Peça interna do Codex", about: "O Codex usa sozinho. Você não precisa mexer nela.", inner: true }],
  [/figcraft/i, { title: "FigCraft", about: "Cria e lê desenhos de telas." }],
  [/figma/i, { title: "Figma", about: "Lê os desenhos de telas do Figma." }],
  [/playwright/i, { title: "Playwright", about: "Abre páginas em um navegador e confere se funcionam." }],
  [/chrome[_-]?devtools|puppeteer|browser[_-]?use/i, { title: "Navegador", about: "Abre e olha páginas da internet." }],
  [/obsidian/i, { title: "Obsidian", about: "Lê e busca nas suas notas." }],
  [/dbflux/i, { title: "DBFlux", about: "Consulta os seus bancos de dados." }],
  [/postgres|mysql|sqlite|mongo|supabase/i, { title: "Banco de dados", about: "Consulta um banco de dados." }],
  [/github/i, { title: "GitHub", about: "Lê os seus repositórios, tarefas e pedidos de mudança." }],
  [/gitlab/i, { title: "GitLab", about: "Lê os seus repositórios e tarefas." }],
  [/server-filesystem|^filesystem$/i, { title: "Arquivos", about: "Lê e escreve em uma pasta deste computador." }],
  [/server-memory|^memory$/i, { title: "Memória", about: "Guarda anotações entre uma conversa e outra." }],
  [/server-fetch|^fetch$/i, { title: "Ler páginas", about: "Lê o texto de páginas da internet." }],
  [/sequential[_-]?thinking/i, { title: "Pensar em etapas", about: "Ajuda a IA a dividir um problema em passos." }],
  [/context7/i, { title: "Context7", about: "Busca a documentação atual de ferramentas de programação." }],
  [/notion/i, { title: "Notion", about: "Lê e escreve nas suas páginas do Notion." }],
  [/slack/i, { title: "Slack", about: "Lê e envia mensagens no Slack." }],
  [/jira|atlassian|confluence/i, { title: "Jira e Confluence", about: "Lê as tarefas e as páginas da sua equipe." }],
  [/linear/i, { title: "Linear", about: "Lê as tarefas da sua equipe." }],
  [/sentry/i, { title: "Sentry", about: "Mostra os erros que aconteceram no seu programa." }],
  [/whimsical/i, { title: "Whimsical", about: "Cria quadros, fluxogramas e telas." }],
];
/** The name wins: a server called “notas” that opens “obsidian-mcp” is still found by what it opens. */
export function describeMcp(name: string, target: string): About {
  const found = KNOWN.find(([is]) => is.test(name)) ?? KNOWN.find(([is]) => is.test(programOf(target)));
  return found?.[1] ?? { title: name, about: "Programa que os agentes poderão usar." };
}
const RUNNERS = /^(npx|bunx|uvx|uv|pnpm|yarn|dlx|exec|node|python3?|py|deno|bun|docker|run|cmd|\/c|tool)(\.exe|\.cmd)?$/i;
/** What opens, without the folder, the version and the options: the same server set up in two programs has the same one. */
export function programOf(target: string): string {
  if (/^https?:\/\//i.test(target)) return target.replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
  const words = [...target.matchAll(/"([^"]*)"|(\S+)/g)].map(m => m[1] ?? m[2]!), last = (w: string) => w.startsWith("@") ? w : w.split(/[\\/]/).pop()!;
  const main = words.filter(w => !w.startsWith("-") && !RUNNERS.test(w)).map(last).find(w => w && !RUNNERS.test(w)) ?? last(words[0] ?? "");
  return main.replace(/(.)@[^@/]*$/, "$1").replace(/\.(exe|cmd|bat|js|mjs|cjs|py)$/i, "").toLowerCase();
}
export const mcpKey = (name: string, target: string) => `${name.trim().toLowerCase()}|${programOf(target)}`.slice(0, 200);
type Found = Readonly<{ name: string; source: string; transport: "stdio" | "http"; target: string; variables: readonly string[] }>;
export type McpGroup = Found & Readonly<{ key: string; sources: readonly string[]; /** Each way in which it is set up, with who has it. */ ways: readonly Readonly<{ source: string; target: string; variables: readonly string[] }>[] }>;
/** The same server in the settings of several programs is one. */
export function groupMcps(found: readonly Found[]): McpGroup[] {
  const all = new Map<string, McpGroup>();
  for (const f of found) {
    const key = mcpKey(f.name, f.target), old = all.get(key), way = { source: f.source, target: f.target, variables: f.variables };
    all.set(key, old ? { ...old, sources: [...new Set([...old.sources, f.source])], ways: [...old.ways, way] } : { ...f, key, sources: [f.source], ways: [way] });
  }
  return [...all.values()];
}
/** The ones the person took off the list. Kept as the choice of the person; the settings of the other programs stay as they are. */
export const hiddenMcps = (settings: Readonly<Record<string, string | undefined>>): string[] => { try { const all = JSON.parse(settings.hiddenMcps || "[]"); return Array.isArray(all) ? all.filter((k): k is string => typeof k === "string") : []; } catch { return []; } };
