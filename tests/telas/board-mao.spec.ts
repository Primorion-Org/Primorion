/** What the owner asked of the board on 29/12/2026, done with the mouse and the keys as a person does. */
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const chosen = () => page.locator(".fb-step.chosen"), step = (name: string) => page.locator(".fb-step", { has: page.getByRole("button", { name: new RegExp(`^${name}\\.`) }) }), big = () => page.getByRole("button", { name: "Sair da tela cheia" });
const open = async (id: string) => { await page.goto(`${server.url}/#/workflows/${id}`); await page.locator(".fb-step").first().waitFor(); await page.waitForTimeout(500); };
test.beforeAll(async ({ browser }) => { server = await start(0, "mao"); page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); await fetch(`${server.url}/api/settings`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify({ setup: "feita", season: "off" }) }); await page.goto(server.url); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

const free = async (): Promise<[number, number]> => { const c = (await page.locator(".fb-canvas").boundingBox())!; return [c.x + 24, c.y + c.height - 90]; };
test("arrastar no vazio marca o que a caixa pega; Ctrl e Shift marcam uma por vez; clicar no vazio desmarca", async () => {
  await open("implementacao"); const a = (await step("Planejamento").boundingBox())!, b = (await step("Implementar").boundingBox())!;
  await page.mouse.move(a.x - 14, a.y - 14); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height + 12, { steps: 6 }); await page.mouse.up(); await expect(chosen()).toHaveCount(2);
  await page.mouse.click(...(await free())); await expect(chosen()).toHaveCount(0);
  for (const key of ["Control", "Shift"] as const) { await step("Planejamento").locator(".fb-open").click(); await step("Implementar").locator(".fb-open").click({ modifiers: [key] }); await expect(chosen(), key).toHaveCount(2); await page.mouse.click(...(await free())); await expect(chosen()).toHaveCount(0); }
});
test("o mouse mostra a mão só com a ferramenta da mão, ou enquanto a barra de espaço está apertada", async () => {
  await open("implementacao"); const over = async (at: [number, number]) => { await page.mouse.move(...at); return page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor, at); }, empty = await free(), b = (await step("Planejamento").boundingBox())!, box: [number, number] = [b.x + b.width / 2, b.y + b.height / 2];
  const both = async (want: string) => { for (const at of [empty, box]) expect(await over(at)).toBe(want); };
  await both("default"); await page.locator(".fb-canvas").focus(); await page.keyboard.press("h"); await both("grab"); await page.keyboard.press("v"); await both("default");
  await page.mouse.move(...empty); await page.keyboard.down("Space"); await both("grab"); await page.keyboard.up("Space"); await both("default");
});
test("F entra e sai da tela cheia, o Esc não sai, e outro fluxo continua em tela cheia", async () => {
  await page.locator(".fb-canvas").focus(); await page.keyboard.press("f"); await expect(big()).toBeVisible(); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await expect(big()).toBeVisible();
  await page.evaluate(() => { location.hash = "#/workflows/implementacao-com-design"; }); await expect(page.locator(".fb-step", { hasText: "Design" }).first()).toBeVisible(); await expect(big()).toBeVisible();
  await page.locator(".fb-canvas").focus(); await page.keyboard.press("F"); await expect(big()).toHaveCount(0); await page.keyboard.press("f"); await expect(big()).toBeVisible();
  await page.evaluate(() => { location.hash = "#/painel"; }); await expect(page.locator("main h1")).toContainText("Painel"); await open("implementacao"); await expect(big()).toHaveCount(0);
});
test("uma caixa fecha ao clicar fora, e pergunta se havia algo escrito", async () => {
  await page.goto(`${server.url}/#/execucoes`); await page.evaluate(() => { location.hash = "#/projetos/novo"; }); const box = page.getByRole("dialog"); await expect(box).toBeVisible(); await page.mouse.click(12, 500); await expect(box).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/painel"; }); await page.evaluate(() => { location.hash = "#/projetos/novo"; }); await expect(box).toBeVisible(); await box.getByLabel("Nome", { exact: true }).fill("Loja"); const ask = page.getByRole("dialog", { name: "Fechar esta caixa?" }); await page.mouse.click(12, 500); await expect(ask).toContainText("pode se perder"); await ask.getByRole("button", { name: "Continuar escrevendo" }).click(); await expect(ask).toHaveCount(0); await expect(box.getByLabel("Nome", { exact: true })).toHaveValue("Loja");
  await page.mouse.click(12, 500); await ask.getByRole("button", { name: "Fechar", exact: true }).last().click(); await expect(box).toHaveCount(0);
});
