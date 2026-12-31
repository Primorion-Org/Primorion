/** What a person said that moved, vanished or stretched on 29/12/2026: the scene of the theme, the place to write and the help of the Markdown. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page, project = "";
const send = async (route: string, body?: unknown) => { const r = await fetch(`${server.url}/api/${route}`, { headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
const go = async (route: string) => { await page.evaluate(r => { location.hash = `#/${r}`; }, route); await page.waitForTimeout(400); };
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/fixo-${name}.png` }); } };
test.beforeAll(async ({ browser }) => {
  server = await start(0, "fixo"); page = await browser.newPage({ viewport: { width: 2560, height: 1080 } }); await page.clock.setFixedTime(new Date("2026-12-24T10:00:00")); const dir = path.join(mkdtempSync(path.join(tmpdir(), "fixo-")), "loja"); mkdirSync(dir); writeFileSync(path.join(dir, "README.md"), "# Loja\n\n- [ ] caixa\n");
  await send("settings", { setup: "feita", season: "on", motion: "on" }); project = (await send("projects", { name: "Loja", description: "", workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, rootPath: dir, mainKind: "completo", parts: [], checks: [] })).id;
  await send("runs", { projectId: project, title: "Tela", objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true });
  await page.goto(server.url); await page.evaluate(() => { localStorage.setItem("harness-epoca", "x"); sessionStorage.setItem("harness-epoca", "x"); }); await page.reload(); await expect(page.locator(".opening")).toHaveCount(0);
});
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("tema: a cena fica no pé da janela em todas as telas, é a mesma peça, e não estica com o menu nem com as conversas", async () => {
  const scene = page.locator(".body > .snowmen"); await scene.waitFor(); await photo("inicio");
  await scene.evaluate(e => { (e as any).mesma = true; }); const at = () => scene.evaluate(e => { const r = e.getBoundingClientRect(), one = [...e.querySelectorAll(".snowman")].map(x => Math.round(x.getBoundingClientRect().x)); return JSON.stringify([Math.round(r.x), Math.round(r.width), Math.round(innerHeight - r.bottom) < 14, (e as any).mesma === true, one]); }), first = await at();
  const side = page.getByRole("button", { name: /^(Esconder|Recolher|Fechar) .*conversas/i }).or(page.locator(".inicio-ways button").first()).first(); await side.click(); await page.waitForTimeout(350); expect(await at(), "ao abrir ou fechar Conversas").toBe(first); await photo("conversas");
  await page.getByRole("button", { name: "Recolher o menu" }).click(); await page.waitForTimeout(350); expect(await at(), "ao recolher o menu").toBe(first); await page.getByRole("button", { name: "Abrir o menu" }).click();
  for (const route of ["painel", "projetos", `projetos/${project}`, "execucoes", "fluxos", "loja", "configuracoes/aparencia", "ajuda"]) { await go(route); expect(await at(), route).toBe(first); if (["painel", "projetos"].includes(route)) await photo(route); }
});
test("Markdown: o ponto de interrogação mostra o que cada marca faz, com o mouse e com o teclado", async () => {
  await go(`projetos/${project}`); await page.getByRole("tab", { name: "Documentos" }).click(); await page.getByText("README.md").first().click(); const help = page.getByRole("button", { name: "Como escrever: o que cada marca faz" }), panel = page.getByRole("group", { name: "O que cada marca faz" });
  await help.hover(); await expect(panel).toContainText("- [ ] tarefa"); await expect(panel).toContainText("Tarefa feita"); await photo("markdown"); await page.mouse.move(10, 500); await expect(panel).toHaveCount(0); await help.focus(); await page.keyboard.press("Enter"); await expect(panel).toBeVisible(); await page.keyboard.press("Escape"); await expect(panel).toHaveCount(0); await expect(page.getByRole("toolbar", { name: "Formatar o texto" })).toBeVisible();
});
