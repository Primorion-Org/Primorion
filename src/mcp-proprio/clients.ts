/**
 * How each AI of the person learns where the Primorion is: one entry in the file of that program. The Primorion shows the file and the
 * entry before, keeps a copy of the file as it was, changes only its own entry and takes it away again. Everything else in the file stays.
 *
 * The formats, as the official pages said on 28/12/2026:
 * - Claude (aplicativo): `%APPDATA%\Claude\claude_desktop_config.json`, `{ "mcpServers": { "<nome>": { "command", "args", "env" } } }`,
 *   read only when the app opens. https://modelcontextprotocol.io/docs/develop/connect-local-servers
 * - Claude Code: servers of the person ("user scope") are kept in `~/.claude.json`; an entry without `type` is a program (stdio), with
 *   `command`, `args`, `env`. The command of the page: `claude mcp add-json <nome> '<json>'`, with `--scope user`. https://code.claude.com/docs/en/mcp
 *   The page does not name the key of the file. `mcpServers` at the top is what Claude Code writes and what discover.ts already reads.
 * - Codex: `~/.codex/config.toml`, table `[mcp_servers.<nome>]` with `command`, `args` and the table `[mcp_servers.<nome>.env]`;
 *   or `codex mcp add <nome> --env A=B -- <comando>`. https://developers.openai.com/codex/mcp (today it sends to learn.chatgpt.com/docs/extend/mcp)
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Client, Wrote } from "./keys.ts";

export const NAME = "primorion";
export type Launch = Readonly<{ command: string; args: readonly string[]; env: Readonly<Record<string, string>> }>;
export type Where = Readonly<{ home?: string; appData?: string; localAppData?: string; codexHome?: string; node?: string; script?: string; windows?: boolean }>;
export class ClientError extends Error {}

const SCRIPT = fileURLToPath(new URL("./stdio.ts", import.meta.url));
/** The Node.js that runs the Primorion: in the installed program it is the one inside it, so the person needs none. */
export function launch(secret: string, data: string, where: Where = {}): Launch {
  return { command: where.node ?? process.execPath, args: ["--disable-warning=ExperimentalWarning", where.script ?? SCRIPT], env: { PRIMORION_CHAVE: secret, PRIMORION_DADOS: data } };
}
/** `C:\a\b` as the Linux inside Windows sees it. */
export const fromLinux = (file: string) => { const m = /^([A-Za-z]):[\\/](.*)$/.exec(file); return m ? `/mnt/${m[1]!.toLowerCase()}/${m[2]!.replaceAll("\\", "/")}` : file; };
/**
 * For an AI that runs in the Linux inside Windows. From there the address of the Primorion does not answer (Windows 10), so the program that
 * talks is the Node.js of Windows, opened by its path under /mnt. Variables of Linux do not cross to a program of Windows, so the two values go as arguments.
 */
export function launchFromLinux(l: Launch): Launch {
  return { command: fromLinux(l.command), args: [...l.args, `--dados=${l.env.PRIMORION_DADOS}`, `--chave=${l.env.PRIMORION_CHAVE}`], env: {} };
}

/** The file of each program. The Claude of the Microsoft Store keeps its own in another place. */
export function fileOf(client: Exclude<Client, "outra">, where: Where = {}): string {
  const home = where.home ?? homedir(), windows = where.windows ?? process.platform === "win32";
  if (client === "claude-code") return path.join(home, ".claude.json");
  if (client === "codex") return path.join(where.codexHome ?? (process.env.CODEX_HOME || path.join(home, ".codex")), "config.toml");
  const usual = path.join(where.appData ?? process.env.APPDATA ?? (process.platform === "darwin" ? path.join(home, "Library", "Application Support") : path.join(home, ".config")), "Claude", "claude_desktop_config.json");
  if (windows && !existsSync(usual)) {
    const packages = path.join(where.localAppData ?? process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Packages");
    try { for (const name of readdirSync(packages)) if (/^(AnthropicPBC\.)?Claude_/i.test(name)) { const inside = path.join(packages, name, "LocalCache", "Roaming", "Claude"); if (existsSync(inside)) return path.join(inside, "claude_desktop_config.json"); } } catch { /* the usual one */ }
  }
  return usual;
}

const hide = (secret: string) => secret.replace(/^(pmcp_[0-9a-f]+_).+$/, "$1••••••••");
const masked = (l: Launch): Launch => ({ ...l, args: l.args.map(a => a.startsWith("--chave=") ? `--chave=${hide(a.slice(8))}` : a), env: Object.fromEntries(Object.entries(l.env).map(([k, v]) => [k, k === "PRIMORION_CHAVE" ? hide(v) : v])) });
const quoted = (s: string) => JSON.stringify(s);
const START = "# >>> Primorion (feito pelo Primorion; para tirar, use Configurações, Conexões)", END = "# <<< Primorion";
const tomlOf = (l: Launch) => [START, `[mcp_servers.${NAME}]`, `command = ${quoted(l.command)}`, `args = [${l.args.map(quoted).join(", ")}]`, ...(Object.keys(l.env).length ? ["", `[mcp_servers.${NAME}.env]`, ...Object.entries(l.env).map(([k, v]) => `${k} = ${quoted(v)}`)] : []), END].join("\n");
const jsonOf = (l: Launch) => ({ command: l.command, args: [...l.args], ...(Object.keys(l.env).length ? { env: { ...l.env } } : {}) });
/** The entry as text, for the person to read or copy. */
export const entryText = (client: Client, l: Launch) => client === "codex" ? tomlOf(l) : JSON.stringify({ mcpServers: { [NAME]: jsonOf(l) } }, null, 2);
/** VS Code keeps the servers under `servers`. https://code.visualstudio.com/docs/copilot/reference/mcp-configuration */
export const vscodeText = (l: Launch) => JSON.stringify({ servers: { [NAME]: { type: "stdio", ...jsonOf(l) } } }, null, 2);
/** opencode has its own names for everything: the program and what it receives are one list. https://opencode.ai/docs/mcp-servers/ */
export const opencodeText = (l: Launch) => JSON.stringify({ mcp: { servers: { [NAME]: { type: "local", command: [l.command, ...l.args], ...(Object.keys(l.env).length ? { environment: { ...l.env } } : {}) } } } }, null, 2);
const shell = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
/** The commands of the official pages, for whoever prefers the terminal. */
export const commandFor = (client: "claude-code" | "codex", l: Launch) => client === "claude-code"
  ? `claude mcp add-json --scope user ${NAME} ${shell(JSON.stringify(jsonOf(l)))}`
  : `codex mcp add ${NAME} ${Object.entries(l.env).map(([k, v]) => `--env ${shell(`${k}=${v}`)} `).join("")}-- ${[l.command, ...l.args].map(shell).join(" ")}`;

const read = (file: string): string | null => {
  let size: number;
  try { size = statSync(file).size; } catch { return null; }
  if (size > 32 * 1024 * 1024) throw new ClientError(`O arquivo ${file} é grande demais para o Primorion mexer com segurança. Nada foi mudado.`);
  const bytes = readFileSync(file), text = bytes.toString("utf8");
  // Letters of another format would come back wrong when the file is written again.
  if (!Buffer.from(text, "utf8").equals(bytes)) throw new ClientError(`O arquivo ${file} usa um formato de letras que o Primorion não mexe com segurança (não é UTF-8). Nada foi mudado.`);
  return text;
};
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function parsed(file: string, text: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new ClientError(`Não consegui ler ${file}: ele tem algo que não é JSON puro, como um comentário. Nada foi mudado. Use “Outra IA” e cole o texto no arquivo.`); }
  if (!object(value) || (value.mcpServers !== undefined && !object(value.mcpServers))) throw new ClientError(`O arquivo ${file} não tem o formato esperado. Nada foi mudado.`);
  return value;
}
const named = (name: string) => `(?:"${name}"|'${name}'|${name})`, OURS = `${named("mcp_servers")}\\s*\\.\\s*${named(NAME)}\\s*`;
const HEADER = /^\s*\[/, OWN = new RegExp(`^\\s*\\[\\s*${OURS}[.\\]]`), DOTTED = new RegExp(`^\\s*${OURS}[.=]`), SERVERS = new RegExp(`^\\s*\\[\\s*${named("mcp_servers")}\\s*\\]`), SHORT = new RegExp(`^\\s*${named(NAME)}\\s*[.=]`), INLINE = new RegExp(`^\\s*${named("mcp_servers")}\\s*=`);
/**
 * The block of the Primorion in a file of Codex, what is around it, and whether somebody else made a server with the same name.
 * Codex writes what it adds later (a folder that is trusted, another server) BEFORE the last comment of the file, so inside our marks:
 * from there only our own tables are ours, and everything else stays.
 */
function inToml(text: string): Readonly<{ mine: string | null; rest: string; other: boolean }> {
  const a = text.indexOf(START), b = a < 0 ? -1 : text.indexOf(END, a);
  let mine: string | null = null, rest = text;
  if (b >= 0) {
    const own: string[] = [], stays: string[] = []; let ours = true;
    for (const line of text.slice(a + START.length, b).split(/\r?\n/)) { if (HEADER.test(line)) ours = OWN.test(line); (ours && !/^\s*#/.test(line) ? own : stays).push(line); }
    mine = own.join("\n");
    rest = [text.slice(0, a).trimEnd(), stays.join("\n").trim(), text.slice(b + END.length).trimStart()].filter(Boolean).join("\n\n");
  }
  let section = "", other = false;
  for (const line of rest.split(/\r?\n/)) { if (HEADER.test(line)) section = line; other ||= OWN.test(line) || (!section && (DOTTED.test(line) || INLINE.test(line))) || (SERVERS.test(section) && SHORT.test(line)); }
  return { mine, rest, other };
}
const mineJson = (entry: unknown) => object(entry) && [...(Array.isArray(entry.args) ? entry.args : []), ...Object.values(object(entry.env) ? entry.env : {})].some(v => typeof v === "string" && /pmcp_[0-9a-f]{10}_/.test(v));

export type Preview = Readonly<{ file: string; exists: boolean; text: string; taken: boolean; restart: string }>;
const RESTART: Record<Exclude<Client, "outra">, string> = {
  "claude-app": "Depois, feche o Claude por completo (também perto do relógio) e abra de novo.",
  "claude-code": "Vale na próxima vez que você abrir o Claude Code. Se ele estiver aberto agora, feche antes de conectar: ele regrava este arquivo ao sair.",
  codex: "Vale na próxima vez que você abrir o Codex.",
};
/** What would be written and where, with the key hidden. Changes nothing. `taken`: there is a server called primorion there that the Primorion did not make. */
export function preview(client: Exclude<Client, "outra">, l: Launch, where: Where = {}): Preview {
  const file = fileOf(client, where), text = read(file);
  const taken = text === null ? false : client === "codex" ? inToml(text).other : (() => { const e = (parsed(file, text).mcpServers as Record<string, unknown> | undefined)?.[NAME]; return e !== undefined && !mineJson(e); })();
  return { file, exists: text !== null, text: entryText(client, masked(l)), taken, restart: RESTART[client] };
}
/** Takes the place of the file in one step, so nobody reads half of it. */
function replace(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  // A link stays a link: what changes is the file it leads to.
  const real = existsSync(file) ? realpathSync.native(file) : file, partial = `${real}.primorion-${process.pid}.tmp`;
  try { writeFileSync(partial, text, { mode: 0o600 }); renameSync(partial, real); }
  catch { throw new ClientError(`Não consegui escrever em ${file}. Nada foi mudado. Confira se o arquivo não está aberto ou protegido.`); }
  finally { rmSync(partial, { force: true }); /* it has the key in it */ }
}
/** Writes the entry. Before, a copy of the file as it was goes beside it. */
export function connect(client: Exclude<Client, "outra">, l: Launch, at: number, where: Where = {}): Wrote {
  const file = fileOf(client, where), before = read(file);
  let next: string;
  if (client === "codex") {
    const now = before ?? "", found = inToml(now);
    if (found.other) throw new ClientError(`Já existe no Codex uma conexão chamada “${NAME}” que não foi feita por aqui. Nada foi mudado. Tire-a do arquivo ${file} e tente de novo.`);
    const rest = found.rest.trimEnd();
    next = `${rest ? `${rest}\n\n` : ""}${tomlOf(l)}\n`;
  } else {
    const value = before === null || !before.trim() ? {} : parsed(file, before), servers = (value.mcpServers ?? {}) as Record<string, unknown>;
    if (servers[NAME] !== undefined && !mineJson(servers[NAME])) throw new ClientError(`Já existe ali uma conexão chamada “${NAME}” que não foi feita por aqui. Nada foi mudado. Tire-a do arquivo ${file} e tente de novo.`);
    const indent = /\n(\t| +)"/.exec(before ?? "")?.[1] ?? "  ";
    next = `${JSON.stringify({ ...value, mcpServers: { ...servers, [NAME]: jsonOf(l) } }, null, indent)}\n`;
  }
  let copy: string | null = null;
  if (before !== null) {
    copy = `${file}.antes-do-primorion`;
    for (let n = 2; existsSync(copy); n++) copy = `${file}.antes-do-primorion-${n}`;
    copyFileSync(file, copy);
  }
  replace(file, next);
  return { file, copy, at };
}
/** Takes away only the entry of this key. What the person or the other program changed since then stays. True when something left. */
export function disconnect(client: Exclude<Client, "outra">, wrote: Wrote, keyId: string): boolean {
  const text = read(wrote.file), mark = `pmcp_${keyId}_`;
  if (text === null || !text.includes(mark)) return false;
  if (client === "codex") {
    const found = inToml(text);
    if (!found.mine?.includes(mark)) return false;
    replace(wrote.file, found.rest.trim() ? `${found.rest.trimEnd()}\n` : "");
    return true;
  }
  const value = parsed(wrote.file, text), servers = { ...(value.mcpServers as Record<string, unknown> | undefined) };
  if (!JSON.stringify(servers[NAME] ?? "").includes(mark)) return false;
  delete servers[NAME];
  replace(wrote.file, `${JSON.stringify({ ...value, mcpServers: servers }, null, /\n(\t| +)"/.exec(text)?.[1] ?? "  ")}\n`);
  return true;
}
