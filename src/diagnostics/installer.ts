/**
 * Installs one tool, or signs in to its account. The commands are the fixed ones of `environment.ts`: neither an AI nor the
 * page chooses what runs. It happens without a window, and in one that the person can see if they ask, or if a step has
 * questions. The sign-in is done in the browser of the person; its words never come to the Primorion.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { reducedEnvironment } from "../execution/supervisor/supervisor.ts";

/** `root`: the administrator of the Linux of WSL does this step, so that no password is asked. Only for the fixed steps that install packages. */
export type Step = Readonly<{ where: string; command: string; note?: string; root?: true; /** It asks for a name or a password: only in a window that is seen. */ asks?: true }>;
export const POWERSHELL = "PowerShell", ADMIN = "PowerShell como administrador", TERMINAL = "Terminal", UBUNTU = "Terminal do Ubuntu";
/** Runs this script and answers when it ended, or when its window was closed. `signal` ends it before. */
export type Terminal = (script: string, how?: Readonly<{ shown: boolean; signal: AbortSignal }>) => Promise<void>;

/** PowerShell also takes the curly ones as quotes. */
const quoted = (text: string) => `'${text.replace(/['‘’‚‛]/g, "$&$&")}'`;
const encoded = (script: string) => Buffer.from(script, "utf16le").toString("base64");
const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

const SIGN_IN = /^(agy|codex) login$/;
/**
 * A sign-in made by a program of the Linux. It has no browser there: the address that the program writes is opened by
 * Windows, once, so the programs that open pages do nothing here. `script` gives it the terminal that it expects, and
 * keeps what it writes in a folder that is erased at the end, where the address and a request for a code are looked for.
 * `agy` would keep the account in the keyring of the session, that the closed folder in which it works cannot reach:
 * without the keyring it uses its own file, that is the one placed there. In a Linux without a screen it asks for a code
 * to be pasted instead of waiting for the browser, so it is told that there is one.
 */
const signIn = (command: string, shown: boolean) => `exec 2>&1
paginas=$(mktemp -d); trap 'kill $olha 2>/dev/null; rm -rf "$paginas"' EXIT; saida="$paginas/saida"; : > "$saida"
for p in xdg-open wslview sensible-browser www-browser x-www-browser; do printf '#!/bin/sh\nexit 0\n' > "$paginas/$p"; chmod +x "$paginas/$p"; done
export PATH="$paginas:$PATH" BROWSER="$paginas/xdg-open"${command.startsWith("agy") ? ` DBUS_SESSION_BUS_ADDRESS=unix:path=/dev/null AGY_CLI_FORCE_FILE_TOKEN_STORAGE=true DISPLAY="\${DISPLAY:-:0}"; unset SSH_CLIENT SSH_CONNECTION SSH_TTY` : ""}
abre=$(command -v rundll32.exe || echo /mnt/c/Windows/System32/rundll32.exe)
( aberto=${shown ? "" : 1}; pediu=${shown ? 1 : ""}
  while [ -z "$aberto" ] || [ -z "$pediu" ]; do
    sleep 0.3; [ -d "$paginas" ] || exit 0
    [ -n "$aberto" ] || { u=$(grep -aoE 'https://(accounts\\.google\\.com|auth\\.openai\\.com)/[^[:space:][:cntrl:]]+' "$saida" | head -n 1); [ -n "$u" ] && { aberto=1; "$abre" url.dll,FileProtocolHandler "$u" >/dev/null 2>&1 </dev/null; }; }
    [ -n "$pediu" ] || { sed 's/\\x1b\\[[0-9;?]*[a-zA-Z]//g' "$saida" | grep -aqiE '(paste|enter|type|cole|digite)[^.]{0,50}(code|c.{1,2}digo)' && { pediu=1; printf '\\n@codigo\\n'; }; }
  done ) & olha=$!
if command -v script >/dev/null; then script -qefc '${command}' "$saida"; else ${command} | tee "$saida"; fi`;
/** One command in the Linux of WSL. It travels in base64, so no quote of it touches Windows. Without a window nobody can answer, so a question of the command finds no terminal. `mark` is how what it started is found again, to be ended. */
const linux = (command: string, distro: string, root = false, shown = true, mark = "") => {
  const file = `/tmp/primorion-${randomBytes(6).toString("hex")}.sh`, login = SIGN_IN.test(command);
  // Already the administrator: `sudo` would only take the mark away.
  const body = `rm -f "$0"\nset -o pipefail\nexport PATH="$HOME/.local/bin:$HOME/.opencode/bin:$PATH"${mark ? ` PRIMORION_RUN=${mark}` : ""}\n${root ? 'sudo() { "$@"; }\n' : ""}${login ? signIn(command, shown) : command}\n`;
  // In a window that is seen, a sign-in talks to the person directly: a question without the end of its line would not pass by the filter.
  return `wsl.exe ${/^[\w.-]+$/.test(distro) ? `-d ${distro} ` : ""}${root ? "-u root " : ""}-e bash -c ${quoted(`echo ${base64(body)}|base64 -d>${file}; ${shown || login ? "" : "setsid -w "}bash ${file}${shown || login ? "" : " </dev/null"}`)}${login && !shown ? " | Abrir" : ""}`;
};
/** Ends, in the Linux, what a step that was given up left there: ending `wsl.exe` does not. First it asks, and only then it forces. Run by the administrator. */
export const clearing = (mark: string) => `for how in TERM TERM TERM KILL KILL; do
  found=
  for p in /proc/[0-9]*; do n=\${p#/proc/}; [ "$n" = $$ ] && continue; tr '\\0' '\\n' <"$p/environ" 2>/dev/null | grep -qx "PRIMORION_RUN=${mark}" && { kill -$how "$n" 2>/dev/null; found=1; }; done 2>/dev/null
  [ -z "$found" ] && { echo "@limpo"; exit 0; }
  sleep 1.5
done
exit 1
`;
/** Windows asks for the permission itself, and only for this command. */
const admin = (command: string, shown: boolean) => {
  const inner = `$ErrorActionPreference='Stop'; $codigo=0; try { & { ${command} }; if ($LASTEXITCODE) { $codigo=$LASTEXITCODE } } catch { Write-Host $_ -ForegroundColor Red; $codigo=1 }; ${shown ? "Read-Host 'Pressione Enter para fechar esta janela'; " : ""}exit $codigo`;
  return `$janela = Start-Process powershell.exe -Verb RunAs${shown ? "" : " -WindowStyle Hidden"} -Wait -PassThru -ArgumentList '-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded(inner)}'; $global:LASTEXITCODE = $janela.ExitCode`;
};

/** The whole window. After each step it writes in `status` where it is, and at the end `fim 1` or `fim 0`. */
export function windowScript(title: string, steps: readonly Step[], distro: string, status: string, shown = true, mark = ""): string {
  const parts = steps.map((s, i) => {
    const run = s.where === UBUNTU ? linux(s.command, distro, s.root, shown, mark) : s.where === ADMIN ? admin(s.command, shown) : !shown && /^winget install /.test(s.command) ? `${s.command} --accept-source-agreements --accept-package-agreements --disable-interactivity` : s.command;
    return `Passo ${i + 1} ${quoted(s.command)} ${quoted(s.note ?? "")}
$certo = $false
try { Caminho; $global:LASTEXITCODE = 0; & { $ErrorActionPreference = 'Stop'; ${run} }; $certo = ($LASTEXITCODE -eq 0) } catch { Write-Host $_ -ForegroundColor Red }
if (-not $certo) { Parou ${i + 1} }`;
  });
  return `$situacao = ${quoted(status)}
try { $Host.UI.RawUI.WindowTitle = ${quoted(title)} } catch { }
function Escrever($texto) { [IO.File]::WriteAllText($situacao, $texto) }
function Caminho { $env:Path = (@([Environment]::GetEnvironmentVariable('Path','Machine'), [Environment]::GetEnvironmentVariable('Path','User'), (Join-Path $HOME '.local\\bin'), $env:Path) | Where-Object { $_ }) -join ';' }
function Passo($n, $comando, $nota) {
  $script:passo = $n
  Escrever "$n"
  Write-Host ''
  Write-Host "Passo $n de ${steps.length}" -ForegroundColor Cyan
  if ($nota) { Write-Host $nota }
  Write-Host $comando -ForegroundColor DarkGray
  Write-Host ''
}
# The address of a sign-in opens in the browser of the person as soon as it is written.
$aberto = $false
function Abrir { process { if ("$_".Trim() -eq '@codigo') { Escrever "$script:passo codigo"; return }; Write-Host $_; if (-not $script:aberto -and "$_" -match 'https://(?:accounts\\.google\\.com|auth\\.openai\\.com)/[^\\s\\x07\\x1b]+') { $script:aberto = $true; Start-Process $Matches[0] } } }
function Parou($n) {
  Escrever 'fim 0'
  Write-Host ''
  Write-Host "O passo $n não terminou. Leia a mensagem acima, volte ao Primorion e tente de novo." -ForegroundColor Yellow
${shown ? "  Read-Host 'Pressione Enter para fechar esta janela' | Out-Null\n" : ""}  exit 1
}
Write-Host ${quoted(title)} -ForegroundColor Blue
Write-Host 'Se aparecer uma pergunta ou pedido de senha, responda aqui. O Primorion não vê o que você digita.'
${parts.join("\n")}
Escrever 'fim 1'
Write-Host ''
Write-Host 'Pronto. Esta janela fecha sozinha.' -ForegroundColor Green
${shown ? "Start-Sleep -Seconds 4\n" : ""}exit 0
`;
}

/** `start` gives the window its own keyboard and screen, and `/wait` tells when it was closed. The one that is not seen is a window too, hidden: some programs only work in one. */
export const windowsTerminal: Terminal = (script, how) => new Promise((done, refuse) => {
  const folder = mkdtempSync(path.join(tmpdir(), "primorion-janela-")), file = path.join(folder, "passos.ps1");
  // With the mark, the PowerShell of Windows reads the accents right.
  writeFileSync(file, `\ufeff${script}`);
  const system = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32"), powershell = path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe");
  const child = how && !how.shown ? spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded(`Start-Process -FilePath ${quoted(powershell)} -WindowStyle Hidden -Wait -ArgumentList '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "${file.replaceAll("'", "''")}"'`)], { env: reducedEnvironment(), windowsHide: true, stdio: "ignore" })
    : spawn(path.join(system, "cmd.exe"), ["/d", "/s", "/c", `"start "Primorion" /wait "${powershell}" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "${file}""`], { env: reducedEnvironment(), windowsHide: true, windowsVerbatimArguments: true, stdio: "ignore" });
  const stop = () => { if (child.pid) spawn(path.join(system, "taskkill.exe"), ["/PID", String(child.pid), "/T", "/F"], { env: reducedEnvironment(), windowsHide: true, stdio: "ignore" }).once("error", () => {}); };
  how?.signal.addEventListener("abort", stop, { once: true });
  const clean = () => { how?.signal.removeEventListener("abort", stop); try { rmSync(folder, { recursive: true, force: true }); } catch { /* Windows still holds it: it is a temporary folder */ } };
  child.once("error", error => { clean(); refuse(error); });
  child.once("close", () => { clean(); done(); });
});

/** Runs the steps and tells each change of step. Answers whether the last one ended well; false also when the window was closed before. `onCode`: the program asked for a code, and without a window there is nowhere to paste it. */
export async function runSteps(terminal: Terminal, title: string, steps: readonly Step[], distro: string, onStep: (step: number) => void, how: Readonly<{ shown: boolean; signal: AbortSignal; mark?: string; onCode?: () => void }> = { shown: true, signal: new AbortController().signal }): Promise<boolean> {
  const folder = mkdtempSync(path.join(tmpdir(), "primorion-situacao-")), status = path.join(folder, "situacao.txt");
  const read = () => { try { return readFileSync(status, "utf8").trim(); } catch { return ""; } };
  let timer: NodeJS.Timeout | undefined;
  try {
    // A window that failed waits for Enter: the answer comes from the file, without waiting for it to be closed.
    const ended = new Promise<boolean>(done => { timer = setInterval(() => { const now = read(), end = /^fim ([01])$/.exec(now); if (end) done(end[1] === "1"); else if (/^\d+( codigo)?$/.test(now)) { onStep(Number.parseInt(now, 10)); if (now.endsWith("codigo")) how.onCode?.(); } }, 400); });
    const stopped = new Promise<boolean>(done => how.signal.addEventListener("abort", () => done(false), { once: true }));
    return await Promise.race([ended, stopped, terminal(windowScript(title, steps, distro, status, how.shown, how.mark), how).then(() => read() === "fim 1")]);
  } finally { clearInterval(timer); setTimeout(() => rmSync(folder, { recursive: true, force: true }), 500).unref(); }
}
