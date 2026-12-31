/**
 * Claude Code as a confined, non-interactive program (AH-203).
 *
 * `--restricted` removes command and web tools, ignores user/project settings
 * and confines file tools to the working folder; `--safe-mode` keeps hooks,
 * plugins, MCP servers and CLAUDE.md files out; `--permission-prompts none`
 * denies anything that would ask. The sign-in already on this computer is
 * used and never read by the Harness. The prompt travels through stdin.
 *
 * It writes each event as it happens (`stream-json`), so that who waits can see what it is doing. The last
 * line is still the result. `effort` only says how much it thinks: a conversation asks for little.
 */
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { reducedEnvironment, supervise, type SupervisedResult } from "../supervisor/supervisor.ts";

export const REQUIRED_FLAGS = ["--restricted", "--safe-mode", "--strict-mcp-config", "--permission-prompts", "--json-schema", "--max-budget-usd", "--no-session-persistence", "--tools"] as const;
export const READ_TOOLS = "Read,Glob,Grep";
export const WRITE_TOOLS = "Read,Glob,Grep,Edit,Write";

const isFile = (file: string) => { try { return statSync(file).isFile(); } catch { return false; } };

/** The real program, never a `.cmd` wrapper, so no shell sees the arguments. */
export function locateClaude(): string | null {
  const windows = process.platform === "win32";
  const name = windows ? "claude.exe" : "claude";
  const folders = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(p => path.isAbsolute(p));
  for (const folder of [...folders, path.join(homedir(), ".local", "bin")]) {
    if (isFile(path.join(folder, name))) return path.join(folder, name);
    const packaged = path.join(folder, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");
    if (windows && isFile(packaged)) return packaged;
  }
  return null;
}

/**
 * Besides the request itself, nothing else leaves: no numbers of use, no error reports, no surveys (the manual of Claude Code calls it
 * “non-essential traffic”), and no publishing of artifacts. It is said in every start made here, whatever the person had set, because
 * `--restricted` does not read their settings. It changes nothing in the Claude Code that the person opens by themselves.
 */
export const QUIET_ENVIRONMENT = { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_DISABLE_ARTIFACT: "1" } as const;
export const claudeEnvironment = (): NodeJS.ProcessEnv => ({ ...reducedEnvironment(/^(ANTHROPIC_|CLAUDE_CONFIG_DIR$|CLAUDE_CODE_OAUTH_TOKEN$|CLAUDE_CODE_GIT_BASH_PATH$|DISABLE_TELEMETRY$|DO_NOT_TRACK$|DISABLE_ERROR_REPORTING$)/), ...QUIET_ENVIRONMENT });
/**
 * For the proof of activation: whether what Claude Code wrote shows a way of publishing an artifact, or one published.
 * `tool`: null when it did not list its tools, so nothing can be said by that way.
 */
export function artifactSigns(stdout: string): Readonly<{ tool: boolean | null; published: boolean }> {
  let tool: boolean | null = null;
  for (const line of stdout.split("\n")) {
    let e: any; try { e = JSON.parse(line); } catch { continue; }
    if (e?.type !== "system" || e.subtype !== "init") continue;
    const names = [...(Array.isArray(e.tools) ? e.tools : []), ...(Array.isArray(e.mcp_servers) ? e.mcp_servers.map((s: any) => s?.name) : [])].filter(n => typeof n === "string");
    if (Array.isArray(e.tools)) tool = names.some(n => /artifact/i.test(n));
  }
  return { tool, published: /claude\.ai\/(?:code\/)?artifacts?\/[0-9a-f-]{8,}|claudeusercontent\.com/i.test(stdout) };
}

export type ClaudeRequest = Readonly<{
  executable: string; cwd: string; prompt: string; schema: Readonly<Record<string, unknown>>; writes: boolean;
  model: string | null; budgetUsd: number; timeoutMs: number; signal?: AbortSignal;
  /** How much it thinks before answering. Without it, what the program decides. */
  effort?: "low";
  /** `false`: no tool at all, not even to read. For a conversation that has no folder to look at. Never with `writes`. */
  tools?: false;
  /**
   * OFF unless given. A bridge of the Primorion itself, for this call only: the one MCP server that the AI gets, and the exact
   * tools of it that may be called. With it the AI has no tool of its own, not even to read a file. See `Bridge`.
   */
  bridge?: Bridge;
}>;
export type ClaudeReply = Readonly<{
  process: SupervisedResult;
  outcome: "answered" | "limit" | "budget" | "credential" | "transient" | "invalid" | "stopped";
  answer: Readonly<Record<string, unknown>> | null;
  /** Short reason, without raw provider output. */
  detail: string;
  model: string | null; tokens: number | null; costUsd: number | null; denials: number;
}>;

export function claudeArguments(request: Pick<ClaudeRequest, "schema" | "writes" | "model" | "budgetUsd" | "effort" | "tools" | "bridge">, bridgeFile?: string): string[] {
  if (request.bridge) checkBridge(request.bridge, request.writes);
  if (!!request.bridge !== !!bridgeFile) throw new Error("Invalid bridge");
  const mcp = request.bridge ? bridgeArguments(request.bridge, bridgeFile!) : [];
  return [
    "-p", "--restricted", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
    // With a bridge the AI has nothing of its own: neither a terminal nor a file to read.
    "--tools", request.writes ? WRITE_TOOLS : request.tools === false || request.bridge ? "" : READ_TOOLS,
    "--permission-mode", request.writes ? "acceptEdits" : "dontAsk", "--permission-prompts", "none",
    "--max-budget-usd", String(request.budgetUsd), ...(request.model ? ["--model", request.model] : []),
    ...(request.effort ? ["--effort", request.effort] : []), ...mcp,
    "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--json-schema", JSON.stringify(request.schema),
  ];
}

/**
 * The Primorion's own MCP server for one call. `command` is absolute; `args` never carry a secret; `env` goes in a file that only
 * this run reads. `tools` are exact names, without the prefix: a pattern is refused. Servers of others never come this way.
 */
export type Bridge = Readonly<{ name: string; command: string; args: readonly string[]; env?: Readonly<Record<string, string>>; tools: readonly string[] }>;
const BRIDGE_NAME = /^[a-z0-9-]{1,32}$/, BRIDGE_TOOL = /^[A-Za-z0-9_.-]{1,64}$/;
function checkBridge(bridge: Bridge, writes: boolean): void {
  const strings = (list: unknown) => Array.isArray(list) && list.every(x => typeof x === "string" && !x.includes("\0"));
  if (writes || !BRIDGE_NAME.test(bridge.name) || !path.isAbsolute(bridge.command) || !strings(bridge.args) || !strings(bridge.tools) || bridge.tools.length < 1 || bridge.tools.length > 64
    || bridge.tools.some(t => !BRIDGE_TOOL.test(t)) || new Set(bridge.tools).size !== bridge.tools.length || Object.entries(bridge.env ?? {}).some(([k, v]) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) || typeof v !== "string")) throw new Error("Invalid bridge");
}
/** What Claude Code reads from the file of the bridge: this server and no other. */
export const bridgeConfig = (bridge: Bridge) => ({ mcpServers: { [bridge.name]: { type: "stdio", command: bridge.command, args: [...bridge.args], env: { ...bridge.env } } } });
/** With `--permission-mode dontAsk` and `--permission-prompts none`, what is not in this list is denied. */
function bridgeArguments(bridge: Bridge, file: string): string[] {
  if (!path.isAbsolute(file)) throw new Error("Invalid bridge");
  return ["--mcp-config", file, "--allowedTools", ...bridge.tools.map(t => `mcp__${bridge.name}__${t}`)];
}

export function interpretReply(result: SupervisedResult): ClaudeReply {
  const base = { process: result, answer: null, model: null, tokens: null, costUsd: null, denials: 0 };
  if (result.status !== "exited") {
    return { ...base, outcome: "stopped", detail: { timeout: "Tempo esgotado.", cancelled: "Interrompido por você.", error: "O Claude Code não pôde ser iniciado com segurança." }[result.status] };
  }
  let raw: Record<string, any> | null = null;
  for (const line of result.stdout.trim().split("\n").reverse()) {
    try { const value = JSON.parse(line); if (value?.type === "result") { raw = value; break; } } catch { /* not the result line */ }
  }
  if (!raw) return { ...base, outcome: "invalid", detail: `O Claude Code saiu com código ${result.exitCode} sem um resultado legível.` };
  const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
  const usage = raw.usage ?? {};
  const known = {
    process: result, answer: null, model: Object.keys(raw.modelUsage ?? {})[0] ?? null,
    tokens: count(usage.input_tokens) + count(usage.output_tokens) + count(usage.cache_creation_input_tokens) + count(usage.cache_read_input_tokens),
    costUsd: Number.isFinite(raw.total_cost_usd) && raw.total_cost_usd >= 0 ? raw.total_cost_usd as number : null,
    denials: Array.isArray(raw.permission_denials) ? raw.permission_denials.length : 0,
  };
  if (raw.is_error || result.exitCode !== 0 || raw.subtype !== "success") {
    const message = `${raw.subtype ?? ""} ${raw.api_error_status ?? ""} ${typeof raw.result === "string" ? raw.result : ""}`;
    if (/budget/i.test(message)) return { ...known, outcome: "budget", detail: "O limite de gasto da etapa foi atingido." };
    if (/usage limit|session limit|weekly limit|rate.?limit|hit your .*limit|\b429\b/i.test(message)) return { ...known, outcome: "limit", detail: "O limite de uso da sua conta foi atingido." };
    // They speak of the sign-in, and signing in again does not solve them: another Claude Code open, the network, a proxy.
    if (/another Claude Code process|temporary network issue|blocked before it reached|load your organization/i.test(message)) return { ...known, outcome: "transient", detail: "O serviço do Claude não respondeu." };
    // Whole words only: “author”, “logging” and “assigning” are not the account. A 403 alone is not either.
    if (/\bnot (logged|signed) in\b|\b(log|sign)[ -]?in\b|\boauth\b|\bauthenticat(e|ed|ion)\b|\bunauthori[sz]ed\b|\bcredentials?\b|\bapi[ _-]?key\b|\bauth token\b|\b401\b/i.test(message)) return { ...known, outcome: "credential", detail: "Falta entrar na conta do Claude Code. Em Configurações, IAs, clique em “Entrar na conta”." };
    if (/overloaded|timeout|network|connection|\b5\d\d\b/i.test(message)) return { ...known, outcome: "transient", detail: "O serviço do Claude não respondeu." };
    return { ...known, outcome: "invalid", detail: "O Claude Code terminou com erro." };
  }
  const answer = raw.structured_output;
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return { ...known, outcome: "invalid", detail: "A resposta veio sem o formato pedido." };
  return { ...known, outcome: "answered", answer, detail: "" };
}

export async function askClaude(request: ClaudeRequest): Promise<ClaudeReply> {
  const run = (bridgeFile?: string) => supervise({
    file: request.executable, args: claudeArguments(request, bridgeFile), cwd: request.cwd, env: claudeEnvironment(), input: request.prompt,
    timeoutMs: request.timeoutMs, ...(request.signal ? { signal: request.signal } : {}), maxBytes: 64 * 1024 * 1024,
  });
  if (!request.bridge) return interpretReply(await run());
  checkBridge(request.bridge, request.writes);
  // The file may hold what the bridge needs to speak to the Primorion: only this user reads it, and it leaves at the end.
  const folder = mkdtempSync(path.join(tmpdir(), "harness-ponte-"));
  try {
    const file = path.join(folder, "ponte.json");
    writeFileSync(file, JSON.stringify(bridgeConfig(request.bridge)), { mode: 0o600 });
    return interpretReply(await run(file));
  } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
