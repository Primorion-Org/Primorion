import { expect, test } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
const dir = mkdtempSync(path.join(tmpdir(), "harness-lento-")); test.afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("computador lento: a pergunta não se repete, a tela diz que espera, nada se move, e a volta mostra o que já se sabia", async ({ page }) => {
  const server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite") }), errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  try {
    await fetch(`${server.url}/api/settings`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ setup: "feita", season: "off" }) });
    let asked = 0, now = 0, most = 0, wait = 0; await page.route("**/api/diagnostics", async r => { asked++; now++; most = Math.max(most, now); await new Promise(f => setTimeout(f, wait)); now--; await r.continue().catch(() => {}); });
    await page.setViewportSize({ width: 1366, height: 768 }); wait = 9000; await page.goto(`${server.url}/#/configuracoes/diagnostico`);
    const slow = page.getByText("Computador lento agora"), head = page.locator(".page-head"); await expect(head).toBeVisible(); const at = await head.boundingBox();
    await expect(page.getByText("O computador está demorando para responder.")).toBeVisible({ timeout: 8000 }); await expect(slow).toBeVisible({ timeout: 8000 }); expect(await head.boundingBox()).toEqual(at);
    if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/lento.png` });
    await expect(page.getByRole("region", { name: "Resumo" })).toBeVisible({ timeout: 15_000 }); await expect(slow).toHaveCount(0); expect(most).toBe(1); expect(asked).toBeLessThan(6);
    // Coming back: the last answer is there at once, even with the new one late.
    await page.goto(`${server.url}/#/projetos`); await expect(page.getByRole("region", { name: "Resumo" })).toHaveCount(0); await page.goto(`${server.url}/#/configuracoes/diagnostico`); await expect(page.getByRole("region", { name: "Resumo" })).toBeVisible({ timeout: 2000 }); expect(errors).toEqual([]);
  } finally { await page.unrouteAll({ behavior: "ignoreErrors" }); await server.close(); }
});
