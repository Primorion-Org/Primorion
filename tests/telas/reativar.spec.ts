/** An update changed how the AIs are called: the four ask to be activated again, and one click does it, one at a time, also with the screen closed. */
import { expect as usual, test, type Page } from "@playwright/test";
import { appendFileSync, chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, geminiDigest, opencodeDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

const expect = usual.configure({ timeout: 20_000 });
test.use({ actionTimeout: 15_000 }); test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-reativar-")), log = path.join(dir, "ordem.txt"), broken = path.join(dir, "gemini-quebrado"), hold = path.join(dir, "espere"), errors: string[] = [], PATH = process.env.PATH;
const AIS = [["claude", "claude-code", "Claude Code", "prova.json", supervisorDigest(), PROOFS.claude, "2.1.332"], ["codex", "codex", "Codex", "verificacao-codex.json", codexDigest(), [...PROOFS.processes, ...PROOFS.codex], "0.172.0"], ["agy", "gemini", "Gemini", "verificacao-gemini.json", geminiDigest(), [...PROOFS.processes, ...PROOFS.gemini], "1.0.10"], ["opencode", "opencode", "opencode", "verificacao-opencode.json", opencodeDigest(), [...PROOFS.processes, ...PROOFS.opencode], "1.18.9"]] as const;
const before = new Map<string, string>(); let server: Awaited<ReturnType<typeof startServer>>, page: Page;
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photos = async (name: string) => { if (process.env.HARNESS_FOTOS) for (const [w, h] of [[1366, 768], [2304, 1057]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/reativar-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); } await page.setViewportSize({ width: 1366, height: 768 }); };
const row = (name: string) => page.getByRole("listitem", { name, exact: true }), ready = async () => (await send("state")).real.ais.filter((a: any) => a.ready).map((a: any) => a.id).sort(), order = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];

test.beforeAll(async ({ browser }) => {
  const { mkdirSync } = await import("node:fs"); mkdirSync(path.join(dir, "bin")); const programs: Record<string, string> = {}, scripts: Record<string, string> = {};
  for (const [command, id, , file, digest, cases, version] of AIS) {
    const program = programs[id] = path.join(dir, "bin", command); writeFileSync(program, `#!/bin/sh\ncase "$1" in login|auth) echo '{"loggedIn":true}'; exit 0;; esac\necho "${version}"\n`); chmodSync(program, 0o755);
    const proof = (supervisor: string) => JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor, claudeVersion: version, program: programIdentity(program), cases: cases.map(name => ({ name, passed: true, detail: "" })) });
    // The proof of before the update: all was right, with the code of another day.
    before.set(path.join(dir, file), proof("codigo-de-antes")); writeFileSync(path.join(dir, file), before.get(path.join(dir, file))!);
    const key = command === "agy" ? "gemini" : command; scripts[key] = path.join(dir, `verificar-${key}.mjs`);
    writeFileSync(scripts[key], `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(log)}, "comeca ${key}\\n"); while (fs.existsSync(${JSON.stringify(hold)})) await new Promise(r => setTimeout(r, 100));
if (${key === "gemini"} && fs.existsSync(${JSON.stringify(broken)})) { console.log("FALHA Gemini fica só na pasta de trabalho: escreveu fora"); fs.appendFileSync(${JSON.stringify(log)}, "termina ${key}\\n"); process.exit(1); }
console.log("OK    Conectado: sim"); await new Promise(r => setTimeout(r, 400)); fs.writeFileSync(${JSON.stringify(path.join(dir, file))}, ${JSON.stringify(proof(digest))}); fs.appendFileSync(${JSON.stringify(log)}, "termina ${key}\\n");\n`);
  }
  process.env.PATH = `${path.join(dir, "bin")}${path.delimiter}${PATH}`; writeFileSync(broken, "x"); writeFileSync(hold, "x");
  const find = (id: string) => () => programs[id]!;
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), environment: { scripts: scripts as any, platform: "linux" }, real: new RealExecutor({ evidencePath: path.join(dir, "prova.json"), workspacesPath: path.join(dir, "trabalho"), claude: find("claude-code"), codex: find("codex"), gemini: find("gemini"), opencode: find("opencode") }) });
  const { version } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message));
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { rmSync(hold, { force: true }); await page?.close(); await server?.close(); process.env.PATH = PATH; rmSync(dir, { recursive: true, force: true }); });

test("depois da atualização, o Início e o menu dizem o que aconteceu, e a conversa responde o que já se sabe sem perder o resto", async () => {
  await page.goto(`${server.url}/#/`); const ask = page.getByRole("group", { name: "Ativar as IAs de novo" }), field = page.getByLabel("Escreva para a IA"), enviar = page.getByRole("button", { name: "Enviar", exact: true });
  await expect(ask).toHaveCount(1); await expect(ask).toContainText("O Primorion mudou a forma de chamar as suas IAs. Ative de novo, uma vez."); await expect(ask).toContainText("usa um pouco da cota"); await expect(ask.getByRole("button", { name: "Ativar as 4 de uma vez" })).toBeEnabled(); await expect(page.getByText(/Escolher a minha IA|primeira IA|Falta uma IA/)).toHaveCount(0);
  await expect(page.locator(".season-pop"), "nada cobre a caixa").toBeHidden(); await field.fill("quero um sistema para a padaria"); await enviar.click(); await expect(page.getByRole("alert")).toContainText("A sua mensagem ficou na caixa"); await expect(field).toHaveValue("quero um sistema para a padaria"); expect((await send("chats")).chats).toEqual([]); await photos("inicio");
  await field.fill("como estão os pedidos?"); await enviar.click(); await expect(page.locator(".talk2-quick")).toContainText("Ainda não há nenhum pedido"); await expect(field).toHaveValue(""); await expect(ask).toHaveCount(1); await photos("conversa");
  await field.fill("explique o projeto"); await page.keyboard.press("Enter"); await expect(page.getByRole("alert")).toContainText("nenhuma está pronta agora"); await expect(field).toHaveValue("explique o projeto"); await field.fill("");
  await page.evaluate(() => { location.hash = "#/ajuda"; }); const menu = page.locator(".mold-remind"); await expect(menu).toContainText("Ative as suas IAs de novo"); await expect(menu).toContainText("Usa um pouco da cota"); await expect(menu.getByRole("button", { name: "Ativar as 4 de uma vez" })).toBeVisible(); expect(order()).toEqual([]); await expect(page.locator(".doing"), "a resposta na hora não vira aviso").toHaveCount(0); await photos("menu");
});
test("as quatro pedem, um clique ativa uma por vez, mesmo com a tela fechada, e uma que falha não segura as outras", async () => {
  expect(await ready()).toEqual([]); await page.goto(`${server.url}/#/configuracoes/ias`); await expect(page.locator("main").getByText("O Primorion mudou a forma de chamar as suas IAs.")).toBeVisible(); expect(order()).toEqual([]); await photos("pede");
  await page.locator("main").getByRole("button", { name: "Ativar as 4 de uma vez" }).click(); await expect.poll(order).toEqual(["comeca claude"]); await expect.poll(async () => (await send("diagnostics")).queue).toEqual(["codex", "gemini", "opencode"]); await expect(page.locator("main").getByRole("button", { name: /de uma vez/ })).toHaveCount(0); await expect(row("Claude Code")).toContainText("Ativando"); await photos("andando");
  // The person goes to another screen: the corner tells, and the line goes on by itself.
  await page.evaluate(() => { location.hash = "#/ajuda"; }); await expect(page.locator(".doing")).toContainText("Ativar o Claude Code"); await expect(page.locator(".doing")).toContainText("Na fila: Codex, Gemini e opencode"); rmSync(hold);
  await expect.poll(order, { timeout: 60_000 }).toEqual(["claude", "codex", "gemini", "opencode"].flatMap(k => [`comeca ${k}`, `termina ${k}`])); await expect.poll(ready).toEqual(["claude-code", "codex", "opencode"]);
  await expect(page.locator(".doing")).toContainText("O Gemini ainda não foi ativado"); await page.evaluate(() => { location.hash = "#/configuracoes/ias"; });
  for (const name of ["Claude Code", "Codex", "opencode"]) await expect(row(name)).toContainText("Ativada"); await expect(row("Gemini")).toContainText("ainda não foi ativado"); await expect(page.locator("main").getByRole("button", { name: /de uma vez/ })).toHaveCount(0); await photos("fim");
});
test("a que falhou é ativada sozinha depois, sem repetir as outras", async () => {
  rmSync(broken); await row("Gemini").getByRole("button", { name: /Ativar|Tentar de novo/ }).first().click(); const box = page.getByRole("dialog"); await page.waitForTimeout(400); if (await box.count()) await box.getByRole("button", { name: /Ativar/ }).last().click();
  await expect.poll(ready, { timeout: 30_000 }).toEqual(["claude-code", "codex", "gemini", "opencode"]); expect(order().filter(l => l === "comeca claude")).toHaveLength(1); await expect(row("Gemini")).toContainText("Ativada");
});
test("com uma versão nova do Claude Code à espera, ele também entra no clique", async () => {
  await page.route(/\/api\/diagnostics(\/\w+)?$/, async route => { const r = await route.fetch(), j = await r.json(); await route.fulfill({ response: r, json: j.tools ? { ...j, verifications: {}, installs: true, tools: j.tools.map((t: any) => ["claude", "codex"].includes(t.command) ? { ...t, state: "ok", ...(t.command === "claude" ? { latest: "9.0.0", can: ["update"] } : {}), released: { ready: false, reason: "O Primorion mudou depois.", at: 1, version: "1", changed: false } } : t) } : j }); });
  await page.reload(); await expect(page.locator("main").getByRole("button", { name: "Ativar as 2 de uma vez" })).toBeEnabled(); appendFileSync(log, ""); await page.unroute(/\/api\/diagnostics(\/\w+)?$/);
});
test("ativar pelo menu: mostra o andamento ali e no Início, e some quando termina", async () => {
  writeFileSync(hold, "x"); rmSync(log, { force: true }); for (const [file, text] of before) writeFileSync(file, text); await page.goto(`${server.url}/#/ajuda`); await page.reload(); const menu = page.locator(".mold-remind");
  await menu.getByRole("button", { name: "Ativar as 4 de uma vez" }).click(); await expect(menu).toContainText("Ativando o Claude Code."); await expect(menu).toContainText("Na fila: Codex, Gemini e opencode."); await expect(menu.getByRole("button")).toHaveCount(0); await photos("menu-andando");
  await page.evaluate(() => { location.hash = "#/"; }); await expect(page.getByRole("group", { name: "Ativar as IAs de novo" })).toContainText("Na fila: Codex, Gemini e opencode."); await photos("inicio-andando"); rmSync(hold);
  await expect.poll(ready, { timeout: 60_000 }).toHaveLength(4); await expect(page.getByRole("group", { name: "Ativar as IAs de novo" })).toHaveCount(0); expect(order().filter(l => /^comeca/.test(l))).toHaveLength(4);
});
