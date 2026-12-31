import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { startServer } from "../../src/api/server.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

// As the person has it: without `keyInPage`, that the other tests use.
test("the address of the Primorion opens with one click, stays open, and the plain one explains itself", async ({ browser }) => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-entrada-")), real = new RealExecutor({ evidencePath: path.join(dir, "nenhuma.json"), workspacesPath: path.join(dir, "trabalho"), claude: () => null, codex: () => null });
  const open = (port = 0) => startServer({ port, databasePath: path.join(dir, "t.sqlite"), real, onSettings: () => {} });
  let server = await open();
  try {
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(server.url);
    await expect(stranger.getByRole("alert")).toContainText("Abrir no navegador");
    const context = await browser.newContext(), page = await context.newPage(), works = async (p = page) => { await expect(p.getByRole("alert")).toHaveCount(0); await expect(p.locator("nav, .setup, main").first()).toBeVisible(); await expect(p.getByText("só abre pelo Primorion")).toHaveCount(0); };
    const answered = page.waitForResponse(r => r.url().endsWith("/api/state") && r.ok());
    await page.goto(`${server.door()}#/configuracoes`); await answered; await works();
    expect(page.url()).toBe(`${server.url}/#/configuracoes`);
    const again = page.waitForResponse(r => r.url().endsWith("/api/state") && r.ok()); await page.reload(); await again; await works();
    const other = await context.newPage(), there = other.waitForResponse(r => r.url().endsWith("/api/state") && r.ok()); await other.goto(server.url); await there;
    // Closed and opened again: the page left open comes back when another one enters.
    const port = Number(new URL(server.url).port); await server.close(); server = await open(port);
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 15_000 });
    const back = other.waitForResponse(r => r.url().endsWith("/api/state") && r.ok()); await other.goto("about:blank"); await other.goto(server.door()); await back;
    await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
  } finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
});
