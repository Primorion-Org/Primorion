/** Who works in a request: an AI that only talks is let into the projects where it is chosen, and a stopped step goes to another only with a click. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, opencodeDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 10_000 });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-quem-")), errors: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, page: Page, project = "";
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
/** From an empty page: with something not saved, the Primorion asks before leaving. */
const go = async (route: string) => { await page.goto("about:blank"); await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1, main h2").first().waitFor(); };
const photos = async (name: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "sem rolagem de lado").toBeLessThanOrEqual(0);
  if (process.env.HARNESS_FOTOS) for (const theme of ["dark", "light"]) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${page.viewportSize()!.width}-${theme === "light" ? "claro" : "escuro"}.png` }); }
};
const approved = async () => ((await send("state")).settings.approved as string).split(",").filter(Boolean).sort();
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(path.join(dir, "loja")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja\n");
  const ai = (name: string, body: string) => { const file = path.join(dir, name); writeFileSync(file, `#!${process.execPath}\n${body}`); chmodSync(file, 0o755); return file; };
  const claude = ai("claude", `require("fs").readFileSync(0); console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Login expired · Please run /login" })); process.exit(1);`);
  const codex = ai("codex", `const fs = require("fs"), a = process.argv.slice(2); if (a[0] === "login") process.exit(0); if (a[0] === "--version") { console.log("0.172.0"); process.exit(0); } fs.readFileSync(0); const p = JSON.parse(fs.readFileSync(a[a.indexOf("--output-schema") + 1], "utf8")).properties;
if (!p.passos && !p.decisao) fs.writeFileSync("NOTA.md", "# Nota\\n"); const b = p.passos ? { resumo: "plano", passos: ["x"], riscos: [], pendencias: [], perguntas: [] } : p.decisao ? { decisao: "aprovado", resumo: "ok", achados: [] } : { resumo: "feito", pendencias: [], perguntas: [] };
for (const e of [{ type: "thread.started", thread_id: "x" }, { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(b) } }, { type: "turn.completed", usage: { input_tokens: 7, output_tokens: 3 } }]) console.log(JSON.stringify(e));`);
  const opencode = ai("opencode", ""), evidencePath = path.join(dir, "prova.json");
  const proof = (file: string, program: string, supervisor: string, cases: readonly string[]) => writeFileSync(path.join(dir, file), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor, claudeVersion: "1.0.0", program: programIdentity(program), cases: cases.map(name => ({ name, passed: true, detail: "" })) }));
  proof("prova.json", claude, supervisorDigest(), PROOFS.claude); proof("verificacao-codex.json", codex, codexDigest(), [...PROOFS.processes, ...PROOFS.codex]); proof("verificacao-opencode.json", opencode, opencodeDigest(), [...PROOFS.processes, ...PROOFS.opencode]);
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  project = (await send("projects", { name: "Loja da Ana", description: "x", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: [], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); page.on("pageerror", e => errors.push(e.message));
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); rmSync(dir, { recursive: true, force: true }); });

test("no agente: escolher o opencode, que só conversa, mostra a razão e libera ali mesmo, sem perder a escolha", async () => {
  await go("agentes/engenharia"); await page.getByLabel("IA principal").selectOption({ label: "opencode (só conversa)" });
  const ask = page.locator(".conta-ask"); await expect(ask).toContainText("está pronta, mas só para conversar"); await expect(ask).toContainText("ao opencode e a quem faz o modelo escolhido"); await photos("quem-agente");
  await button("Usar também nos projetos").click(); await expect(ask).toHaveCount(0); await expect(page.getByLabel("IA principal")).toHaveValue("opencode"); expect(await approved()).toEqual(["claude-code", "codex", "opencode"]);
  await send("preferences", { ai: "opencode", use: "talk" });
});

test("no pedido novo: dar tudo ao opencode, liberar ali, e saber que não haverá outra IA revisando", async () => {
  await go(`projetos/${project}`); await button("Novo pedido").first().click(); const box = page.getByRole("dialog"); await box.getByLabel("O que você quer").fill("Escreva uma nota sobre a loja");
  await expect(box.locator(".conta-ask")).toHaveCount(0); await box.getByText("Quem trabalha, limites e modo", { exact: true }).click(); await box.getByLabel("Quem trabalha neste pedido").selectOption({ label: "Só opencode (só conversa)" });
  await expect(box.locator(".conta-ask")).toContainText("está pronta, mas só para conversar"); await expect(box).toContainText("escolher quem trabalha"); await box.locator(".conta-who").scrollIntoViewIfNeeded(); await photos("quem-pedido");
  await box.getByRole("button", { name: "Usar também nos projetos" }).click(); await expect(box).toContainText("Não haverá revisão por outra IA"); await expect(box.getByLabel("Quem trabalha neste pedido")).toHaveValue("opencode");
  await box.getByText("Só documentação", { exact: true }).click();   await box.getByRole("button", { name: "Guardar para depois" }).click(); await expect(page).toHaveURL(/execucoes\/R-/);
  const id = page.url().split("/").at(-1)!; expect((await send(`runs/${id}`)).decisions.at(-1)).toMatchObject({ kind: "ai", decision: "opencode" });
  // Not released any more: the screen of the request says who is missing and solves it.
  await send("preferences", { ai: "opencode", use: "talk" }); await go(`execucoes/${id}`); const stage = page.locator(".conta-stage"); await expect(stage).toContainText("usa opencode. opencode está pronta, mas só para conversar"); await photos("quem-parado-sem-ia"); await stage.getByRole("button", { name: "Usar também nos projetos" }).click(); await expect(stage).toHaveCount(0); await expect(button("Iniciar pedido")).toBeEnabled(); await send("preferences", { ai: "opencode", use: "talk" });
});

test("a conta caiu no meio: o pedido para e pergunta, e só com o clique o Codex continua", async () => {
  const { id } = await send("runs", { projectId: project, title: "Uma nota", objective: "Escreva uma nota", criteria: "Existe", scenario: "success", mode: "real", requireApproval: true, deliver: "documentos", budgetUsd: 0 });
  await send(`runs/${id}/advance`, {}); await expect.poll(async () => (await send(`runs/${id}`)).run.state, { timeout: 60_000 }).toBe("BLOCKED"); expect((await send(`runs/${id}`)).stages.map((s: any) => s.provider)).toEqual(["claude-code"]);
  await go(`execucoes/${id}`); const stage = page.locator(".conta-stage"); await expect(stage).toContainText("Claude Code parou nesta etapa"); await expect(stage).toContainText("só troca se você mandar"); await stage.scrollIntoViewIfNeeded(); await photos("quem-parado");
  await stage.getByLabel("Continuar com").selectOption({ label: "opencode (só conversa)" }); await expect(stage.getByRole("button", { name: "Continuar com opencode" })).toBeDisabled(); await expect(stage.getByRole("button", { name: "Usar também nos projetos" })).toBeVisible();
  await page.setViewportSize({ width: 420, height: 900 }); await stage.scrollIntoViewIfNeeded(); await photos("quem-parado"); await page.setViewportSize({ width: 1366, height: 900 });
  await stage.getByLabel("Continuar com").selectOption({ label: "Codex" }); await stage.getByLabel("Usar também nas outras etapas deste pedido").check(); await stage.getByRole("button", { name: "Continuar com Codex" }).click();
  await expect.poll(async () => { const d = await send(`runs/${id}`); return d.working ? "" : `${d.run.state} ${[...new Set(d.stages.slice(1).map((s: any) => s.provider).filter((p: any) => p && p !== "harness"))]}`; }, { timeout: 90_000 }).toMatch(/^(AWAITING_APPROVAL|EXECUTING|PLANNING|VALIDATING|REVIEWING) codex$/);
  await expect(stage).toHaveCount(0);
});
