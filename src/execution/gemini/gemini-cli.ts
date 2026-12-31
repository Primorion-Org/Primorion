/**
 * Gemini as a confined, non-interactive program, through Google's Antigravity CLI (AH-333).
 *
 * The terms allow the unmodified `agy` to be called by another program in headless
 * mode, and forbid using its sign-in anywhere else. So the Harness starts the
 * official program as it is, and never reads its account.
 *
 * Its own modes may read outside the working folder, and an action it refuses is
 * not an error. The limits therefore come from outside: `agy` runs in a view of
 * the disk (bubblewrap) that holds the system programs, read-only, the working
 * folder and its own sign-in. Commands, sites, MCP servers and hooks are kept out, because
 * the sign-in is in that view and the network has to stay open for Google.
 * The operator's own settings and other conversations do not go in.
 *
 * It exists only for Linux: on Windows it runs in the one of WSL, like Codex.
 */
import { tmpdir } from "node:os";
import type { ClaudeReply } from "../claude-code/claude-cli.ts";
import { superviseCodex as superviseLinux } from "../codex/codex-cli.ts";
import { hideSecrets } from "../../telemetry/secrets.ts";
import { linuxPlaces, wslName, wslProgram, wslTarget, type LinuxCommand } from "../codex/wsl.ts";
import { reducedEnvironment, supervise, type SupervisedResult } from "../supervisor/supervisor.ts";

export const REQUIRED_FLAGS = ["--input-format", "--output-format", "--json-schema", "--settings", "--mode", "--no-server"] as const;

/** Says where it is (the name that updates keep). Whether the account works is only known by asking the program: see account.ts. */
export const geminiProbe = (windows?: string) => `${linuxPlaces(windows)}f=$(command -v agy 2>/dev/null)
echo "@gemini|$WSL_DISTRO_NAME|$f"
command -v bwrap >/dev/null && echo "@isolamento|sim"
exit 0
`;
export type GeminiProbe = Readonly<{ distro: string; program: string | null; bubblewrap: boolean }>;
/** Null when no Linux answered. */
export function readGeminiProbe(text: string): GeminiProbe | null {
  const line = /^@gemini\|([^|\r\n]*)\|([^\r\n]*)$/m.exec(text);
  if (!line) return null;
  const file = line[2]!, name = line[1] ? wslName({ distro: line[1], file }) : file;
  return { distro: line[1]!, program: file.startsWith("/") && (!line[1] || wslTarget(name)) ? name : null, bubblewrap: /^@isolamento\|sim\r?$/m.test(text) };
}
export async function findGemini(): Promise<GeminiProbe | null> {
  const windows = process.platform === "win32";
  return readGeminiProbe((await supervise({
    file: windows ? wslProgram.file : "/bin/sh", args: windows ? ["--exec", "/bin/sh", "-s"] : ["-s"], cwd: tmpdir(), env: { ...reducedEnvironment(), WSL_UTF8: "1" }, input: `\n${geminiProbe()}`, timeoutMs: 90_000,
  })).stdout);
}

/** The home folder inside the view. It has another name, so the rules below can be written before knowing whose computer it is. */
const HOME = "/home/harness";
/**
 * The view of the disk. `$1` is the mode, `$2` is agy, and the rest is what runs inside. The working folder is where it starts.
 * A project can carry hooks and MCP servers for `agy` in `.agents`: they are commands, started beside the sign-in, so an
 * empty folder covers them, also when there is none yet.
 * Since 1.6 the account is in "-unified", read only when the file storage is asked for by its variable; the other name is of
 * before. Beside "-unified" there is an empty mark, "-session", and without it the account is not taken as one: it goes in
 * empty as it is, and one is made when it is missing. They enter as copies: `agy` renews them by putting a new file in place, and the ones of the person never change.
 */
export const SANDBOX = `mode=$1; agy=$2; shift 2
command -v bwrap >/dev/null || { echo "bwrap not found" >&2; exit 96; }
work=$(pwd -P); own="$HOME/.gemini/antigravity-cli"; at=${HOME}/.gemini/antigravity-cli; bind=--ro-bind
[ "$mode" = write ] && bind=--bind
case "$own/" in "$work"/*) echo "work folder holds the account" >&2; exit 96;; esac
[ "$HARNESS_PROOF" = 1 ] || set -- /opt/harness/agy "$@"
set -- --setenv HOME ${HOME} --setenv PATH /usr/bin:/bin --setenv LANG C.UTF-8 --setenv TERM dumb --setenv AGY_CLI_FORCE_FILE_TOKEN_STORAGE true --setenv WSL_DISTRO_NAME "$WSL_DISTRO_NAME" -- "$@"
new=
for d in .agents .gemini .antigravity; do
  if [ -L "$work/$d" ]; then echo "work folder has a link in place of $d" >&2; exit 96; fi
  [ -d "$work/$d" ] || [ -e "$work/$d" ] || { mkdir "$work/$d" && new="$new $d"; }
  [ -d "$work/$d" ] && set -- --tmpfs "$work/$d" "$@"
done
nested=$(mktemp) || exit 96
find "$work" -mindepth 2 -maxdepth 5 -type d \\( -name .git -o -name node_modules \\) -prune -o -type d \\( -name .agents -o -name .gemini -o -name .antigravity \\) -print > "$nested" 2>/dev/null
while IFS= read -r d; do set -- --tmpfs "$d" "$@"; done < "$nested"
rm -f "$nested"
fd=7
for f in antigravity-oauth-token antigravity-oauth-token-unified antigravity-oauth-token-unified-session; do
  from="$own/$f"
  case $f in *-session) if [ -s "$own/antigravity-oauth-token-unified" ]; then [ -f "$from" ] || from=/dev/null; else from=; fi;; *) [ -s "$from" ] || from=;; esac
  if [ -n "$from" ]; then
    case $fd in 7) exec 7<"$from";; 8) exec 8<"$from";; 9) exec 9<"$from";; esac
    set -- --perms 600 --file $fd "$at/$f" "$@"
  fi
  fd=$((fd + 1))
done
bwrap --die-with-parent --new-session --unshare-ipc --unshare-uts --unshare-pid --clearenv \\
  --ro-bind /usr /usr --ro-bind-try /bin /bin --ro-bind-try /sbin /sbin --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 \\
  --dir /etc --ro-bind-try /etc/resolv.conf /etc/resolv.conf --ro-bind-try /etc/hosts /etc/hosts --ro-bind-try /etc/nsswitch.conf /etc/nsswitch.conf \\
  --ro-bind-try /etc/ssl /etc/ssl --ro-bind-try /etc/ca-certificates /etc/ca-certificates --ro-bind-try /etc/passwd /etc/passwd --ro-bind-try /etc/group /etc/group \\
  --proc /proc --dev /dev --tmpfs /tmp --tmpfs /run --dir "$at" \\
  --ro-bind-try "$own/installation_id" "$at/installation_id" \\
  --ro-bind-try "$HOME/.config/antigravity/credential-user-scope" ${HOME}/.config/antigravity/credential-user-scope \\
  --ro-bind "$agy" /opt/harness/agy $bind "$work" "$work" --chdir "$work" "$@"
code=$?
for d in $new; do rmdir "$work/$d" 2>/dev/null; done
exit $code
`;
type Boxed = Readonly<{ executable: string; cwd: string; writes: boolean; args: readonly string[]; timeoutMs: number; input?: string; signal?: AbortSignal; maxBytes?: number }>;
/** `proof`: the arguments are a plain command, to test the limits without asking a model that could politely refuse. */
export function sandboxed({ executable, cwd, writes, args, ...more }: Boxed, proof = false): LinuxCommand {
  const target = wslTarget(executable);
  return {
    ...more, cwd, env: reducedEnvironment(), file: target ? wslName({ ...target, file: "/bin/sh" }) : "/bin/sh",
    args: ["-c", `HARNESS_PROOF=${proof ? 1 : 0}\n${SANDBOX}`, "sh", writes ? "write" : "read", target?.file ?? executable, ...args],
  };
}
export const superviseGemini = (command: LinuxCommand): Promise<SupervisedResult> => superviseLinux(command);

/** Deny wins over everything else it knows. The disk already refuses most of this; here it is refused twice. */
export function geminiSettings(writes: boolean) {
  return {
    // The default mode is written as nothing: "default" is refused (antigravity.google/schemas/v1/settings.json, 27/12/2026).
    agentMode: writes ? "accept-edits" : "", allowNonWorkspaceAccess: false, sharedServer: "off", showFeedbackSurvey: false, showTips: false,
    // Extra credits are money: the plan is what may be used.
    useG1Credits: false,
    permissions: { allow: [], ask: [], deny: ["command(*)", "unsandboxed(*)", "read_url(*)", "execute_url(*)", "download_url(*)", "mcp(*)", `read_file(${HOME})`, "read_file(/proc)", ...(writes ? [] : ["write_file(*)"])] },
  };
}
export type GeminiRequest = Readonly<{
  executable: string; cwd: string; prompt: string; schema: Readonly<Record<string, unknown>>; writes: boolean;
  model: string | null; timeoutMs: number; signal?: AbortSignal;
  /** How much it thinks before answering (`--effort`). Without it, what the program decides. */
  effort?: "low";
}>;
export function geminiArguments(request: Pick<GeminiRequest, "schema" | "writes" | "model" | "effort">): string[] {
  return [
    "--input-format", "stream-json", "--output-format", "stream-json", "--no-server", "--disable-slash-commands", ...(request.writes ? ["--mode", "accept-edits"] : []),
    "--settings", JSON.stringify(geminiSettings(request.writes)), "--json-schema", JSON.stringify(request.schema), ...(request.model ? ["--model", request.model] : []), ...(request.effort ? ["--effort", request.effort] : []),
  ];
}

/** What the program said of its own failure, for who helps: short, and without accounts, keys or the folder of the person. */
const words = (text: string) => {
  const said = hideSecrets(text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(e-mail)").replace(/(\/home\/|\/mnt\/[a-z]\/Users\/)[^/\s"':]+/gi, "$1(você)").replace(/https?:\/\/\S+/g, u => u.split(/[?#]/)[0]!).replace(/\s+/g, " ").trim();
  return said ? `O programa do Google disse: ${said.length > 500 ? `${said.slice(0, 250)} … ${said.slice(-240)}` : said}` : "O programa do Google não disse o motivo.";
};

/** Same shape as the other providers, so the stages do not depend on who answered. */
export function interpretGemini(result: SupervisedResult, model: string | null): ClaudeReply {
  const base = { process: result, answer: null, model, tokens: null as number | null, costUsd: null, denials: 0 };
  if (result.status !== "exited") {
    return { ...base, outcome: "stopped", detail: { timeout: "Tempo esgotado.", cancelled: "Interrompido por você.", error: "O Gemini não pôde ser iniciado com segurança." }[result.status] };
  }
  let last: any = null;
  for (const line of result.stdout.split("\n")) {
    let event: any;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.event === "init" && typeof event.init?.model === "string") base.model ??= event.init.model;
    if (event?.event === "step_update" && event.step_update?.state === "DONE" && /permission|denied/i.test(`${event.step_update.tool_info?.error?.type ?? ""} ${event.step_update.tool_info?.error?.message ?? ""}`)) base.denials += 1;
    if (event?.event === "result") last = event.result;
  }
  const total = last?.usage?.total_tokens;
  if (Number.isSafeInteger(total) && total >= 0) base.tokens = total;
  if (last?.status !== "SUCCESS" || result.exitCode !== 0) {
    const message = `${typeof last?.error === "string" ? last.error : ""} ${result.stderr.slice(-4000)}`;
    if (/bwrap|work folder holds/i.test(message) && !last) return { ...base, outcome: "invalid", detail: "O isolamento do Gemini não iniciou. Libere o Gemini de novo no Diagnóstico." };
    if (/not eligible|eligibility check|VALIDATION_REQUIRED|verify your account/i.test(message)) return { ...base, outcome: "credential", detail: "O Google não liberou esta conta para o Antigravity. Abra antigravity.google no navegador, com a mesma conta, e veja o que ele pede." };
    if (/suspended|terms of service|disabled.{0,40}account|account.{0,40}disabled/i.test(message)) return { ...base, outcome: "credential", detail: "O Google bloqueou o acesso desta conta ao Antigravity. Abra o agy no Ubuntu para ver o motivo e recorrer." };
    if (/quota|usage limit|weekly limit|rate.?limit|resource.?exhausted|\b429\b/i.test(message)) return { ...base, outcome: "limit", detail: "O limite de uso da sua conta do Gemini foi atingido." };
    if (/\b(sign|log)[ -]?in\b|\bnot (logged|signed) in\b|\bauthenticat(e|ed|ion)\b|unauthori[sz]ed|\b401\b|\b403\b/i.test(message)) return { ...base, outcome: "credential", detail: "O Gemini não está conectado. No Diagnóstico, clique em “Entrar na conta”." };
    if (/timed? ?out|network|connection|unavailable|overloaded|no such host|\b5\d\d\b/i.test(message)) return { ...base, outcome: "transient", detail: "O serviço do Gemini não respondeu." };
    return { ...base, outcome: "invalid", detail: `O Gemini saiu com código ${result.exitCode} sem terminar a tarefa${last ? ` (situação ${String(last.status).slice(0, 30)})` : ", e sem dizer como ela ficou"}. ${words(message)}`.trim() };
  }
  const answer = last.structured_output;
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return { ...base, outcome: "invalid", detail: "A resposta veio sem o formato pedido." };
  return { ...base, outcome: "answered", answer, detail: "" };
}

export async function askGemini(request: GeminiRequest): Promise<ClaudeReply> {
  return interpretGemini(await superviseGemini(sandboxed({
    executable: request.executable, cwd: request.cwd, writes: request.writes, args: geminiArguments(request), timeoutMs: request.timeoutMs,
    input: `${JSON.stringify({ event: "user", message: { content: request.prompt } })}\n`, ...(request.signal ? { signal: request.signal } : {}), maxBytes: 32 * 1024 * 1024,
  })), request.model);
}
