/**
 * What is installed on this computer and whether it is good enough. Versions
 * come from fixed `--version` calls. Installing is a click of the person, in a window they can see: `installer.ts`.
 */
import { randomBytes } from "node:crypto";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { cpus, homedir, tmpdir, totalmem } from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Availability } from "../core/runs/real-executor.ts";
import { claudeEnvironment } from "../execution/claude-code/claude-cli.ts";
import { codexEnvironment } from "../execution/codex/codex-cli.ts";
import { accountReport, askAccount } from "../execution/gemini/account.ts";
import { geminiProbe, readGeminiProbe } from "../execution/gemini/gemini-cli.ts";
import { opencodeProbe, readOpencodeProbe } from "../execution/opencode/opencode-cli.ts";
import { codexProbe, linuxPlaces, readProbe, wslTarget } from "../execution/codex/wsl.ts";
import { reducedEnvironment } from "../execution/supervisor/supervisor.ts";
import { locateFigcraft } from "../integrations/figcraft/figcraft.ts";
import { redactSecrets } from "../telemetry/secrets.ts";
import { ADMIN, clearing, POWERSHELL, runSteps, TERMINAL, UBUNTU, windowsTerminal, type Step, type Terminal } from "./installer.ts";
export type { Step };

/** Without `essential` nothing starts; one `agent` is enough; the rest depends on the work. */
export type ToolGroup = "essential" | "agent" | "local" | "recommended" | "helpful" | "project";
type Tool = Readonly<{
  command: string; name: string; group: ToolGroup; purpose: string; site: string;
  args?: readonly string[]; minimum?: string; why?: string; update?: string; pack?: string; windowsOnly?: true;
  /** Only works after the computer restarts. */
  restart?: true;
  /** The commands ask for a folder of the person: they are only shown. */
  byHand?: true;
  /** Commands of the official page, in order. Without them, only the page is offered. */
  install?: Readonly<{ windows?: readonly Step[]; linux?: readonly Step[] }>;
}>;
/** On Windows, Codex works in the Linux of WSL. Its own page installs it this way. */
const CODEX_WSL: readonly Step[] = [
  { where: UBUNTU, command: "sudo apt update && sudo apt install -y bubblewrap curl", note: "O bubblewrap é o que limita o Codex à pasta de trabalho. Feito pelo botão, não pede senha.", root: true },
  { where: UBUNTU, command: "curl -fsSL https://chatgpt.com/codex/install.sh | sh", note: "É outro programa, separado do Codex do Windows. Depois, feche e abra o terminal do Ubuntu." },
  { where: UBUNTU, command: "codex login", note: "Abre o navegador para você entrar na conta." },
];
/** From the official installation page. Bubblewrap is ours: it is what holds it to the working folder. */
const GEMINI: readonly Step[] = [
  { where: UBUNTU, command: "sudo apt update && sudo apt install -y bubblewrap curl", note: "O bubblewrap é o que limita o Gemini à pasta de trabalho. Feito pelo botão, não pede senha.", root: true },
  { where: UBUNTU, command: "curl -fsSL https://antigravity.google/cli/install.sh | bash", note: "É o Antigravity CLI, do Google. O antigo Gemini CLI não aceita mais contas pessoais. Depois, feche e abra o terminal do Ubuntu." },
  { where: UBUNTU, command: "agy login", note: "Entra na sua conta do Google." },
];
/** From the official installation page, plus the bubblewrap that holds it to the working folder. No account: it uses the free models. */
const OPENCODE: readonly Step[] = [
  { where: UBUNTU, command: "sudo apt update && sudo apt install -y bubblewrap curl", note: "O bubblewrap é o que limita o opencode à pasta de trabalho. Feito pelo botão, não pede senha.", root: true },
  { where: UBUNTU, command: "curl -fsSL https://opencode.ai/install | bash", note: "Não precisa de conta: o Primorion usa os modelos gratuitos." },
];
const DOCKER: readonly Step[] = [
  { where: UBUNTU, command: "curl -fsSL https://get.docker.com -o get-docker.sh", note: "Baixa o instalador rápido oficial. O Docker o indica para desenvolvimento e testes, não para servidores." },
  { where: UBUNTU, command: "sudo sh get-docker.sh", note: "Feito pelo botão, não pede senha.", root: true },
];
/** The engine exists but refuses this user. `linux` is the distribution that was asked. */
const dockerAccess = (linux: string): readonly Step[] => [
  { where: UBUNTU, command: "sudo usermod -aG docker $USER", note: "Deixa o seu usuário usar o Docker sem senha. Dentro do Linux, isso equivale a dar a ele poder de administrador." },
  ...(/^[\w.-]+$/.test(linux) ? [{ where: POWERSHELL, command: `wsl --terminate ${linux}`, note: `Fecha o ${linux} para a mudança valer. Feche antes o que estiver rodando nele.` }] : []),
];
const TOOLS: readonly Tool[] = [
  { command: "node", name: "Node.js", group: "essential", purpose: "É o que faz o Primorion rodar.", site: "https://nodejs.org/en/download", minimum: "22.18.0", why: "O Primorion não abre em versões anteriores.", install: { windows: [{ where: POWERSHELL, command: "winget install OpenJS.NodeJS.LTS", note: "Usa o instalador de programas do Windows." }] } },
  { command: "git", name: "Git", group: "essential", purpose: "Guarda cada versão do trabalho e mostra o que mudou.", site: "https://git-scm.com/downloads", minimum: "2.45.1", why: "Versões anteriores têm uma falha grave ao clonar repositórios (CVE-2024-32002).", install: { windows: [{ where: POWERSHELL, command: "winget install --id Git.Git -e --source winget" }], linux: [{ where: TERMINAL, command: "sudo apt update" }, { where: TERMINAL, command: "sudo apt install git" }] } },
  { command: "claude", name: "Claude Code", group: "agent", purpose: "IA da Anthropic. Planeja, escreve e revisa.", site: "https://code.claude.com/docs/en/setup", update: "claude update", pack: "@anthropic-ai/claude-code", install: { windows: [{ where: POWERSHELL, command: "irm https://claude.ai/install.ps1 | iex" }, { where: POWERSHELL, command: "claude auth login", note: "Abre o navegador para você entrar na conta." }], linux: [{ where: TERMINAL, command: "curl -fsSL https://claude.ai/install.sh | bash" }, { where: TERMINAL, command: "claude auth login", note: "Abre o navegador para você entrar na conta." }] } },
  { command: "codex", name: "Codex", group: "agent", purpose: "IA da OpenAI. Planeja, escreve e revisa.", site: "https://developers.openai.com/codex/cli", update: "npm install -g @openai/codex@latest", pack: "@openai/codex", install: { windows: CODEX_WSL, linux: [{ where: TERMINAL, command: "npm install -g @openai/codex" }, { where: TERMINAL, command: "codex login", note: "Abre o navegador para você entrar na conta." }] } },
  { command: "agy", name: "Gemini", group: "agent", purpose: "IA do Google, pelo Antigravity CLI. Planeja, escreve e revisa.", site: "https://antigravity.google/docs/cli/overview", update: "agy update", install: { windows: GEMINI, linux: GEMINI } },
  { command: "opencode", name: "opencode", group: "agent", purpose: "Agente com modelos gratuitos, sem conta. Planeja, escreve e revisa.", site: "https://opencode.ai/docs", update: "opencode upgrade", install: { windows: OPENCODE, linux: OPENCODE } },
  { command: "ollama", name: "Ollama", group: "local", purpose: "Roda modelos de IA no seu próprio computador, sem conta e sem enviar o código para fora.", site: "https://ollama.com/download", install: { linux: [{ where: TERMINAL, command: "curl -fsSL https://ollama.com/install.sh | sh" }] } },
  { command: "wsl", name: "Linux (WSL)", group: "recommended", purpose: "Um Linux dentro do Windows. É onde o Codex, o Gemini, o opencode e o Docker trabalham.", site: "https://learn.microsoft.com/windows/wsl/install", update: "wsl --update", windowsOnly: true, restart: true, install: { windows: [{ where: ADMIN, command: "wsl --install", note: "Instala o Linux do Windows (WSL) com o Ubuntu. Depois, reinicie o computador." }] } },
  { command: "docker", name: "Docker", group: "recommended", purpose: "Cria um computador Linux descartável. Vai rodar os testes sem tocar no seu.", site: "https://docs.docker.com/engine/install/ubuntu/", install: { windows: DOCKER, linux: DOCKER } },
  { command: "WindowsSandbox", name: "Windows Sandbox", group: "recommended", purpose: "Um Windows descartável. Vai testar scripts que mexem no próprio Windows.", site: "https://learn.microsoft.com/windows/security/application-security/application-isolation/windows-sandbox/", args: [], windowsOnly: true, restart: true, install: { windows: [{ where: ADMIN, command: 'Enable-WindowsOptionalFeature -FeatureName "Containers-DisposableClientVM" -All -Online', note: "Já vem no Windows; isto só ativa. Reinicie quando ele pedir. Precisa de Windows Pro ou Enterprise e virtualização ligada na BIOS." }] } },
  { command: "dbflux", name: "DBFlux", group: "helpful", purpose: "Abre bancos de dados para você ver tabelas e fazer consultas.", site: "https://dbflux.dev/" },
  { command: "figcraft-cli", name: "FigCraft", group: "helpful", purpose: "Desenha telas. É onde a etapa de design do fluxo cria as telas do seu projeto.", site: "https://github.com/storytold/figcraft" },
  { command: "playwright", name: "Playwright", group: "project", purpose: "Abre um navegador e testa as telas sozinho, como uma pessoa usaria.", site: "https://playwright.dev/docs/intro", args: [], byHand: true, install: { windows: [{ where: POWERSHELL, command: "npm init playwright@latest", note: "Rode dentro da pasta do seu projeto. Ele pergunta o que criar e baixa os navegadores de teste." }], linux: [{ where: TERMINAL, command: "npm init playwright@latest", note: "Rode dentro da pasta do seu projeto. Ele pergunta o que criar e baixa os navegadores de teste." }] } },
  { command: "npm", name: "npm", group: "project", purpose: "Projetos em JavaScript. Vem com o Node.js.", site: "https://nodejs.org/en/download", pack: "npm" },
  { command: "pnpm", name: "pnpm", group: "project", purpose: "Projetos em JavaScript que usam pnpm.", site: "https://pnpm.io/installation", pack: "pnpm", install: { windows: [{ where: POWERSHELL, command: "npm install -g pnpm@latest" }], linux: [{ where: TERMINAL, command: "npm install -g pnpm@latest" }] } },
  { command: "dotnet", name: ".NET", group: "project", purpose: "Projetos em C#.", site: "https://dotnet.microsoft.com/download", install: { windows: [{ where: POWERSHELL, command: "winget install Microsoft.DotNet.SDK.10" }] } },
  { command: "python", name: "Python", group: "project", purpose: "Projetos e scripts em Python.", site: "https://www.python.org/downloads/" },
  { command: "uv", name: "uv", group: "project", purpose: "Projetos em Python que usam uv.", site: "https://docs.astral.sh/uv/", install: { windows: [{ where: POWERSHELL, command: 'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"' }], linux: [{ where: TERMINAL, command: "curl -LsSf https://astral.sh/uv/install.sh | sh" }] } },
  { command: "go", name: "Go", group: "project", purpose: "Projetos em Go.", site: "https://go.dev/dl/", args: ["version"] },
  { command: "cargo", name: "Rust", group: "project", purpose: "Projetos em Rust.", site: "https://rustup.rs", install: { linux: [{ where: TERMINAL, command: "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh" }] } },
];

export function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map(v => (v.match(/\d+/g) ?? []).map(Number));
  for (let i = 0; i < Math.max(x!.length, y!.length); i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) - (y![i] ?? 0);
  return 0;
}
const isFolder = (folder: string) => { try { return statSync(folder).isDirectory(); } catch { return false; } };
const isFile = (file: string) => { try { return statSync(file).isFile(); } catch { return false; } };
function locate(command: string): string | null {
  const folders = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(p => path.isAbsolute(p));
  const extensions = process.platform === "win32" ? [".exe", ".cmd", ".bat", ".ps1"] : [""];
  for (const folder of folders) for (const extension of extensions) if (isFile(path.join(folder, command + extension))) return path.join(folder, command + extension);
  return null;
}
type Output = Readonly<{ ok: boolean; text: string }>;
/** “Parar os agentes” ended the work, or does not let it begin. */
export class Interrupted extends Error { constructor() { super("Tudo está parado. Clique em “Voltar a trabalhar” no topo da tela."); } }
/** Ends a program and what it started. `group`: it was started as the head of its own process group. */
function end(child: ChildProcess, group: boolean): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    // By the tree first: once the parent is gone, Windows no longer knows who its children were.
    execFile(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"), ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 10_000 }, () => child.kill("SIGKILL"));
  } else if (group) try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
  else child.kill();
}
const SLOW = "O programa demorou demais para responder.";
/** Answers only when the program is really over, also when it was interrupted. */
const run = (file: string, args: readonly string[], env: NodeJS.ProcessEnv, timeout: number, signal: AbortSignal, input = "") => new Promise<Output>((done, refuse) => {
  if (signal.aborted) return refuse(new Interrupted());
  const parts: string[] = ["", ""];
  let problem = "", child: ChildProcess;
  // Never through a shell, so a wrapper such as `.cmd` is refused instead of interpreted.
  try { child = spawn(file, [...args], { cwd: tmpdir(), env, windowsHide: true, detached: process.platform !== "win32", stdio: "pipe" }); }
  catch (error) { return done({ ok: false, text: (error as Error).message }); }
  const stop = (why: string) => { problem ||= why; end(child, true); };
  const timer = setTimeout(() => stop(SLOW), timeout), abort = () => stop("Interrompido.");
  signal.addEventListener("abort", abort, { once: true });
  [child.stdout!, child.stderr!].forEach((stream, i) => { stream.setEncoding("utf8"); stream.on("data", (chunk: string) => { parts[i] += chunk; if (parts[i]!.length > 1_000_000) stop("O programa respondeu texto demais."); }); });
  const over = (ok: boolean) => {
    clearTimeout(timer); signal.removeEventListener("abort", abort);
    if (signal.aborted) refuse(new Interrupted()); else done({ ok, text: parts.join("\n").replaceAll("\0", "").trim() || problem });
  };
  child.once("error", error => { problem ||= error.message; if (!child.pid) over(false); });
  child.once("close", code => over(code === 0 && !problem));
  // A program that waits for input gets its end at once instead of holding the test.
  child.stdin!.on("error", () => {}).end(input);
});
const ENV = () => ({ ...reducedEnvironment(/^$/), WSL_UTF8: "1", DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" });

export const VERIFIABLE = ["claude", "codex", "gemini", "opencode"] as const;
export type Verifiable = (typeof VERIFIABLE)[number];
export type Testable = Verifiable | "docker";
/** The program of each one, as the lists below name it. */
const COMMAND_OF: Readonly<Record<Verifiable, string>> = { claude: "claude", codex: "codex", gemini: "agy", opencode: "opencode" };
/** On Windows, these work in the Linux of WSL. */
const IN_LINUX: readonly string[] = ["codex", "agy", "opencode"];
const keyOf = (command: string) => VERIFIABLE.find(v => COMMAND_OF[v] === command);
const NO_ACCOUNT = /sem conta conectada/i;
type Tested = Readonly<{ ok: boolean; detail: string; at: number }>;
/** What an activation goes through, in words of the page. `linux` only where the AI works in the Linux of Windows. */
export const STAGES = ["linux", "computer", "account", "guards", "task"] as const;
export type Stage = (typeof STAGES)[number];
/** The stage of one case of the verification scripts, by its name. */
export const stageOf = (name: string): Stage => /faz uma tarefa/.test(name) ? "task" : /conectado à sua conta|modelo gratuito/.test(name) ? "account" : /(só|preso) (a|à|na) pasta|ignora os comandos|Interromper o |sem internet|programas do Windows|não roda comandos/.test(name) ? "guards" : "computer";
/** `need`: the one thing the person can do about it. `again`: the first try had no answer, and there was a second one. */
type Verification = Readonly<{ tool: Verifiable; running: boolean; ok: boolean | null; lines: readonly string[]; at: number; stage: Stage; need: "login" | "linux" | "update" | null; again: boolean; ended: number | null }>;
/**
 * No answer from a program that was still waking up, before any lock was tried. Only this deserves a second try:
 * a lock that did not hold is never tried again by itself.
 */
export function silent(lines: readonly string[]): boolean {
  const failed = lines.filter(l => /^\s*FALHA/.test(l));
  if (!failed.length) return lines.some(l => /\(WSL\), que não respondeu/.test(l));
  return failed.every(l => /^\s*FALHA (Claude Code|Codex|Gemini|opencode) (instalado|conectado à sua conta|com modelo gratuito disponível): /.test(l) && /(Não|não) respondeu/.test(l) && !/ login|na conta|Conseguiu|isolamento/.test(l));
}
/** Neither the name of the person in a folder, nor an e-mail, nor anything that looks like a key. */
export const anonymous = (text: string) => redactSecrets(text).replace(/([A-Za-z]:\\Users\\|\/home\/|\/mnt\/[a-z]\/Users\/)[^\\/\r\n:"]+/gi, "$1(você)").replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, "(e-mail)");
const needOf = (lines: readonly string[]): Verification["need"] => { const failed = lines.filter(l => /^\s*FALHA/.test(l)).join(" "); return / login|na conta/.test(failed) ? "login" : /Faltam /.test(failed) ? "update" : /que não respondeu/.test(lines.join(" ")) ? "linux" : null; };
export const INSTALL_KINDS = ["install", "update", "login", "logout", "fix"] as const;
export type InstallKind = (typeof INSTALL_KINDS)[number];
/** What the window is doing. `checking`: it ended, and the Primorion is looking whether the tool is really there. */
type Installation = Readonly<{ tool: string; name: string; kind: InstallKind; state: "running" | "checking" | "done" | "failed"; step: number; steps: readonly Step[]; restart: boolean; detail: string; at: number; /** In a window that is seen. */ shown: boolean; /** The sign-in asked for a code, and there is no window to paste it. */ code: boolean }>;
type Asked = Readonly<{ tool: string; kind: InstallKind; show: boolean }>;
/** What every screen shows of it. `needs`: what only the person can do. */
export type Installing = Readonly<{ tool: string; key: Verifiable | null; name: string; kind: InstallKind; state: Installation["state"]; step: number; total: number; restart: boolean; detail: string; at: number; needs: "window" | "code" | "windows" | "restart" | null; queue: readonly string[] }>;
type Release = Readonly<{ version: string; security: boolean }>;
type Real = Availability & Readonly<{ claude: Availability; codex: Availability; gemini: Availability; opencode: Availability }>;
type Hardware = Readonly<{ memoryGb: number; processor: string; cores: number; card: Readonly<{ name: string; memoryGb: number }> | null }>;
/** Models that write code, by download size. From the Ollama library as reported in the second half of 2026. */
const MODELS = [["qwen2.5-coder:3b", 1.9], ["qwen3.5:9b", 6.6], ["qwen2.5-coder:14b", 9], ["gpt-oss:20b", 14], ["qwen3-coder:30b", 19]] as const;
/** The largest model that fits with room to work: on the graphics card it answers fast; in the common memory, slowly. */
export function suggestModel(hardware: Pick<Hardware, "memoryGb" | "card">) {
  const fits = (room: number) => MODELS.findLast(([, size]) => size * 1.14 <= room);
  const fast = hardware.card ? fits(hardware.card.memoryGb) : undefined;
  // Six gigabytes stay for the system and the open programs.
  const model = fast ?? fits(hardware.memoryGb - 6);
  return model ? { model: model[0], sizeGb: model[1], fast: !!fast } : null;
}
/**
 * Asked inside the WSL, through standard input so that no Windows quoting touches it. The programs of Windows that show up
 * there are taken out first: they would hide the one of Linux with the same name.
 */
export const linuxProbe = (windows?: string) => `${linuxPlaces(windows)}for d in "$HOME/.opencode/bin" /snap/bin "$HOME/.cargo/bin" "$HOME/.dotnet" /usr/local/go/bin; do [ -d "$d" ] && PATH="$PATH:$d"; done
. /etc/os-release 2>/dev/null; echo "@system|$PRETTY_NAME"
for c in node git claude codex agy opencode ollama docker npm pnpm dotnet python3 uv go cargo; do
  f=$(command -v "$c" 2>/dev/null) || continue
  a=--version; [ "$c" = go ] && a=version
  echo "@$c|$f|$(timeout 10 "$c" "$a" 2>/dev/null </dev/null | head -n 1)"
done
`;
const versionIn = (text: string) => /\d+\.\d+(?:\.\d+)?(?:\.windows\.\d+|\.\d+)*/.exec(text)?.[0] ?? null;
/** One Linux of WSL. `system` is its own name and version, known only after it was opened. */
export type Looking = Readonly<{ search: Readonly<{ place: "windows" | "linux"; tool: string; at: number }> | null; queue: readonly Verifiable[]; proofs: readonly (Omit<Verification, "lines"> & Readonly<{ failed: readonly string[] }>)[] }>;
type Distro = Readonly<{ name: string; standard: boolean; running: boolean; wsl: string; system: string | null }>;
type System = "Windows" | "Linux" | "macOS";
type Seen = Readonly<{ file: string; version: string | null }>;
type Options = Readonly<{ platform?: NodeJS.Platform; clock: () => number; programs: () => Readonly<Record<Verifiable, string | null>>; scripts?: Readonly<Record<Verifiable, string>>; fetch?: typeof fetch; /** “Parar os agentes” is on: no program starts and nothing is asked on the internet. */ paused?: () => boolean; /** An agent is working: what waits in line goes on waiting. */ busy?: () => boolean; /** Where what was read in the Linux is kept, so that it is still known, with its date, after the Primorion closes. */ memory?: Readonly<{ load: () => string | null; save: (text: string) => void }>; /** Null: this computer cannot open the window, so the commands are only shown. */ terminal?: Terminal | null; /** What was asked to be installed and did not end, kept for after a restart of the computer. */ pending?: Readonly<{ load: () => string | null; save: (text: string) => void }>; /** Whether the account of Gemini works, by the program itself. */ gemini?: typeof askAccount; /** What the uses said of each account: since when it is missing. Looking at it here, or signing in, also counts. */ accounts?: Readonly<{ since: (tool: Verifiable) => number | null; enter: (tool: Verifiable) => void; leave: (tool: Verifiable) => void }> }>;
const script = (name: string) => fileURLToPath(new URL(`../../scripts/${name}`, import.meta.url));

export class Environment {
  private readonly options: Options;
  /** Everything in progress listens to this one. A stop replaces it only after all of it ended. */
  private work = new AbortController();
  private readonly jobs = new Set<Promise<unknown>>();
  private closed = false;
  private readonly found = new Map<string, Seen>();
  /** The Linux inside Windows. It is only read when it is already open or the operator asks: opening it takes memory. */
  private readonly inside = new Map<string, Seen>();
  private wsl: Readonly<{ state: "none" | "closed" | "read" | "failed"; name: string; at: number | null }> = { state: "none", name: "", at: null };
  private distros: readonly Distro[] = [];
  /** The distribution that the known programs came from. */
  private source = "";
  private readonly windows: boolean;
  private readonly tests = new Map<Testable, Tested>();
  /** Newest version known for a tool, given the installed one. Null when the site does not follow that line. */
  private readonly releases = new Map<string, (version: string, system: System) => Release | null>();
  private checking: Promise<void> | null = null;
  /** The search in progress, for the page: where it is, and since when. */
  private search_: Readonly<{ place: "windows" | "linux"; tool: string; open: boolean; at: number }> | null = null;
  private windowsAt: number | null = null;
  private edition: string | null = null;
  private child: ChildProcess | null = null;
  private verification: Verification | null = null;
  /** The last one of each AI: the next in line does not erase what the one before said. */
  private readonly verified = new Map<Verifiable, Verification>();
  private line: Verifiable[] = [];
  private waiting: NodeJS.Timeout | undefined;
  /** What the test found missing in the Linux: the program that holds the AI to its folder. */
  private readonly unheld = new Set<string>();
  private hardware: Hardware | null = null;
  private installation: Installation | null = null;
  private readonly terminal: Terminal | null;
  private winget = false;
  private refused = false;
  private checkedAt: number | null = null;
  private releasesAt: number | null = null;
  constructor(options: Options) { this.options = options; this.windows = (options.platform ?? process.platform) === "win32"; this.terminal = options.terminal !== undefined ? options.terminal : this.windows ? windowsTerminal : null; if (this.windows) this.remember(); this.recall(); }
  private remember(): void {
    try {
      const { name, source, at, inside } = JSON.parse(this.options.memory?.load() ?? "null") as { name: string; source: string; at: number; inside: [string, Seen][] };
      if (![name, source].every(x => typeof x === "string") || typeof at !== "number") return;
      for (const [command, seen] of inside) if (TOOLS.some(t => t.command === command) && typeof seen?.file === "string") this.inside.set(command, { file: seen.file, version: typeof seen.version === "string" ? seen.version : null });
      this.source = source; this.wsl = { state: "closed", name, at };
    } catch { /* nothing was kept, or it does not open: the Linux is read again when asked */ }
  }

  /** The only door for anything that starts a program or goes to the internet. */
  private start<T>(job: () => Promise<T>): Promise<T> {
    if (this.closed || this.work.signal.aborted || this.options.paused?.()) return Promise.reject(new Interrupted());
    const work = job();
    this.jobs.add(work);
    const forget = () => { this.jobs.delete(work); };
    work.then(forget, forget);
    return work;
  }
  /** Ends every check, test, search and verification in progress, and answers when they are over. What was not proved stays unproved. */
  async stop(): Promise<void> {
    this.work.abort();
    this.line = []; clearTimeout(this.waiting);
    const child = this.child;
    if (child) {
      const ended = new Promise<void>(done => child.once("close", () => done()));
      end(child, false);
      await ended;
    }
    await Promise.allSettled(this.jobs);
    if (!this.closed) this.work = new AbortController();
  }

  /** Looks again for every tool, one at a time so a slow computer is not flooded. `only`: just one of the two sides. */
  check(openLinux = false, only: "windows" | "linux" | null = null): Promise<void> {
    // A search in progress that does not open the Linux is not the answer to who asked for it to be opened.
    if (this.checking) return openLinux && !this.search_?.open ? this.checking.catch(() => {}).then(() => this.check(true, only)) : this.checking;
    this.search_ = { place: only ?? "windows", tool: "", open: openLinux, at: this.options.clock() };
    return this.checking = this.start(async () => {
      if (only !== "linux") { await this.freshPath(); await this.look(); this.windowsAt = this.options.clock(); }
      if (only !== "windows") { this.search_ = { ...this.search_!, place: "linux", tool: "" }; await this.lookInside(openLinux); }
      this.checkedAt ??= this.windowsAt;
    }).finally(() => { this.checking = null; this.search_ = null; queueMicrotask(() => this.advance()); });
  }
  private async look(): Promise<void> {
    const programs = this.options.programs();
    this.winget = locate("winget") !== null;
    for (const tool of TOOLS) {
      if (this.work.signal.aborted) throw new Interrupted();
      this.search_ &&= { ...this.search_, tool: tool.name };
      const system = tool.command === "WindowsSandbox" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsSandbox.exe") : "";
      if (tool.command === "playwright") {
        // It lives in each project; what the computer keeps is its browsers.
        const browsers = path.join(process.platform === "win32" ? process.env.LOCALAPPDATA ?? homedir() : path.join(homedir(), ".cache"), "ms-playwright");
        const file = locate("playwright") ?? (isFolder(browsers) ? browsers : null);
        if (file) this.found.set(tool.command, { file, version: null }); else this.found.delete(tool.command);
        continue;
      }
      const file = tool.command === "node" ? process.execPath : system ? (isFile(system) ? system : null) : (tool.command === "claude" || (tool.command === "codex" && !this.windows) ? programs[tool.command] : null) ?? (tool.command === "figcraft-cli" ? locateFigcraft() : locate(tool.command));
      if (!file) { this.found.delete(tool.command); continue; }
      const version = tool.command === "node" ? process.versions.node : await this.version(tool, file);
      // Windows ships a fake Python that only opens the store.
      if (version === null && /[\\/]WindowsApps[\\/]/i.test(file) && tool.command === "python") this.found.delete(tool.command); else this.found.set(tool.command, { file, version });
    }
    if (process.platform === "win32") this.edition = /EditionID\s+REG_SZ\s+(\S+)/.exec((await run(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe"), ["query", "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "/v", "EditionID"], ENV(), 10_000, this.work.signal)).text)?.[1] ?? null;
    const processor = cpus(), smi = locate("nvidia-smi");
    const card = smi ? /^(.+),\s*(\d+)\s*$/m.exec((await run(smi, ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], ENV(), 15_000, this.work.signal)).text) : null;
    this.hardware = { memoryGb: Math.round(totalmem() / 2 ** 30), processor: processor[0]?.model.trim() ?? "", cores: processor.length, card: card ? { name: card[1]!.trim(), memoryGb: Math.round(Number(card[2]) / 1024) } : null };
    this.checkedAt = this.options.clock();
  }
  private async version(tool: Tool, file: string): Promise<string | null> {
    if (tool.args?.length === 0) return null;
    // A wrapper installed by npm: the version is in the package beside it.
    if (/\.(cmd|bat|ps1)$/i.test(file)) {
      if (tool.pack) try { return String(JSON.parse(readFileSync(path.join(path.dirname(file), "node_modules", ...tool.pack.split("/"), "package.json"), "utf8")).version); } catch { /* unknown */ }
      return null;
    }
    const output = await run(file, tool.args ?? ["--version"], ENV(), 15_000, this.work.signal);
    return output.ok ? versionIn(output.text) : null;
  }
  private standard(): string { return this.distros.find(d => d.standard)?.name ?? ""; }
  private async lookInside(open: boolean): Promise<void> {
    const wsl = this.windows ? locate("wsl") : null;
    let slow = false;
    const names = async (args: string[]) => { const o = await run(wsl!, ["--list", "--quiet", ...args], ENV(), 20_000, this.work.signal); slow ||= !o.ok && o.text === SLOW; return o.ok ? o.text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("docker-desktop")) : []; };
    const names_ = wsl ? await names([]) : [];
    // No answer is not the same as no Linux: what was known stays.
    if (slow) { this.wsl = { ...this.wsl, state: "failed", name: this.wsl.name || "Linux" }; return; }
    if (!wsl || !names_.length) { this.inside.clear(); this.source = ""; this.distros = []; this.wsl = { state: "none", name: "", at: null }; return; }
    const table = await run(wsl, ["--list", "--verbose"], ENV(), 20_000, this.work.signal);
    const rows = table.text.split(/\r?\n/).flatMap(l => { const m = /^\s*(\*?)\s*(\S+)\s+.*?(\d)\s*$/.exec(l); return m ? [{ name: m[2]!, standard: m[1] === "*", wsl: m[3]! }] : []; });
    // The asterisk marks the default. Without it, nothing is opened by guess.
    const name = rows.find(r => r.standard && !r.name.startsWith("docker-desktop"))?.name ?? (names_.length === 1 ? names_[0]! : "");
    if (!name) { this.inside.clear(); this.source = ""; this.distros = []; this.wsl = { state: "failed", name: "WSL", at: null }; return; }
    const running = await names(["--running"]);
    const found: Distro[] = [];
    // Docker Desktop keeps its own, which nobody works in.
    for (const row of rows.filter(r => !r.name.startsWith("docker-desktop"))) {
      const live = running.includes(row.name), known = this.distros.find(d => d.name === row.name)?.system ?? null;
      const asked = open || live ? await run(wsl, ["-d", row.name, "-e", "cat", "/etc/os-release"], ENV(), 60_000, this.work.signal) : null;
      found.push({ ...row, running: live || !!asked?.ok, system: (asked?.ok && /^PRETTY_NAME="?([^"\n]+)/m.exec(asked.text)?.[1]) || known });
    }
    this.distros = found;
    if (!open && !running.includes(name)) { // What was read before is still shown, with the time it was read, unless the default is another one now.
      if (this.source !== name) { this.inside.clear(); this.wsl = { state: "closed", name, at: null }; } else this.wsl = { ...this.wsl, state: "closed" };
      return;
    }
    const output = await run(wsl, ["-d", name, "-e", "sh", "-s"], ENV(), 90_000, this.work.signal, linuxProbe());
    const lines = output.text.split(/\r?\n/).filter(l => l.startsWith("@")).map(l => l.slice(1).split("|"));
    if (!lines.length) { this.inside.clear(); this.source = ""; this.wsl = { state: "failed", name, at: null }; return; }
    this.inside.clear();
    for (const [command, file, text = ""] of lines) if (command !== "system" && file) this.inside.set(command === "python3" ? "python" : command!, { file, version: versionIn(text) });
    this.wsl = { state: "read", name: lines.find(l => l[0] === "system")?.[1] || name, at: this.options.clock() };
    this.source = name;
    this.options.memory?.save(JSON.stringify({ name: this.wsl.name, source: name, at: this.wsl.at, inside: [...this.inside] }));
  }

  /** Free of quota: asks the tool itself whether the account is connected, or whether the engine answers. */
  async test(tool: Testable): Promise<Tested> {
    const tested = await this.ask(tool);
    if (tested.ok && tool !== "docker") this.options.accounts?.enter(tool);
    return tested;
  }
  /** The same, without taking a good answer as the end of a missing account: a program may still hold an account that its service no longer takes. */
  private ask(tool: Testable): Promise<Tested> {
    return this.start(async () => {
      const tested = { ...await this.answer(tool), at: this.options.clock() };
      this.tests.set(tool, tested);
      if (!tested.ok && tool !== "docker" && NO_ACCOUNT.test(tested.detail)) this.options.accounts?.leave(tool);
      return tested;
    });
  }
  private async answer(tool: Testable): Promise<Readonly<{ ok: boolean; detail: string }>> {
    const { signal } = this.work;
    if (tool === "docker") {
      const docker = locate("docker"), wsl = this.windows ? locate("wsl") : null;
      const ask = ["version", "--format", "{{.Server.Version}}"];
      if (!docker && !wsl) return { ok: false, detail: "Não encontrei o Docker nem o WSL neste computador." };
      const output = docker ? await run(docker, ask, ENV(), 60_000, signal) : await run(wsl!, [...(this.standard() ? ["-d", this.standard()] : []), "-e", "docker", ...ask], ENV(), 60_000, signal);
      const where = docker ? "neste computador" : "dentro do WSL";
      this.refused = !output.ok && /permission denied/i.test(output.text);
      if (output.ok) return { ok: true, detail: `Versão ${/[\d.]+/.exec(output.text)?.[0] ?? "desconhecida"}, funcionando ${where}.` };
      if (this.refused) return { ok: false, detail: `O Docker existe ${where}, mas pede senha de administrador. Falta liberar o seu usuário.` };
      if (/not found|no such file|ENOENT/i.test(output.text)) return { ok: false, detail: `Não encontrei o Docker ${where}.` };
      return { ok: false, detail: `O Docker existe ${where}, mas não respondeu. Ele pode estar desligado.` };
    }
    if (tool === "codex" && this.windows) {
      const wsl = locate("wsl"), where = this.standard() || "Ubuntu";
      const probe = wsl ? readProbe((await run(wsl, ["-e", "sh", "-s"], ENV(), 90_000, signal, codexProbe(true))).text) : null;
      if (!probe) return { ok: false, detail: "O Codex roda dentro do Ubuntu (WSL), que não respondeu." };
      await this.lookInside(true);
      if (!probe.program) return { ok: false, detail: `Não encontrei o Codex dentro do ${where}. O do Windows não serve: ele só funciona lendo o disco inteiro.` };
      return probe.signedIn ? { ok: true, detail: `Conta conectada no ${where}.` } : { ok: false, detail: `O Codex do ${where} está sem conta conectada.` };
    }
    if (tool === "gemini") {
      const wsl = this.windows ? locate("wsl") : null, where = this.windows ? this.standard() || "Ubuntu" : "Linux";
      const probe = this.windows && !wsl ? null : readGeminiProbe((await run(wsl ?? "/bin/sh", wsl ? ["-e", "sh", "-s"] : ["-s"], ENV(), 90_000, signal, geminiProbe())).text);
      if (!probe) return { ok: false, detail: "O Gemini roda dentro do Ubuntu (WSL), que não respondeu." };
      if (this.windows) await this.lookInside(true);
      if (!probe.program) return { ok: false, detail: `Não encontrei o Antigravity CLI (agy) dentro do ${where}. O antigo Gemini CLI não serve.` };
      this.held("agy", probe.bubblewrap);
      if (!probe.bubblewrap) return { ok: false, detail: `Falta no ${where} o programa que prende a IA à pasta de trabalho (bubblewrap).` };
      const said = await (this.options.gemini ?? askAccount)(probe.program, { signal });
      if (signal.aborted) throw new Interrupted();
      // The words with “conta” are only for what is solved by signing in again: the page goes by them.
      return said.state === "connected" ? { ok: true, detail: `Conta conectada no ${where}.` } : { ok: false, detail: said.state === "signin" ? `O Gemini do ${where} está sem conta conectada.` : said.detail };
    }
    if (tool === "opencode") {
      const wsl = this.windows ? locate("wsl") : null, where = this.windows ? this.standard() || "Ubuntu" : "Linux";
      const probe = this.windows && !wsl ? null : readOpencodeProbe((await run(wsl ?? "/bin/sh", wsl ? ["-e", "sh", "-s"] : ["-s"], ENV(), 90_000, signal, opencodeProbe())).text);
      if (!probe) return { ok: false, detail: "O opencode roda dentro do Ubuntu (WSL), que não respondeu." };
      if (this.windows) await this.lookInside(true);
      if (!probe.program) return { ok: false, detail: `Não encontrei o opencode dentro do ${where}.` };
      this.held("opencode", probe.bubblewrap);
      return probe.bubblewrap ? { ok: true, detail: `Instalado no ${where}. Não precisa de conta.` } : { ok: false, detail: `Falta no ${where} o programa que prende a IA à pasta de trabalho (bubblewrap).` };
    }
    const file = this.options.programs()[tool];
    const name = tool === "claude" ? "Claude Code" : "Codex";
    if (!file) return { ok: false, detail: `Não encontrei o ${name} neste computador.` };
    if (tool === "codex") return (await run(file, ["login", "status"], codexEnvironment(), 60_000, signal)).ok ? { ok: true, detail: "Conta conectada." } : { ok: false, detail: "Sem conta conectada." };
    const output = await run(file, ["auth", "status", "--json"], claudeEnvironment(), 60_000, signal);
    let connected = false;
    try { connected = JSON.parse(output.text.slice(output.text.indexOf("{"), output.text.lastIndexOf("}") + 1)).loggedIn === true; } catch { /* not connected */ }
    return connected ? { ok: true, detail: "Conta conectada." } : { ok: false, detail: "Sem conta conectada." };
  }

  /** The last look at the account. A use that came back without it says more than what the program says of itself. */
  private tested(tool: Testable): Tested | null {
    const seen = this.tests.get(tool) ?? null, out = tool === "docker" ? null : this.options.accounts?.since(tool) ?? null;
    return out === null || seen && !seen.ok && seen.at >= out ? seen : { ok: false, detail: "Sem conta conectada.", at: out };
  }
  private held(command: string, ok: boolean): void { if (ok) this.unheld.delete(command); else this.unheld.add(command); }

  /**
   * Runs the same verification script as the terminal. It ends by using a little of the account quota. One at a time:
   * the next ones wait in line and begin by themselves.
   */
  verify(tool: Verifiable): Verification {
    if (this.closed || this.work.signal.aborted || this.options.paused?.()) throw new Interrupted();
    if (this.verification?.running) {
      if (this.verification.tool !== tool && !this.line.includes(tool)) this.line.push(tool);
      return this.verification;
    }
    this.line = this.line.filter(t => t !== tool);
    this.put(tool, { running: true, ok: null, lines: [], at: this.options.clock(), stage: this.throughLinux(tool) ? "linux" : "computer", need: null, again: false, ended: null });
    void this.start(() => this.prove(tool)).catch(() => {}).then(() => this.next());
    return this.verification!;
  }
  /** Leaves the line. What is already being verified goes on. */
  unqueue(tool: Verifiable): void { this.line = this.line.filter(t => t !== tool); }
  private next(): void {
    if (this.closed || !this.line.length || this.verification?.running) return;
    if (this.options.busy?.()) { clearTimeout(this.waiting); this.waiting = setTimeout(() => this.next(), 3_000); this.waiting.unref(); return; }
    try { this.verify(this.line[0]!); } catch { this.line = []; }
  }
  private throughLinux(tool: Verifiable): boolean { return this.windows && IN_LINUX.includes(COMMAND_OF[tool]); }
  private put(tool: Verifiable, patch: Partial<Verification>): void { this.verified.set(tool, this.verification = { ...this.verification!, ...patch, tool }); }
  private async prove(tool: Verifiable): Promise<void> {
    const { signal } = this.work, linux = this.throughLinux(tool);
    const end = (ok: boolean, need: Verification["need"], lines = this.verification!.lines) => this.put(tool, { running: false, ok, need: ok ? null : need, lines, ended: this.options.clock() });
    try {
      for (const again of [false, true]) {
        if (linux) {
          // A Linux that was closed takes a while to answer for the first time. It is opened and read here, so that the script finds it awake.
          this.put(tool, { stage: "linux", again });
          await this.check(true, "linux");
          if (this.wsl.state !== "read") await this.check(true, "linux");
          if (this.wsl.state !== "read") return end(false, "linux", ["O Linux do Windows (WSL) não respondeu."]);
        }
        const ok = await this.follow(tool), { lines } = this.verification!;
        if (signal.aborted) return end(false, null, this.closed ? lines : [...lines, "Interrompida por “Parar os agentes”."]);
        if (ok) this.options.accounts?.enter(tool);
        if (ok || again || !silent(lines)) return end(ok, needOf(lines));
      }
    } catch (error) { end(false, null, [...this.verification!.lines, error instanceof Interrupted ? "Interrompida por “Parar os agentes”." : (error as Error).message]); }
  }
  /** One run of the script, with its lines as they come. */
  private follow(tool: Verifiable): Promise<boolean> {
    const lines: string[] = [];
    let rest = "";
    const child = spawn(process.execPath, [(this.options.scripts ?? { claude: script("verificar.ts"), codex: script("verificar-codex.ts"), gemini: script("verificar-gemini.ts"), opencode: script("verificar-opencode.ts") })[tool]], { cwd: fileURLToPath(new URL("../../", import.meta.url)), windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    const publish = () => {
      // The case in progress is written before its result, in a line that has not ended.
      const now = /…\s+(.+)$/.exec(rest.split("\r").pop()!)?.[1] ?? /^\s*(?:OK|FALHA)\s+([^:]+):/.exec(lines.at(-1) ?? "")?.[1], stage = now ? stageOf(now) : null, before = this.verification!.stage;
      this.put(tool, { lines: lines.slice(-40), stage: stage && STAGES.indexOf(stage) > STAGES.indexOf(before) ? stage : before === "linux" ? "computer" : before });
    };
    const read = (chunk: string) => {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop()!;
      // `\r` rewrites the line on a terminal; only the last text counts.
      lines.push(...parts.map(l => redactSecrets(l.trimEnd().split("\r").pop()!.trim()).slice(0, 900)).filter(l => l && !/ExperimentalWarning|--trace-warnings/.test(l)));
      publish();
    };
    for (const stream of [child.stdout, child.stderr]) { stream.setEncoding("utf8"); stream.on("data", read); }
    publish();
    return new Promise(done => {
      child.once("error", error => { lines.push(error.message); this.child = null; publish(); done(false); });
      child.once("close", code => { if (rest.trim()) read("\n"); this.child = null; done(code === 0); });
    });
  }

  /** The steps of one click. Empty: this tool has none here, and the page only shows its site. */
  private plan(tool: Tool, kind: InstallKind): readonly Step[] {
    if (tool.byHand) return [];
    const steps = this.steps(tool), there = this.windows && IN_LINUX.includes(tool.command);
    if (kind === "login") return steps.filter(s => / login$/.test(s.command));
    // `agy logout` also cleans the keyring. The files are what the Primorion uses: without them the account is out, whatever it answers.
    if (kind === "logout") return steps.filter(s => / login$/.test(s.command)).map(({ where, command }) => ({ where, command: command === "agy login" ? 'AGY_CLI_FORCE_FILE_TOKEN_STORAGE=true timeout 60 agy logout </dev/null; rm -f "$HOME/.gemini/antigravity-cli/antigravity-oauth-token" "$HOME/.gemini/antigravity-cli/antigravity-oauth-token-unified" "$HOME/.gemini/antigravity-cli/antigravity-oauth-token-unified-session"' : command.replace(/ login$/, " logout"), note: "Sai da sua conta." }));
    if (kind === "fix" && this.unheld.has(tool.command)) return steps.slice(0, 1);
    // The Linux of Windows is there and no system was put in it: what the restart left to do.
    if (tool.command === "wsl") { if (this.halfLinux()) return kind === "install" ? [{ where: POWERSHELL, command: "wsl --install -d Ubuntu", asks: true as const, note: "Instala o Ubuntu e pede para você criar um nome e uma senha. Anote a senha: ela é pedida ao instalar programas nele." }] : []; if (kind === "install" && this.wsl.state !== "none") return []; }
    if (tool.command === "WindowsSandbox" && (this.homeEdition() || this.found.has(tool.command))) return [];
    if (kind === "fix") return tool.command === "docker" && this.refused ? dockerAccess(this.windows ? this.standard() : "") : [];
    if (kind === "install") return steps;
    const command = this.updateOf(tool);
    return command ? [{ where: there ? UBUNTU : this.windows ? POWERSHELL : TERMINAL, command }] : [];
  }
  /** Gives up what is running. For a sign-in that the person left in the middle, and to start again in a window. What Windows does as administrator cannot be ended from here. */
  cancel(): void { if (this.installation?.state === "running" && !this.elevated()) this.leaving?.abort(); }
  private elevated(): boolean { const now = this.installation; return now?.state === "running" && now.steps[now.step - 1]?.where === ADMIN; }
  private asked: Asked[] = [];
  /** What was asked for before the Primorion closed, or the computer restarted. It only goes on when the person says so. */
  private left: Asked[] = [];
  /** After Windows asks for a restart, nothing else begins: what waits goes on afterwards. */
  private restarting = false;
  private seenAt = 0;
  private busyInstalling(): boolean { return !!this.installation && ["running", "checking"].includes(this.installation.state); }
  private keep(): void {
    const now = this.installation, open = now && (this.busyInstalling() || this.restarting) && !["login", "logout"].includes(now.kind) ? [{ tool: now.tool, kind: now.kind, show: false }] : [];
    this.options.pending?.save(JSON.stringify([...open, ...this.asked, ...this.left]));
  }
  private recall(): void {
    try {
      const all = JSON.parse(this.options.pending?.load() ?? "[]") as Asked[];
      this.left = all.filter(a => TOOLS.some(t => t.command === a?.tool) && ["install", "update", "fix"].includes(a.kind)).slice(0, 20).map(({ tool, kind }) => ({ tool, kind, show: false }));
    } catch { /* nothing was kept, or it does not open */ }
  }
  private nameOf(command: string): string { return command === "wsl" ? "Linux" : TOOLS.find(t => t.command === command)?.name ?? command; }
  /** Leaves the line of the installations. */
  forget(command: string): void { this.asked = this.asked.filter(a => a.tool !== command); this.keep(); }
  /** The person decides about what was left in the middle: it goes on, or it is forgotten. */
  resume(on: boolean): void {
    const all = this.left; this.left = [];
    if (on) this.asked.push(...all.filter(a => !this.asked.some(b => b.tool === a.tool)));
    this.keep();
    // The computer is looked at first: after a restart, what was missing may already be there.
    if (on) void (this.checkedAt && !this.checking ? this.check(this.asked.some(a => IN_LINUX.includes(a.tool))) : this.checking ?? Promise.resolve()).catch(() => {}).then(() => this.advance());
  }
  /** The person saw how it ended. */
  seen(): void { this.seenAt = this.installation?.at ?? 0; }
  /** The next of the line. What is already there leaves it without a word. */
  private advance(): void {
    if (this.closed || this.busyInstalling() || this.restarting || this.options.paused?.()) return;
    for (let next = this.asked.shift(); next; next = this.asked.shift()) {
      const tool = TOOLS.find(t => t.command === next!.tool)!, there = this.windows && IN_LINUX.includes(tool.command) ? this.inside.has(tool.command) : this.found.has(tool.command) || this.inside.has(tool.command);
      if (next.kind === "install" && (tool.command === "wsl" ? !this.plan(tool, "install").length : there)) continue;
      try { this.begin(tool, next.kind, next.show); return; }
      catch (error) { if (error instanceof Interrupted) { this.asked.unshift(next); break; } this.installation = { tool: tool.command, name: tool.name, kind: next.kind, state: "failed", step: 1, steps: [], restart: false, detail: (error as Error).message, at: this.options.clock(), shown: false, code: false }; }
    }
    this.keep();
  }
  /** In few words, for the bar on the top of every screen. Null: there is nothing to say. */
  installing(): Installing | null {
    const now = this.installation;
    if (!now || (!this.busyInstalling() && !this.asked.length && this.seenAt === now.at) || (now.state === "failed" && now.detail === "Cancelado." && !this.asked.length)) return null;
    return { tool: now.tool, key: keyOf(now.tool) ?? null, name: this.nameOf(now.tool), kind: now.kind, state: now.state, step: now.step, total: now.steps.length, restart: now.restart, detail: now.detail, at: now.at, queue: this.asked.map(a => this.nameOf(a.tool)),
      needs: now.state === "done" && now.restart ? "restart" : now.state !== "running" ? null : now.code ? "code" : now.shown ? "window" : this.elevated() ? "windows" : null };
  }
  /** For every screen: the search that is going on, and each activation, going on or ended in the last hour. */
  looking(): Looking {
    const recent = this.options.clock() - 3_600_000;
    return { search: this.search_ && { place: this.search_.place, tool: this.search_.tool, at: this.search_.at }, queue: this.line,
      proofs: [...this.verified.values()].filter(v => v.running || (v.ended ?? 0) > recent).map(v => ({ tool: v.tool, running: v.running, ok: v.ok, need: v.need, stage: v.stage, at: v.at, ended: v.ended, again: v.again, failed: v.running ? [] : v.lines.filter(l => /^\s*FALHA/.test(l)) })) };
  }
  interrupted(): readonly string[] { return this.left.map(a => this.nameOf(a.tool)); }
  private leaving: AbortController | null = null;
  private halfLinux(): boolean { return this.windows && this.wsl.state === "none" && !!this.found.get("wsl")?.version; }
  /** The Home editions of Windows do not have the Sandbox. */
  private homeEdition(): boolean { return /^Core/i.test(this.edition ?? ""); }
  private updateOf(tool: Tool): string | null {
    return this.windows && IN_LINUX.includes(tool.command) ? tool.command === "opencode" ? tool.update! : `${tool.command} update` : tool.update ?? null;
  }
  /** Opens the window and follows it. What decides at the end is finding the tool, not what the window said. */
  install(command: string, kind: InstallKind, show = true): void {
    const tool = TOOLS.find(t => t.command === command);
    if (!tool) throw new Error("O Primorion não conhece esta ferramenta.");
    if (this.closed || this.options.paused?.()) throw new Interrupted();
    if (!this.terminal) throw new Error("Neste computador o Primorion não abre o terminal. Copie os comandos e rode você mesmo.");
    const waits = [this.installation?.tool, ...this.asked.map(a => a.tool)].includes("wsl") && (this.busyInstalling() || this.restarting);
    if (!this.busyInstalling() && !this.restarting) return this.begin(tool, kind, show);
    // A sign-in opens the browser, and that cannot come by surprise later.
    // The one that was given up is still being ended in the Linux: the same one, asked for again, comes right after it.
    const again = this.busyInstalling() && this.installation!.tool === command && !!this.leaving?.signal.aborted;
    if ((kind === "login" || kind === "logout") && !again) throw new Error(`Espere terminar: ${this.installation!.name}.`);
    if (!this.plan(tool, kind).length) throw new Error(`O ${tool.name} não tem como ser instalado por aqui. Use o site oficial.`);
    if (!waits && this.wsl.state === "none" && this.plan(tool, kind).some(s => s.where === UBUNTU)) throw new Error(`O ${tool.name} roda no Linux do Windows (WSL). Instale o WSL primeiro.`);
    if (this.installation!.tool === command && this.busyInstalling() && !this.leaving?.signal.aborted) return;
    const rest = this.asked.filter(a => a.tool !== command), mine = { tool: command, kind, show };
    this.asked = again ? [mine, ...rest] : [...rest, mine];
    this.keep();
  }
  private begin(tool: Tool, kind: InstallKind, show: boolean): void {
    const { command } = tool, steps = this.plan(tool, kind), inLinux = steps.some(s => s.where === UBUNTU);
    if (!steps.length) throw new Error(`O ${tool.name} não tem como ser instalado por aqui. Use o site oficial.`);
    if (inLinux && this.wsl.state === "none") throw new Error(`O ${tool.name} roda no Linux do Windows (WSL). Instale o WSL primeiro.`);
    const title = { install: "Instalar", update: "Atualizar", login: "Entrar na conta:", logout: "Sair da conta:", fix: "Resolver:" }[kind];
    const shown = show || steps.some(s => s.asks);
    const put = (patch: Partial<Installation>) => { this.installation = { ...this.installation!, ...patch }; };
    this.installation = { tool: command, name: tool.name, kind, state: "running", step: 1, steps, restart: !!tool.restart && !this.halfLinux(), detail: "", at: Math.max(this.options.clock(), (this.installation?.at ?? 0) + 1), shown, code: false };
    const mark = randomBytes(9).toString("hex");
    this.keep();
    const stop = this.leaving = new AbortController(); let late = false;
    // Who closed the browser does not come back to say it.
    const timer = kind === "login" ? setTimeout(() => { late = true; stop.abort(); }, 600_000) : undefined; timer?.unref();
    const where = shown ? "Leia a mensagem na janela que abriu e tente de novo." : "Clique em “Ver no terminal” para acompanhar e ler a mensagem.";
    void runSteps(this.terminal!, `${title} ${tool.name} | Primorion`, steps, this.standard(), step => put({ step }), { shown, signal: stop.signal, mark, onCode: () => put({ code: true }) }).finally(() => clearTimeout(timer)).then(async ended => {
      if (this.closed) return;
      put({ code: false });
      // Only when nothing of it is left in the Linux is it said to be over.
      if (stop.signal.aborted && inLinux && !await this.clear(mark)) return put({ state: "failed", detail: "Cancelado, mas uma parte pode continuar rodando no Linux. Se for tentar de novo, reinicie o computador antes." });
      if (stop.signal.aborted) return put({ state: "failed", detail: late ? "O tempo para entrar na conta acabou. Tente de novo quando puder." : "Cancelado." });
      put({ state: "checking", step: steps.length });
      if (this.checking) await this.checking.catch(() => {});
      // An account changes nothing of what is installed: only it is asked, and the whole computer is not searched again.
      const known = this.windows && IN_LINUX.includes(command) ? this.inside.has(command) : this.found.has(command) || this.inside.has(command);
      if (!["login", "logout"].includes(kind) || !known) await this.check(inLinux || command === "wsl");
      const there = this.windows && IN_LINUX.includes(command) ? this.inside.has(command) : this.found.has(command) || this.inside.has(command), key = keyOf(command) ?? (command === "docker" ? "docker" as const : null);
      const test = key && there ? await this.ask(key) : null;
      // These two only finish after the computer restarts, and wsl.exe is in every Windows: here what the window said is what counts.
      if (kind === "install" && (command === "wsl" || command === "WindowsSandbox")) return put((this.installation!.restart ? this.restarting = ended || (command === "wsl" && this.halfLinux()) : ended && !this.halfLinux()) ? { state: "done", detail: this.installation!.restart ? "Reinicie o computador para terminar." : "" } : { state: "failed", detail: `A instalação do ${tool.name} não terminou. ${where}` });
      // The program saying that it ended is not the account being there. Only what was looked at counts.
      if (kind === "logout") return put(test && !test.ok ? { state: "done", detail: "" } : { state: "failed", detail: `A conta continua conectada. ${where}` });
      if (kind === "login" && there && !test?.ok) return put({ state: "failed", detail: ended ? `O navegador pode ter confirmado, mas a conta não ficou guardada. ${test?.detail ?? ""} Tente entrar de novo.` : `A entrada na conta não terminou. ${where}` });
      if (!there) return put({ state: "failed", detail: ended ? `Os comandos terminaram, mas não encontrei o ${tool.name}. Se ele pedir, reinicie o computador e clique em “Procurar neste computador”.` : `A instalação do ${tool.name} não terminou. ${where}` });
      if (!ended && (kind !== "install" || test?.ok === false)) return put({ state: "failed", detail: test?.ok === false ? test.detail : shown ? "A janela foi fechada ou parou antes do fim." : `Parou antes do fim. ${where}` });
      if (kind === "login" && ended && test?.ok && key && key !== "docker") this.options.accounts?.enter(key);
      put({ state: "done", detail: this.installation!.restart && kind === "install" ? "Reinicie o computador para terminar." : test?.detail ?? "" });
      // The activation stopped only because of the account: it goes on from here by itself.
      if (kind === "login" && test?.ok && key && key !== "docker" && this.verified.get(key)?.need === "login") try { this.verify(key); } catch { /* stopped by the person */ }
    }).catch(error => put({ state: "failed", detail: error instanceof Interrupted ? "A instalação terminou, mas não conferi: está tudo parado." : "Não consegui abrir a janela do terminal. Copie os comandos e rode você mesmo." })).then(() => { if (this.closed) return; this.keep(); this.advance(); });
  }
  private async clear(mark: string): Promise<boolean> {
    const wsl = this.windows ? locate("wsl") : null, distro = this.standard();
    if (!wsl) return true;
    try { return /^@limpo/m.test((await this.start(() => run(wsl, [...(distro ? ["-d", distro] : []), "-u", "root", "-e", "sh", "-s"], ENV(), 30_000, this.work.signal, clearing(mark)))).text); } catch { return false; }
  }
  /** Everything that helps to find out why an AI is not turned on, to be copied. Neither names of the person nor of the account, and nothing that the programs of others wrote about it. */
  copy(tool: Verifiable): Promise<string> {
    return this.start(async () => {
      const { signal } = this.work, command = COMMAND_OF[tool], t = TOOLS.find(x => x.command === command)!, linux = this.throughLinux(tool), verified = this.verified.get(tool), work = this.installation?.tool === command ? this.installation : null;
      const lines = [`IA: ${t.name}`, `Sistema: ${process.platform} ${process.arch}`];
      let program: string | null = null;
      if (tool === "gemini") {
        const wsl = this.windows ? locate("wsl") : null, probe = this.windows && !wsl ? null : readGeminiProbe((await run(wsl ?? "/bin/sh", wsl ? ["-e", "sh", "-s"] : ["-s"], ENV(), 90_000, signal, geminiProbe())).text);
        lines.push(probe ? `Linux: respondeu${probe.distro ? `, ${probe.distro}` : ""}. Programa: ${probe.program ? "achado" : "não achado"}. bubblewrap: ${probe.bubblewrap ? "sim" : "não"}` : "Linux: não respondeu");
        program = probe?.program ?? null;
      } else lines.push(...(linux ? [`Linux: ${{ none: "não instalado", closed: "fechado", read: "aberto", failed: "não respondeu" }[this.wsl.state]}`] : []), `Versão: ${(linux ? this.inside : this.found).get(command)?.version ?? "não achada"}`);
      if (work) lines.push("", `Último pedido: ${{ install: "instalar", update: "atualizar", login: "entrar na conta", logout: "sair da conta", fix: "resolver" }[work.kind]}, ${{ running: "andando", checking: "conferindo", done: "deu certo", failed: "não deu certo" }[work.state]}. ${work.detail}`.trim());
      if (verified) lines.push("", "Última ativação:", ...verified.lines);
      if (program) lines.push("", "Conta:", ...await accountReport(program, { signal }));
      if (signal.aborted) throw new Interrupted();
      return anonymous(lines.join("\n"));
    });
  }
  /** A program that was just installed is only in the PATH of who opens afterwards. This is the one Windows has now. */
  private async freshPath(): Promise<void> {
    if (process.platform !== "win32") return;
    const powershell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const output = await run(powershell, ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User')"], ENV(), 20_000, this.work.signal);
    if (!output.ok) return;
    const key = Object.keys(process.env).find(k => k.toUpperCase() === "PATH") ?? "Path", now = (process.env[key] ?? "").split(";");
    const known = [path.join(homedir(), ".local", "bin"), path.join(homedir(), ".opencode", "bin"), path.join(homedir(), "scoop", "shims"), path.join(process.env.APPDATA ?? homedir(), "npm"), path.join(process.env.LOCALAPPDATA ?? homedir(), "Microsoft", "WinGet", "Links")].filter(isFolder);
    const added = [...output.text.split(/[;\r\n]+/), ...known].map(p => p.trim()).filter(p => path.isAbsolute(p) && !now.some(n => n.toLowerCase() === p.toLowerCase()));
    if (added.length) process.env[key] = [...now, ...new Set(added)].join(";");
  }

  /** Asks the official sites for the newest versions. Only when the operator clicks: it is the only call to the internet here. */
  lookForUpdates(): Promise<void> { return this.start(() => this.search()); }
  private async search(): Promise<void> {
    const { signal } = this.work;
    const get = async (url: string) => {
      const response = await (this.options.fetch ?? fetch)(url, { headers: { Accept: "application/json", "User-Agent": "agent-harness" }, signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json() as any;
    };
    const newer = (candidate: string, version: string, security = false): Release | null => compareVersions(candidate, version) > 0 ? { version: candidate, security } : null;
    const add = (command: string, url: string, rule: (body: any) => (version: string, system: System) => Release | null) => get(url).then(body => { if (!signal.aborted) this.releases.set(command, rule(body)); });
    const major = (version: string) => version.split(".")[0]!, line = (version: string) => version.split(".").slice(0, 2).join(".");
    const jobs = [
      // Node.js and .NET keep several lines alive: only the installed one is compared.
      add("node", "https://nodejs.org/dist/index.json", (all: { version: string; security: boolean }[]) => version => {
        const later = all.filter(r => major(r.version.slice(1)) === major(version) && compareVersions(r.version, version) > 0).sort((x, y) => compareVersions(y.version, x.version));
        return later[0] ? { version: later[0].version.slice(1), security: later.some(r => r.security) } : null;
      }),
      add("dotnet", "https://builds.dotnet.microsoft.com/dotnet/release-metadata/releases-index.json", body => version => {
        const found = body["releases-index"].find((r: any) => r["channel-version"] === line(version));
        return found ? newer(String(found["latest-sdk"]), version, found.security === true) : null;
      }),
      add("go", "https://go.dev/dl/?mode=json", (all: { version: string }[]) => version => newer(all[0]!.version.slice(2), version)),
      add("uv", "https://api.github.com/repos/astral-sh/uv/releases/latest", body => version => newer(String(body.tag_name), version)),
      ...(this.windows ? [
        add("git", "https://api.github.com/repos/git-for-windows/git/releases/latest", body => (version, system) => system === "Windows" ? newer(String(body.tag_name).replace(/^v/, ""), version) : null),
        add("wsl", "https://api.github.com/repos/microsoft/WSL/releases/latest", body => version => newer(String(body.tag_name), version)),
      ] : []),
      ...TOOLS.filter(t => t.pack && t.command !== "npm" && (this.found.has(t.command) || this.inside.has(t.command))).map(t => add(t.command, `https://registry.npmjs.org/${t.pack}/latest`, body => version => newer(String(body.version), version))),
    ];
    const results = await Promise.allSettled(jobs);
    if (signal.aborted) throw new Interrupted();
    if (results.every(r => r.status === "rejected")) throw new Error("Não consegui consultar as versões novas. Confira a internet e tente de novo.");
    this.releasesAt = this.options.clock();
  }

  /** The official commands for this computer. `winget` ones are left out where it does not exist. */
  private steps(tool: Tool): readonly Step[] {
    const steps = this.windows ? tool.install?.windows : tool.install?.linux;
    return steps?.filter(s => this.winget || !s.command.startsWith("winget ")) ?? [];
  }
  tools(real: Real) {
    return TOOLS.filter(t => !t.windowsOnly || this.windows).map(tool => {
      const seen = this.found.get(tool.command);
      const key = keyOf(tool.command), provider = key ? real[key] : null;
      const release = this.releases.get(tool.command);
      const here: System = this.windows ? "Windows" : process.platform === "darwin" ? "macOS" : "Linux";
      const follows = (system: System) => !!release && !(tool.command === "git" && system !== "Windows");
      const place = (system: System, found: Seen) => ({ system, file: found.file, version: found.version, latest: release && found.version ? release(found.version, system) : null, compared: follows(system) && !!found.version });
      const verified = /\d+\.\d+\.\d+/.exec(provider?.claudeVersion ?? "")?.[0] ?? null;
      // Some work in the Linux of WSL. While it is closed, the verified one is what is known.
      const there = IN_LINUX.includes(tool.command) && this.windows, proved = there && provider!.ready ? wslTarget(this.options.programs()[key!] ?? "") : null;
      const linux = this.inside.get(tool.command) ?? (proved ? { file: proved.file, version: verified } : undefined);
      const found = [...(seen ? [place(here, seen)] : []), ...(linux ? [place("Linux", linux)] : [])], places = there ? found.reverse() : found;
      const main = there ? linux : seen;
      // Not there is not the same as not looked at, and neither is the same as being only in Windows.
      const lack = !there || linux || !this.checkedAt ? null : this.wsl.state === "closed" || this.wsl.state === "failed" ? "closed" as const : seen ? "elsewhere" as const : null;
      return {
        command: tool.command, key: key ?? null, name: tool.name, group: tool.group, purpose: tool.purpose, site: tool.site, updateCommand: this.updateOf(tool), install: tool.command === "wsl" && this.halfLinux() ? this.plan(tool, "install") : this.steps(tool),
        /** What one click can do here. `needsLinux`: the Linux of Windows comes first. */
        can: this.terminal ? INSTALL_KINDS.filter(kind => this.plan(tool, kind).length) : [], needsLinux: this.windows && !!this.checkedAt && this.wsl.state === "none" && this.steps(tool).some(s => s.where === UBUNTU), restart: !!tool.restart,
        /** What to run when the test found the problem and there is a known way out. */
        fix: tool.command === "wsl" ? [] : this.plan(tool, "fix"),
        minimum: tool.minimum ?? null, why: tool.why ?? "", version: main?.version ?? null,
        state: !this.checkedAt && !main ? "checking" as const : !main ? "missing" as const : tool.minimum && main.version && compareVersions(main.version, tool.minimum) < 0 ? "old" as const : "ok" as const,
        /** Every system of this computer where it was found. The first one is where the Primorion runs. */
        places, lack, home: there ? "Linux" as const : here, latest: main ? places[0]!.latest : null,
        test: this.tested(key ?? (tool.command as Testable)),
        /** For the agents: whether real runs may use it, and why not. */
        released: provider ? { ready: provider.ready, reason: provider.reason, at: provider.checkedAt, version: verified, changed: provider.ready && !!main?.version && !!verified && main.version !== verified } : null,
      };
    });
  }
  /** What stops the work, for the notice in the menu. Optional tools never count. */
  problems(real: Real): string[] {
    const tools = this.tools(real), agents = tools.filter(t => t.group === "agent");
    return [
      ...tools.filter(t => t.group === "essential").flatMap(t => t.state === "missing" ? [`${t.name} não foi encontrado.`] : t.state === "old" ? [`${t.name} está em uma versão antiga.`] : []),
      ...(agents.some(t => t.state === "checking") ? [] : !real.ready ? ["Nenhuma IA ativada ainda."] : agents.filter(t => t.released?.ready && t.test?.ok === false).map(t => /conta/.test(t.test!.detail) ? `O ${t.name} está sem conta conectada.` : `O ${t.name} precisa de atenção.`)),
    ];
  }
  report(db: DatabaseSync, databasePath: string, real: Real) {
    const integrity = String(db.prepare("PRAGMA quick_check").get()!.quick_check);
    return {
      hardware: this.hardware, suggestion: this.hardware && suggestModel(this.hardware), checkedAt: this.checkedAt, checking: this.checking !== null, releasesAt: this.releasesAt, platform: `${process.platform} ${process.arch}`,
      wsl: this.wsl, distros: this.distros, tools: this.tools(real), problems: this.problems(real), verification: this.verification, verifications: Object.fromEntries(this.verified) as Partial<Record<Verifiable, Verification>>, queue: this.line, search: this.search_, windowsAt: this.windowsAt, halfLinux: this.halfLinux(), sandbox: this.homeEdition() ? "never" as const : this.found.has("WindowsSandbox") ? "on" as const : "off" as const, installation: this.installation && { ...this.installation, /** Whether it can be given up now. */ stops: !this.elevated() }, installQueue: this.asked.map(a => a.tool), installs: this.terminal !== null, real,
      database: { path: databasePath, integrity, sqlite: String(db.prepare("SELECT sqlite_version() AS v").get()!.v), schema: Number(db.prepare("PRAGMA user_version").get()!.user_version) },
    };
  }
  async close(): Promise<void> {
    this.closed = true;
    await this.stop();
  }
}
