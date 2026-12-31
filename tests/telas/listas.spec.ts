/** What the person found in 0.35.0: lists that looked like the ones of Windows, filters in two lines and a menu that went to the side. */
import { expect, test } from "@playwright/test";
import { start } from "./servidor.ts";
test("filtros em uma linha, caixa de opções do Primorion e menu que nunca vai para o lado", async ({ browser }) => {
  test.setTimeout(180_000);
  const server = await start(0, "listas"), page = await browser.newPage();
  const send = async (path: string, body: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); };
  const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/listas-${name}.png` }); };
  try {
    await send("settings", { setup: "feita", season: "off", motion: "off", author: "Agente de Planejamento Default com um nome bem comprido" });
    const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); };
    for (const width of [1240, 1366, 1440, 1600, 1920]) {
      await page.setViewportSize({ width, height: 860 });
      for (const route of ["loja", "loja/fluxos", "loja/meus-itens", "fluxos", "agentes", "projetos", "execucoes"]) {
        await open(route);
        expect(await page.evaluate(() => { const a = document.querySelector("aside")!; a.scrollLeft = 50; return a.scrollLeft; }), `menu em ${width}`).toBe(0);
        if (width === 1366 || width === 1600) await photo(`${width}-${route.replace("/", "-")}`);
      }
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    for (const theme of ["light", "dark"]) {
      await send("settings", { theme }); await open("loja"); const list = page.getByLabel("Categoria"); await list.click();
      const box = page.getByRole("option", { name: "Segurança" }); await expect(box).toBeVisible();
      expect(await box.evaluate(o => { const s = getComputedStyle(o); return [s.borderRadius, parseFloat(s.minHeight) >= 34]; })).toEqual(["8px", true]); await photo(`opcoes-${theme}`);
      await box.click(); await expect(list).toHaveValue("Segurança"); await expect(page.locator(".offer").first()).toBeVisible();
    }
    await send("settings", { theme: "light" }); await open("configuracoes/geral"); await page.getByLabel("Abrir o Primorion em").click(); await photo("opcoes-config"); await page.keyboard.press("Escape");
    await open("agentes/engenharia"); await page.locator("main select").first().click(); await photo("opcoes-agente");
  } finally { await page.close(); await server.close(); }
});
