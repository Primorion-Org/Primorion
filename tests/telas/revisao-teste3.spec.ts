/** What the final review of the third test found, each with the steps of who uses it. */
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

const open = async (browser: import("@playwright/test").Browser, name: string, width = 1366, height = 768) => {
  const server = await start(0, name), page: Page = await browser.newPage({ viewport: { width, height } }); page.setDefaultTimeout(10_000);
  const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;
  await call("settings", { season: "off", setup: "feita", motion: "off" });
  return { server, page, call, close: async () => { await page.close(); await server.close(); } };
};

test("em janela pequena, logo depois de colocar uma peça, os dados do fluxo e o que falta abrem no primeiro clique", async ({ browser }) => {
  const { server, page, close } = await open(browser, "rev3-painel");
  try {
    await page.goto(`${server.url}/#/workflows/novo`); await page.getByText("Comece por uma etapa").waitFor();
    await page.getByRole("button", { name: "Planejamento. Colocar no board" }).click(); await expect(page.locator(".fb-step")).toHaveCount(1);
    await page.locator(".fb-bar").getByRole("button", { name: "Dados do fluxo" }).click();
    await expect(page.locator(".fb-panel").getByLabel("Nome do fluxo")).toBeVisible();
    await page.getByRole("button", { name: "Abrir as peças", exact: true }).click(); await page.getByRole("button", { name: "Engenharia. Colocar no board" }).click(); await expect(page.locator(".fb-step")).toHaveCount(2);
    // By the keyboard: in its season, the invitation of the theme stays over the foot of the board until it is answered.
    await page.locator(".fb-foot .fb-verdict.warn").focus(); await page.keyboard.press("Enter");
    await expect(page.locator(".fb-foot .fb-verdict.warn")).toHaveAttribute("aria-expanded", "true"); await expect(page.locator(".fb-panel").getByLabel("Nome do fluxo")).toHaveCount(0);
  } finally { await close(); }
});

test("o fluxo aberto em dois lugares: quem ainda desenha é avisado antes de salvar por cima da versão do outro", async ({ browser }) => {
  const { server, page, call, close } = await open(browser, "rev3-dois");
  try {
    await page.goto(`${server.url}/#/workflows/implementacao`); await page.locator(".fb-step").first().waitFor();
    await page.locator(".fb-bar").getByRole("button", { name: "Dados do fluxo" }).click(); await page.getByLabel("Descrição").fill("O que eu mudei aqui"); await expect(page.locator(".save-state")).toHaveText("Rascunho guardado");
    await expect(page.locator(".fb-say")).not.toContainText("ganhou outra versão");
    // The other place saves a version of the same flow.
    const [flow] = (await call("state")).workflows.filter((w: any) => w.id === "implementacao"); await call("workflows", { id: flow.id, expectedVersion: flow.version, body: { ...flow.body, description: "Do outro lugar" } });
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await expect(page.locator(".fb-say")).toContainText("Este fluxo ganhou outra versão depois do seu rascunho", { timeout: 15_000 });
    await expect(page.getByLabel("Descrição")).toHaveValue("O que eu mudei aqui");
  } finally { await close(); }
});
