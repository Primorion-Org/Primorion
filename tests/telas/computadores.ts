/** Computers that exist only in the answer of the program, so that every state of the Diagnóstico can be seen on any system. */
import type { Page } from "@playwright/test";

const at = Date.now() - 60_000, AIS = ["claude", "codex", "agy", "opencode"];
const place = (system: string, command: string) => ({ system, file: system === "Windows" ? `C:\\Users\\Ana\\.local\\bin\\${command}.exe` : `/home/ana/.local/bin/${command}`, version: { claude: "2.1.332", codex: "0.172.0", agy: "1.0.10", opencode: "1.4.2" }[command] ?? "2.55.0", latest: null, compared: false });
const ready = { ready: true, reason: "", at, version: "2.1.332", changed: false }, off = { ready: false, reason: "falta", at: null, version: null, changed: false };
type Computer = Readonly<{ windows?: readonly string[]; linux?: readonly string[]; wsl?: object; ready?: readonly string[]; more?: object; test?: Record<string, object> }>;
const verification = (tool: string, more: object) => ({ tool, running: false, ok: false, lines: [], at: at + 1, stage: "computer", need: null, again: false, ended: at + 2, ...more });
const login = verification("gemini", { need: "login", stage: "account", lines: ["FALHA Gemini conectado à sua conta: No terminal do Ubuntu, rode “agy login”, entre na conta do Google e tente de novo."] });
const working = verification("claude", { running: true, ok: null, stage: "guards", at: Date.now() - 95_000, ended: null, lines: ["OK    Claude Code instalado: 2.1.332"] });
const NONE = { state: "none", name: "", at: null }, CLOSED = { state: "closed", name: "Ubuntu 26.04", at: null }, READ = { state: "read", name: "Ubuntu 26.04", at };
export const COMPUTERS = {
  soWindows: { windows: AIS, wsl: NONE }, linuxFechado: { windows: ["claude", "codex"], wsl: CLOSED }, linuxSemIa: { windows: ["claude", "opencode"], linux: [], wsl: READ, ready: ["claude"] },
  nosDois: { windows: AIS, linux: AIS, wsl: READ, ready: ["claude", "codex"], test: { claude: { ok: true, detail: "Conta conectada.", at } } },
  semConta: { windows: ["claude", "agy"], linux: ["agy"], wsl: READ, more: { verification: login, verifications: { gemini: login } } },
  fila: { windows: AIS, linux: AIS, wsl: READ, more: { verification: working, verifications: { claude: working }, queue: ["codex"] } },
  semLinux: { windows: ["claude"], wsl: NONE, ready: ["claude"] }, home: { windows: ["claude"], wsl: { ...CLOSED, at }, linux: ["codex"], more: { sandbox: "never" } },
  procurando: { windows: ["claude"], wsl: CLOSED, more: { checking: true, search: { place: "linux", tool: "", open: true, at } } }, meioLinux: { windows: ["claude"], wsl: NONE, more: { halfLinux: true } },
} satisfies Record<string, Computer>;
export type Name = keyof typeof COMPUTERS;

/** The answers of the program, with this computer in the place of the real one. */
export async function pretend(page: Page, name: Name, asked: { action: string; body: any }[] = []): Promise<void> {
  const c: Computer = COMPUTERS[name];
  await page.unroute("**/api/diagnostics**").catch(() => {});
  await page.route(/\/api\/diagnostics(\/|$)/, async route => {
    const url = route.request().url(), action = /diagnostics\/(\w+)/.exec(url)?.[1];
    if (action) asked.push({ action, body: route.request().postDataJSON() });
    try {
      const r = await route.fetch({ url: url.replace(/diagnostics\/.*/, "diagnostics"), method: "GET" }), j = await r.json(), wsl = c.wsl as any;
      const tools = j.tools.flatMap((t: any) => {
        if (!AIS.includes(t.command)) return [t.command === "git" ? { ...t, state: "ok", version: "2.55.0", places: [place("Windows", "git"), ...(wsl.at ? [place("Linux", "git")] : [])], test: null, latest: null } : { ...t, latest: null }];
        const inLinux = t.command !== "claude", w = c.windows?.includes(t.command), l = c.linux?.includes(t.command) && !!wsl.at, there = inLinux ? l : w, places = [...(w ? [place("Windows", t.command)] : []), ...(l ? [place("Linux", t.command)] : [])];
        const lack = !inLinux || l ? null : wsl.state === "closed" ? "closed" : w ? "elsewhere" : null;
        return [{ ...t, home: inLinux ? "Linux" : "Windows", state: there ? "ok" : "missing", version: there ? "1.0.0" : null, lack, places: inLinux ? places.reverse() : places, latest: null, needsLinux: inLinux && wsl.state === "none", can: there ? ["login"] : ["install"], fix: [], test: c.test?.[t.command] ?? null, released: c.ready?.includes(t.command) ? ready : off,
          install: [{ where: "Terminal do Ubuntu", command: `instalar ${t.command}`, note: "Baixa o programa oficial." }, { where: "Terminal do Ubuntu", command: `${t.command} login`, note: "Entra na sua conta." }] }];
      });
      const extra = (command: string, name: string) => ({ ...tools.find((t: any) => t.command === "docker"), command, name, key: null, group: "recommended", state: "missing", version: null, places: [], can: ["install"], needsLinux: false, restart: true, lack: null, fix: [], install: [{ where: "PowerShell como administrador", command: `ativar ${command}` }] });
      await route.fulfill({ response: r, json: { ...j, platform: "win32 x64", checkedAt: at, windowsAt: at, checking: false, search: null, wsl, distros: wsl.state === "none" ? [] : [{ name: "Ubuntu", standard: true, running: true, wsl: "2", system: "Ubuntu 26.04" }], installs: true, installation: null, installQueue: [], verification: null, verifications: {}, queue: [], halfLinux: false, sandbox: "off", problems: [], tools: [...tools, extra("wsl", "Linux (WSL)"), extra("WindowsSandbox", "Windows Sandbox")], ...c.more } });
    } catch { /* the page closed */ }
  });
}
