import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { anonymous, Environment } from "./environment.ts";
import { ADMIN, clearing, POWERSHELL, runSteps, UBUNTU, windowScript, type Terminal } from "./installer.ts";

const statusOf = (script: string) => /\$situacao = '([^']+)'/.exec(script)![1]!;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (ready: () => boolean) => { for (let i = 0; i < 300 && !ready(); i++) await wait(25); assert.ok(ready()); };

test("the window: quotes of a text never become code, Linux commands travel in base64, and only the admin step asks Windows for it", () => {
  const script = windowScript("Instalar d'água ’;Remove-Item x;’", [{ where: UBUNTU, command: `echo "a 'b' $HOME"` }, { where: ADMIN, command: "wsl --install" }, { where: POWERSHELL, command: "winget install X", note: "não 'é' nada" }], "Ubuntu-24.04; rm", "/tmp/s.txt");
  assert.match(script, /'Instalar d''água ’’;Remove-Item x;’’'/);
  assert.doesNotMatch(script, /-d Ubuntu/, "a name that is not a plain name is left out");
  const sent = /echo ([\w+/=]+)\|base64 -d/.exec(script)![1]!;
  assert.match(Buffer.from(sent, "base64").toString(), /set -o pipefail\n.*\necho "a 'b' \$HOME"\n$/);
  assert.equal(script.match(/-Verb RunAs/g)!.length, 1);
});

test("the steps are followed by the file, and a window closed in the middle is not a success", async () => {
  const seen: number[] = [], steps = [1, 2].map(n => ({ where: POWERSHELL, command: `passo ${n}` }));
  const good: Terminal = async s => { writeFileSync(statusOf(s), "1"); await wait(500); writeFileSync(statusOf(s), "2"); await wait(500); writeFileSync(statusOf(s), "fim 1"); };
  assert.equal(await runSteps(good, "t", steps, "", n => { if (!seen.includes(n)) seen.push(n); }), true);
  assert.deepEqual(seen, [1, 2]);
  assert.equal(await runSteps(async s => writeFileSync(statusOf(s), "1"), "t", steps, "", () => {}), false);
  // A failed window stays open waiting for Enter, and the answer does not wait with it.
  assert.equal(await runSteps(s => { writeFileSync(statusOf(s), "fim 0"); return new Promise(() => {}); }, "t", steps, "", () => {}), false);
});

test("installing: finding the program decides, one at a time, nothing while everything is stopped, and only known tools", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "instalar-")), before = process.env.PATH;
  let paused = false, finish = () => {}, creates = true, opened = 0;
  const terminal: Terminal = async s => { opened++; await new Promise<void>(done => { finish = done; }); if (creates) { const file = path.join(dir, "pnpm"); writeFileSync(file, "#!/bin/sh\necho 9.1.0\n"); chmodSync(file, 0o755); } writeFileSync(statusOf(s), "fim 1"); };
  process.env.PATH = dir;
  const environment = new Environment({ clock: () => 5, platform: "linux", programs: () => ({ claude: null, codex: null, gemini: null, opencode: null }), paused: () => paused, terminal });
  t.after(async () => { process.env.PATH = before; await environment.close(); rmSync(dir, { recursive: true, force: true }); });
  const no = { ready: false, reason: "", checkedAt: null, claudeVersion: null }, real = { ...no, claude: no, codex: no, gemini: no, opencode: no } as never;
  const now = () => environment.report({ prepare: () => ({ get: () => ({}) }) } as never, "", real).installation!, tool = (name: string) => environment.tools(real).find(x => x.command === name)!;
  await environment.check();
  assert.deepEqual([tool("pnpm").state, tool("pnpm").can, tool("playwright").can, tool("dbflux").can], ["missing", ["install"], [], []]);
  assert.throws(() => environment.install("rm -rf", "install"), /não conhece/);
  assert.throws(() => environment.install("dbflux", "install"), /site oficial/);
  paused = true; assert.throws(() => environment.install("pnpm", "install"), /Tudo está parado/); paused = false;
  assert.equal(opened, 0);
  creates = false; environment.install("pnpm", "install");
  assert.throws(() => environment.install("claude", "login"), /Espere terminar: pnpm/, "a browser does not open by surprise later");
  finish(); await until(() => now().state === "failed");
  assert.match(now().detail, /não encontrei o pnpm/);
  creates = true; environment.install("pnpm", "install"); finish(); await until(() => now().state === "done");
  assert.equal(tool("pnpm").state, "ok");
});

test("where the window cannot open, the commands are only shown", async t => {
  const environment = new Environment({ clock: () => 5, platform: "linux", programs: () => ({ claude: null, codex: null, gemini: null, opencode: null }) });
  t.after(() => environment.close());
  assert.throws(() => environment.install("pnpm", "install"), /Copie os comandos/);
});

test("without a window: the sign-in opens the address by Windows, nothing waits for an answer, and it can be given up", async () => {
  const login = { where: UBUNTU, command: "agy login" }, hidden = windowScript("t", [login, { where: UBUNTU, command: "echo a" }, { where: ADMIN, command: "x" }, { where: POWERSHELL, command: "winget install X" }], "Ubuntu", "/tmp/s.txt", false);
  assert.doesNotMatch(hidden, /Read-Host|Start-Sleep/); assert.match(hidden, /-Verb RunAs -WindowStyle Hidden/); assert.match(hidden, /winget install X --accept-source-agreements/);
  const [first, second] = [...hidden.matchAll(/echo ([\w+/=]+)\|base64 -d/g)].map(m => Buffer.from(m[1]!, "base64").toString());
  // The keyring of the session is out of reach from the closed folder, so the account has to stay in the file.
  assert.match(first!, /DBUS_SESSION_BUS_ADDRESS=unix:path=\/dev\/null AGY_CLI_FORCE_FILE_TOKEN_STORAGE=true/); assert.doesNotMatch(second!, /DBUS/);
  assert.match(hidden, /setsid -w bash \S+ <\/dev\/null/);
  const address = new RegExp(/-match '([^']+)'/.exec(hidden)![1]!);
  assert.equal(address.exec("\x1b[1m  https://accounts.google.com/o/oauth2/auth?access_type=offline&state=8r-Q\x1b[0m")![0], "https://accounts.google.com/o/oauth2/auth?access_type=offline&state=8r-Q");
  assert.equal(address.test("https://accounts.google.com.outro.com/x"), false);
  const stop = new AbortController(); setTimeout(() => stop.abort(), 50);
  assert.equal(await runSteps(() => new Promise(() => {}), "t", [login], "", () => {}, { shown: false, signal: stop.signal }), false);
});
test("a sign-in that ended without the account being there is not a success", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "conta-")), before = process.env.PATH, account = path.join(dir, "conta"), file = path.join(dir, "claude");
  writeFileSync(file, `#!/bin/sh\n[ "$1" = auth ] && { [ -f "${account}" ] && echo '{"loggedIn": true}' || echo '{"loggedIn": false}'; exit 0; }\necho 2.2.0\n`); chmodSync(file, 0o755); process.env.PATH = `${dir}:${before}`;
  let ends = () => {}, signs = false; const shown: boolean[] = [];
  const terminal: Terminal = async (s, how) => { shown.push(how!.shown); await new Promise<void>(done => { ends = done; how!.signal.addEventListener("abort", () => done()); }); if (signs) writeFileSync(account, "x"); if (/auth logout/.test(s)) rmSync(account); writeFileSync(statusOf(s), "fim 1"); };
  const environment = new Environment({ clock: () => 5, platform: "linux", programs: () => ({ claude: file, codex: null, gemini: null, opencode: null }), terminal });
  t.after(async () => { process.env.PATH = before; ends(); await environment.close(); rmSync(dir, { recursive: true, force: true }); });
  const no = { ready: false, reason: "", checkedAt: null, claudeVersion: null }, real = { ...no, claude: no, codex: no, gemini: no, opencode: no } as never, now = () => environment.report({ prepare: () => ({ get: () => ({}) }) } as never, "", real).installation!;
  await environment.check();
  environment.install("claude", "login", false); ends(); await until(() => now().state === "failed"); assert.match(now().detail, /a conta não ficou guardada/);
  environment.install("claude", "login", false); environment.cancel(); await until(() => now().state === "failed"); assert.equal(now().detail, "Cancelado.");
  signs = true; environment.install("claude", "login", true); ends(); await until(() => now().state === "done"); assert.deepEqual(shown, [false, false, true]);
  signs = false; environment.install("claude", "logout", false); ends(); await until(() => now().state === "done" && now().kind === "logout");
});

const unix = { skip: process.platform === "win32" };
/** The script of the only Linux step, as it arrives there. */
const sent = (shown: boolean, mark = "", command = "agy login", root = false) => Buffer.from(/echo ([\w+/=]+)\|base64 -d/.exec(windowScript("t", [{ where: UBUNTU, command, ...(root ? { root: true as const } : {}) }], "Ubuntu", "/tmp/s.txt", shown, mark))![1]!, "base64").toString();
test("the sign-in of Gemini: with a browser it ends alone, and a request for a code is noticed", unix, async t => {
  const home = mkdtempSync(path.join(tmpdir(), "entrar-")), bin = path.join(home, ".local", "bin"), windows = path.join(home, "win"); mkdirSync(bin, { recursive: true }); mkdirSync(windows);
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (file: string, body: string) => { writeFileSync(file, `#!/bin/bash\n${body}\n`); chmodSync(file, 0o755); };
  const agy = (body: string) => put(path.join(bin, "agy"), body);
  const go = (shown: boolean, typed?: string) => new Promise<string>(done => { writeFileSync(path.join(home, "b.sh"), sent(shown)); let said = ""; const child = spawn("bash", [path.join(home, "b.sh")], { env: { HOME: home, PATH: `${windows}:/usr/bin:/bin` } }); child.stdout.on("data", d => { said += d; }); setTimeout(() => typed === undefined ? child.stdin.end() : child.stdin.write(`${typed}\n`), 1500); child.once("close", () => done(said)); });
  put(path.join(windows, "rundll32.exe"), `echo "$@" >> "${home}/aberto"`);
  agy('echo "tela $DISPLAY ssh $SSH_TTY"; echo "Open https://accounts.google.com/o/oauth2/auth?a=1&code_challenge=2"; sleep 1; echo entrou');
  const easy = await go(false); assert.match(easy, /tela :0 ssh \r?\n/); assert.match(easy, /entrou/); assert.doesNotMatch(easy, /@codigo/); assert.equal(existsSync(path.join(home, "aberto")), false, "without a window, Windows opens it by the line");
  agy('echo "https://accounts.google.com/o/x"; printf "\\033[1mPaste the authorization\\033[0m code here: "; read c; echo "recebi $c"');
  assert.match(await go(false), /^@codigo\r?$/m);
  const seen = await go(true, "4/abc"); assert.match(seen, /recebi 4\/abc/); assert.doesNotMatch(seen, /@codigo/);
  assert.equal(readFileSync(path.join(home, "aberto"), "utf8"), "url.dll,FileProtocolHandler https://accounts.google.com/o/x\n", "once, and by Windows");
});
test("what a cancelled step left in the Linux is ended, and nothing else", unix, async () => {
  const start = (mark: string) => spawn("sh", ["-c", "trap '' HUP; sleep 60 & wait"], { env: { PATH: process.env.PATH, PRIMORION_RUN: mark }, stdio: "ignore" });
  const mine = start("aaa111"), other = start("bbb222"); await wait(200);
  const cleaner = spawn("sh", ["-s"], { stdio: ["pipe", "pipe", "ignore"] }); let said = ""; cleaner.stdout.on("data", d => { said += d; }); cleaner.stdin.end(clearing("aaa111"));
  await new Promise(done => cleaner.once("close", done));
  assert.match(said, /@limpo/); await until(() => mine.signalCode !== null || mine.exitCode !== null); assert.equal(other.exitCode ?? other.signalCode, null);
  const tail = spawn("sh", ["-s"], { stdio: ["pipe", "ignore", "ignore"] }); tail.stdin.end(clearing("bbb222")); await new Promise(done => tail.once("close", done));
  const script = sent(false, "aaa111", "sudo apt update", true); assert.match(script, /export PATH=.* PRIMORION_RUN=aaa111\n/); assert.match(script, /^sudo\(\) \{ "\$@"; \}$/m);
});
test("the code asked for is told by the status of the window", async () => {
  let code = 0; const steps: number[] = [];
  await runSteps(async s => { writeFileSync(statusOf(s), "1 codigo"); await wait(600); writeFileSync(statusOf(s), "fim 1"); }, "t", [{ where: UBUNTU, command: "agy login" }], "", n => steps.push(n), { shown: false, signal: new AbortController().signal, onCode: () => { code++; } });
  assert.ok(code > 0); assert.equal(steps[0], 1);
});
/** A Windows with these programs, whose window does what the test says. */
function computer(t: test.TestContext, wsl: string, kept: { text: string } = { text: "[]" }) {
  const dir = mkdtempSync(path.join(tmpdir(), "fila-")), before = process.env.PATH, ran: string[] = [];
  const put = (name: string, body: string) => { writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`); chmodSync(path.join(dir, name), 0o755); };
  put("wsl", wsl); process.env.PATH = `${dir}:/usr/bin:/bin`;
  let ends: (ok: boolean) => void = () => {};
  const terminal: Terminal = async (s, how) => { ran.push(/WindowTitle = '([^']+) \|/.exec(s)![1]!); writeFileSync(statusOf(s), "1"); const ok = await new Promise<boolean>(done => { ends = done; how!.signal.addEventListener("abort", () => done(false)); }); if (!how!.signal.aborted) writeFileSync(statusOf(s), `fim ${ok ? 1 : 0}`); };
  let now = 5; const environment = new Environment({ clock: () => now++, platform: "win32", programs: () => ({ claude: null, codex: null, gemini: null, opencode: null }), terminal, pending: { load: () => kept.text, save: text => { kept.text = text; } } });
  t.after(async () => { process.env.PATH = before; ends(false); await environment.close(); rmSync(dir, { recursive: true, force: true }); });
  return { environment, put, ran, kept, end: (ok = true) => ends(ok) };
}
test("one installation at a time and the others in line, told to every screen, and kept when the computer restarts", unix, async t => {
  // Only wsl.exe is there, as in every Windows.
  const pc = computer(t, "exit 1"), { environment } = pc; await environment.check();
  assert.equal(environment.installing(), null);
  assert.throws(() => environment.install("codex", "install"), /Instale o WSL primeiro/);
  environment.install("wsl", "install", false); environment.install("codex", "install", false); environment.install("opencode", "install", false); environment.install("codex", "install", false);
  const s = environment.installing()!; assert.deepEqual([s.name, s.state, s.step, s.total, s.needs, s.queue], ["Linux", "running", 1, 1, "windows", ["opencode", "Codex"]]);
  environment.cancel(); await wait(100); assert.equal(environment.installing()!.state, "running", "what Windows does as administrator is not called cancelled");
  environment.forget("opencode"); pc.end();
  await until(() => environment.installing()!.state === "done"); await wait(200);
  assert.deepEqual([environment.installing()!.needs, environment.installing()!.queue, pc.ran], ["restart", ["Codex"], ["Instalar Linux (WSL)"]], "nothing begins before the restart");
  assert.deepEqual(JSON.parse(pc.kept.text).map((a: { tool: string }) => a.tool), ["wsl", "codex"]);
  // The computer came back: the base is there, and the Ubuntu is not.
  await environment.close(); const back = computer(t, 'case "$*" in --version) echo "WSL version: 3.0.5.0";; *) exit 1;; esac', pc.kept);
  await back.environment.check(); assert.deepEqual([back.environment.interrupted(), back.environment.installing(), back.ran], [["Linux", "Codex"], null, []], "it only goes on when the person says so");
  back.environment.resume(true); await until(() => back.ran.length === 1);
  assert.deepEqual([back.environment.interrupted(), back.environment.installing()!.needs, back.environment.installing()!.queue], [[], "window", ["Codex"]]);
  // Forgetting is final.
  const again = computer(t, "exit 1", { text: JSON.stringify([{ tool: "codex", kind: "install" }, { tool: "rm -rf", kind: "install" }, { tool: "agy", kind: "login" }]) });
  assert.deepEqual(again.environment.interrupted(), ["Codex"]); again.environment.resume(false); assert.deepEqual([again.environment.interrupted(), again.kept.text], [[], "[]"]);
});
test("the end stays on the screens until the person sees it, and what is cancelled goes at once", unix, async t => {
  const pc = computer(t, "exit 1"), { environment } = pc; pc.put("npm", "echo 10.0.0"); await environment.check();
  environment.install("pnpm", "install", false); pc.end(false); await until(() => environment.installing()?.state === "failed");
  environment.seen(); assert.equal(environment.installing(), null);
  environment.install("pnpm", "install", false); environment.cancel(); await until(() => environment.installing() === null);
});
test("a sign-in given up starts again in a window by itself, even while the Linux is still being cleaned", unix, async t => {
  const pc = computer(t, `case "$*" in "--list --verbose") echo "* Ubuntu Running 2";; --list*) echo Ubuntu;; *"-u root"*) sleep 1.5; echo @limpo;; *) exit 1;; esac`), { environment } = pc; await environment.check();
  environment.install("agy", "login", false); await until(() => pc.ran.length === 1);
  assert.throws(() => environment.install("agy", "login", true), /Espere terminar: Gemini/, "one that goes on is not opened twice");
  environment.cancel(); await wait(700);
  assert.throws(() => environment.install("codex", "login", true), /Espere terminar: Gemini/, "the browser of another account does not come by surprise");
  environment.install("agy", "login", true); assert.equal(pc.ran.length, 1, "the one before ends first");
  await until(() => pc.ran.length === 2); assert.deepEqual([environment.installing()!.kind, environment.installing()!.needs], ["login", "window"]);
});
test("what is copied for support has neither the name of the person nor an e-mail nor a key", () => {
  const text = anonymous("C:\\Users\\adriellison\\x /home/adri/y /mnt/c/Users/adri silva/z fulano@gmail.com ghp_abcdefghijklmnopqrstuvwx");
  assert.doesNotMatch(text, /adri|gmail|ghp_/); assert.match(text, /C:\\Users\\\(você\)\\x \/home\/\(você\)\/y/);
});
