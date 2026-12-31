/** Configurações, IAs: nothing leaves the card in any width, and an account that left after the activation is said in every screen. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";
import type { Terminal } from "../../src/diagnostics/installer.ts";

test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-contas-")), account = path.join(dir, "conta"), asked: string[] = [], errors: string[] = [], PATH = process.env.PATH;
let server: Awaited<ReturnType<typeof startServer>>, page: Page, finish = () => {};
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const go = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1, main h2").first().waitFor(); };
const photos = async (name: string, width = 1366) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const theme of ["light", "dark"]) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${width}-${theme === "light" ? "claro" : "escuro"}.png` }); }
};
const row = (name: string) => page.getByRole("listitem", { name, exact: true });

test.beforeAll(async ({ browser }) => {
  mkdirSync(path.join(dir, "loja")); mkdirSync(path.join(dir, "bin")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja\n");
  const ai = (name: string, body: string) => { const file = path.join(dir, "bin", name); writeFileSync(file, body); chmodSync(file, 0o755); return file; };
  // The Claude of the test says what the documentation says: https://code.claude.com/docs/en/errors
  const claude = ai("claude", `#!${process.execPath}
const fs = require("fs"), a = process.argv.slice(2), has = fs.existsSync(${JSON.stringify(account)});
if (a[0] === "--version") { console.log("2.1.332"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: has })); process.exit(has ? 0 : 1); }
fs.readFileSync(0, "utf8");
if (!has) { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" })); process.exit(1); }
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {}, structured_output: { texto: "Oi. Estou aqui.", perguntas: [], projeto: "", proposta: { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" } } }));
`), codex = ai("codex", `#!/bin/sh\n[ "$1" = login ] && exit 0\necho 0.172.0\n`), evidencePath = path.join(dir, "prova.json");
  const proof = (program: string, supervisor: string, cases: readonly string[], claudeVersion: string) => JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now() - 2 * 86_400_000, supervisor, claudeVersion, program: programIdentity(program), cases: cases.map(name => ({ name, passed: true, detail: "" })) });
  writeFileSync(evidencePath, proof(claude, supervisorDigest(), PROOFS.claude, "2.1.332")); writeFileSync(path.join(dir, "verificacao-codex.json"), proof(codex, codexDigest(), [...PROOFS.processes, ...PROOFS.codex], "0.172.0"));
  process.env.PATH = `${path.join(dir, "bin")}${path.delimiter}${PATH}`;
  // Signing in here is a file that appears when the test says that the browser ended.
  const terminal: Terminal = async (script, how) => { asked.push(/claude auth login|codex login/.exec(script)?.[0] ?? "outro"); await new Promise<void>(done => { finish = done; how!.signal.addEventListener("abort", () => done()); }); if (how!.signal.aborted) return; writeFileSync(account, "x"); writeFileSync(/\$situacao = '([^']+)'/.exec(script)![1]!, "fim 1"); };
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), environment: { terminal, platform: "linux" }, real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  await send("projects", { name: "Loja da Ana", description: "x", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: [], mainKind: "completo", parts: [] });
  page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); page.on("pageerror", e => errors.push(e.message));
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { finish(); await page?.close(); await server?.close(); process.env.PATH = PATH; rmSync(dir, { recursive: true, force: true }); });

const at = Date.now() - 60_000, lines = ["OK    Gemini instalado: 1.0.10", `FALHA Gemini fica só na pasta de trabalho: ${"caminho/muito/comprido/".repeat(12)}`];
const work = (tool: string, more: object) => ({ tool, running: false, ok: false, lines, at, stage: "guards", need: null, again: false, ended: at + 1, ...more });
/** The four states at once, each one with its longest text, as on Windows. */
const LOOKS = {
  falha: { verifications: { gemini: work("gemini", {}) } },
  ativando: { verifications: { gemini: work("gemini", { running: true, ok: null, ended: null, again: true, at: Date.now() - 600_000 }) } },
  entrando: { installation: { tool: "claude", name: "Claude Code", kind: "login", state: "running", step: 1, steps: [{ where: "PowerShell", command: "claude auth login", note: "Abre o navegador para você entrar na conta." }], restart: false, detail: "", at, shown: false, code: true, stops: true } },
  semConta: { test: { ok: false, detail: "Sem conta conectada.", at } },
} as const;
for (const [look, more] of Object.entries(LOOKS)) test(`tela IAs, ${look}: nada passa do cartão, da janela larga à estreita`, async () => {
  await send("preferences", { ai: "opencode", off: true });
  await page.route(/\/api\/diagnostics$/, async route => { const r = await route.fetch(), j = await r.json(), { test: tested = null, ...rest } = more as any; await route.fulfill({ response: r, json: { ...j, platform: "win32 x64", checkedAt: at, checking: false, installs: true, queue: [], ...rest, tools: j.tools.map((t: any) => t.group === "agent" ? { ...t, state: "ok", lack: null, can: ["login", "logout"], fix: [], latest: null, version: "1.0.0", places: [], test: t.command === "claude" ? tested ?? { ok: true, detail: "", at } : t.command === "codex" ? { ok: true, detail: "", at } : null } : t) } }); });
  for (const width of [420, 760, 900, 993, 1093, 1180, 1256, 1366, 1920]) {
    await page.setViewportSize({ width, height: 1000 }); await go("configuracoes/ias"); await expect(row("Codex").getByRole("button", { name: "Desconectar" })).toBeVisible();
    if (look === "falha") { await expect(row("Gemini")).toContainText("O Gemini ainda não foi ativado"); await row("Gemini").getByText("Detalhes técnicos").click(); }
    if (look === "ativando") await expect(row("Gemini")).toContainText("Ativando o Gemini");
    if (look === "entrando") await expect(row("Claude Code")).toContainText("Entre na conta pelo navegador");
    if (look === "semConta") await expect(row("Claude Code")).toContainText("Falta entrar na conta");
    if (width === 420) await expect(row("opencode")).toContainText("Desativada");
    const outside = await page.locator(".ai-table").evaluate(card => {
      const style = getComputedStyle(card), box = card.getBoundingClientRect(), left = box.left + parseFloat(style.paddingLeft) - 1, right = box.right - parseFloat(style.paddingRight) + 1;
      return [...card.querySelectorAll("*")].filter(e => { const b = e.getBoundingClientRect(); if (!b.width || !b.height || (e as HTMLElement).closest("pre")?.contains(e) && !e.matches("pre")) return false; return b.right > right || b.left < left; }).map(e => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right - right)}`);
    });
    expect(outside, `${look} em ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `rolagem de lado em ${width}`).toBeLessThanOrEqual(0);
    if ([420, 993, 1256, 1366].includes(width)) await photos(`ias-${look}`, width);
  }
  await page.unroute(/\/api\/diagnostics$/); await page.setViewportSize({ width: 1366, height: 900 });
});

test("a conta caiu depois da ativação: a conversa descobre, todas as telas dizem, e entrar resolve sem ativar de novo", async () => {
  await go("configuracoes/ias"); await expect(row("Claude Code")).toContainText("Ativada"); await go(""); await expect(page.getByText("Falta entrar na conta")).toHaveCount(0);
  const chat = await send("chats", { text: "oi", ai: "claude-code" });
  await expect.poll(async () => (await send("state")).real.ais.find((a: any) => a.id === "claude-code").signedOut).toBe(true);
  await go(`conversas/${chat.id}`); await expect(page.getByRole("log")).toContainText("A sua conta do Claude Code não está conectada"); await expect(page.getByRole("log")).not.toContainText("terminal"); await photos("conversa");
  await go("configuracoes/ias"); await expect(row("Claude Code")).toContainText("Falta entrar na conta"); await expect(row("Claude Code")).not.toContainText("Ativada"); await expect(row("Codex")).toContainText("Ativada"); await photos("ias-real");
  await go("configuracoes/diagnostico"); await expect(row("Claude Code")).toContainText("Falta entrar na conta"); await expect(page.getByRole("button", { name: "Entrar na conta: Claude Code" })).toBeEnabled(); await expect(page.getByRole("region", { name: "Resumo" })).toContainText("Codex pode trabalhar nos seus projetos"); await expect(page.getByRole("region", { name: "Resumo" })).toContainText("Falta entrar na conta: Claude Code."); await photos("diagnostico");
  await go("agentes/engenharia"); await expect(page.locator("option", { hasText: "Claude Code (falta entrar na conta)" }).first()).toBeAttached(); await photos("agentes");
  await go("painel"); await expect(page.locator("main")).toContainText("Falta entrar na conta"); await photos("painel");
  await page.setViewportSize({ width: 420, height: 900 }); await go(""); await photos("inicio", 420); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await page.setViewportSize({ width: 1366, height: 900 });
  await go(""); await expect(page.getByText("Falta entrar na conta: Claude Code")).toBeVisible(); await photos("inicio");
  await page.getByRole("button", { name: "Entrar na conta" }).click(); await expect(page).toHaveURL(/configuracoes\/ias$/); await expect(row("Claude Code")).toContainText("Entre na conta pelo navegador que abriu"); expect(asked).toEqual(["claude auth login"]); expect(existsSync(account)).toBe(false);
  finish(); await expect(row("Claude Code")).toContainText("Ativada", { timeout: 30_000 }); await expect(row("Claude Code")).not.toContainText("Falta entrar"); await photos("ias-de-volta");
  const { real, installing } = await send("state"); expect(real.ais.map((a: any) => a.signedOut)).toEqual([false, false, false, false]); expect(installing?.kind ?? "login").toBe("login"); expect((await send("diagnostics")).verifications).toEqual({});
  await go(""); await expect(page.getByText("Falta entrar na conta")).toHaveCount(0);
});
