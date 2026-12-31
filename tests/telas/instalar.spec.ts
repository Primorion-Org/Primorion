/** What is installed in the background, seen from every screen; the report to copy; and the window beside the clock. */
import { expect, test, type Page } from "@playwright/test";
import { pretend } from "./computadores.ts";
import { folder, start } from "./servidor.ts";

let server: Awaited<ReturnType<typeof start>>, page: Page;
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/instalar-${name}.png` }); };
test.beforeAll(async ({ browser }) => { server = await start(0, "instalar"); page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); });
test.afterAll(async () => { await page.close(); await server.close(); });
const send = (at: Page, path: string, body: unknown) => at.evaluate(async ([path, body]) => { const r = await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')!.content}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); }, [path, body] as const);
/** The state of the program, with this installation in it. */
async function installing(now: object | null, interrupted: string[] = []) {
  await page.unroute("**/api/state"); await page.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), installing: now, interrupted } }); } catch { /* the page went on without this answer */ } });
  await page.reload(); await page.locator("main h1").first().waitFor();
}
const asked: { action: string; body: any }[] = [];
const work = (more: object) => ({ tool: "agy", key: "gemini", name: "Gemini", kind: "install", state: "running", step: 2, total: 3, restart: false, detail: "", at: 1, needs: null, queue: [], ...more });

test("a instalação aparece no canto, em qualquer tela, uma vez só, sem alargar a página", async () => {
  await page.goto(`${server.url}/#/projetos`);
  await installing(work({ queue: ["Codex"] }));
  const card = page.locator(".doing li").filter({ hasText: "Instalar o Gemini" });
  for (const route of ["projetos", "loja", "painel", "configuracoes"]) { await page.goto(`${server.url}/#/${route}`); await expect(card).toContainText("Passo 2 de 3. Na fila: Codex."); }
  await expect(page.locator(".title-bar")).not.toContainText("Gemini");
  for (const width of [2560, 1920, 1366, 1000, 700, 500]) {
    await page.setViewportSize({ width, height: 768 });
    expect(await page.evaluate(() => { const b = document.querySelector(".doing")!.getBoundingClientRect(); return { out: b.right > innerWidth || b.bottom > innerHeight || b.left < 0, page: document.documentElement.scrollWidth > innerWidth }; }), `${width}`).toEqual({ out: false, page: false }); if (width === 1366) await photo("canto");
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await card.getByRole("button", { name: "Ver no Diagnóstico" }).click(); await expect(page).toHaveURL(/configuracoes\/diagnostico$/); await expect(card).toHaveCount(0);
});
test("no fim, um aviso diz como terminou e o que fazer", async () => {
  await page.route(/\/api\/diagnostics\/(verify|seen|resume|cancel|install)$/, async route => { asked.push({ action: /(\w+)$/.exec(route.request().url())![1]!, body: route.request().postDataJSON() }); await route.fulfill({ json: {} }); });
  await page.goto(`${server.url}/#/projetos`); const pop = page.locator(".doing");
  await installing(work({ state: "done", step: 3 })); await expect(pop).toContainText("Gemini: pronto"); await photo("pronto"); await pop.getByRole("button", { name: "Ativar agora" }).click(); await expect.poll(() => asked.map(a => a.action)).toEqual(["verify", "seen"]); expect(asked[0]!.body).toEqual({ tool: "gemini" });
  await installing(work({ tool: "wsl", key: null, name: "Linux", state: "done", restart: true, needs: "restart", queue: ["Codex", "Gemini"] })); await expect(pop).toContainText("Reinicie o computador"); await expect(pop).toContainText("continua com: Codex e Gemini"); await photo("reiniciar");
  await pop.getByRole("button", { name: /^Fechar/ }).click(); await expect(pop).toHaveCount(0);
  await installing(null, ["Linux", "Codex"]); await expect(pop).toContainText("Ficou faltando: Linux e Codex"); await photo("continuar"); asked.length = 0; await pop.getByRole("button", { name: "Continuar" }).click(); await expect.poll(() => asked).toEqual([{ action: "resume", body: { on: true } }]);
  await installing(work({ kind: "login", needs: "code", step: 1, total: 1 })); await expect(pop).toContainText("O navegador mostrou um código?"); await photo("codigo");
  await installing(work({ at: 2, state: "failed", detail: "Parou antes do fim." })); await expect(pop).toContainText("Não terminou: Gemini"); await pop.getByRole("button", { name: /^Fechar/ }).click(); await expect.poll(() => asked.at(-1)!.action).toBe("seen");
  await page.unroute(/\/api\/diagnostics\/(verify|seen|resume|cancel|install)$/); await page.unroute("**/api/state");
});
test("copiar relatório: junto do erro da ativação, com o texto à vista", async () => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await pretend(page, "semConta"); await page.route("**/api/diagnostics/report", async route => { expect(route.request().postDataJSON()).toEqual({ tool: "gemini" }); await route.fulfill({ json: { text: "Relatório do Primorion\ndentro da área fechada: pediu para entrar na conta" } }); });
  await page.goto(`${server.url}/#/configuracoes/diagnostico`); await page.reload();
  const ai = page.getByRole("listitem", { name: "Gemini" }); await ai.getByRole("button", { name: "Detalhes: Gemini" }).click(); await ai.getByRole("button", { name: "Copiar relatório" }).click();
  await expect(ai.getByRole("status").filter({ hasText: "Copiado" })).toBeVisible(); await expect(ai.getByLabel("Relatório")).toContainText("dentro da área fechada"); expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("dentro da área fechada");
  await ai.getByLabel("Relatório").scrollIntoViewIfNeeded(); await photo("relatorio"); await page.unroute("**/api/diagnostics/report"); await page.unroute(/\/api\/diagnostics(\/|$)/);
  // The real one, of the server.
  const { text } = await send(page, "diagnostics/report", { tool: "codex" }) as { text: string }; expect(text).toMatch(/^Relatório do Primorion \d+\.\d+\.\d+/); expect(text).toContain("IA: Codex");
});
test("janelinha do relógio: os pedidos não aparecem, e nada sobra para os lados", async ({ browser }) => {
  await page.goto(`${server.url}/#/projetos`); await send(page, "projects", { name: "Primorion", description: "", rootPath: folder("alfa"), workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, checks: [], mainKind: "completo", parts: [] });
  const id = (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).projects[0].id, long = "Sistema de tickets baseado no design e com o back do projeto que já existe";
  for (const n of [1, 2]) await send(page, "runs", { projectId: id, title: `${long}, ${n}`, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true });
  const own = await browser.newPage({ viewport: { width: 256, height: 240 } }); await own.goto(`${server.url}/#/bandeja`); await expect(own.getByRole("button", { name: "Encerrar o Primorion" })).toBeVisible();
  await expect(own.getByText(long)).toHaveCount(0);
  // Also when a text is longer than the window, and before Windows gives it the height it asked for.
  await own.evaluate(() => { document.querySelector(".tray section button span")!.textContent = "Um texto muito mais comprido do que a janelinha pequena do relógio"; }); await own.setViewportSize({ width: 256, height: 120 });
  expect(await own.evaluate(() => [document.documentElement.scrollWidth, getComputedStyle(document.documentElement).overflowY])).toEqual([256, "hidden"]);
  if (process.env.HARNESS_FOTOS) { await own.setViewportSize({ width: 256, height: 215 }); await own.reload(); await own.locator(".tray").waitFor(); await own.screenshot({ path: `${process.env.HARNESS_FOTOS}/instalar-janelinha.png` }); }
  await own.close();
});
