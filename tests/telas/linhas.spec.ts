/** A line of the board is only a line: in no situation, and with no theme, the space between its corners is painted. */
import { expect, test } from "@playwright/test";
import { STORE } from "../../src/catalog/store.ts";
import { start } from "./servidor.ts";

test("nenhuma linha do board ganha preenchimento: normal, sobre, escolhida, foco, puxando, desligada e com os temas", async ({ browser }) => {
  test.setTimeout(240_000);
  const server = await start(0, "linhas"), page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const send = async (path: string, body: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
  const open = async () => { await page.goto(`${server.url}/#/workflows/implementacao`); await page.reload(); await page.locator(".fb-step").first().waitFor(); await page.waitForTimeout(350); };
  const board = page.getByRole("group", { name: /Desenho do fluxo/ }), painted = async (when: string) => { await page.waitForTimeout(60); const all = await board.locator("path.fb-line, path.fb-hit").evaluateAll(list => list.map(p => [p.getAttribute("class"), getComputedStyle(p).fill])); expect(all.length, when).toBeGreaterThan(10); expect(all.filter(([, fill]) => fill !== "none"), when).toEqual([]); };
  /** A point of the line that is really of the line, and not under a step or a label. */
  const spot = (n: number) => board.locator("path.fb-hit").nth(n).evaluate(p => { const q = p as SVGPathElement, m = q.getScreenCTM()!, long = q.getTotalLength(); for (let k = 1; k < 20; k++) { const a = q.getPointAtLength(long * k / 20), x = a.x * m.a + m.e, y = a.y * m.d + m.f; if (document.elementFromPoint(x, y) === q) return [x, y] as [number, number]; } return null; });
  try {
    await send("settings", { season: "off", setup: "feita", motion: "off" });
    const themes = STORE.filter(i => i.kind === "theme").slice(0, 3); for (const t of themes) await send(`store/${t.id}/install`, {});
    const colours = ["", ...JSON.parse((await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).settings.themes || "[]").map((t: any) => t.id)];
    expect(colours.length).toBe(1 + themes.length);
    for (const theme of ["light", "dark"]) for (const colour of colours) {
      await send("settings", { theme, colours: colour }); await open(); const say = (when: string) => `${when}, ${theme} ${colour}`; await painted(say("normal"));
      const many = colour ? 3 : await board.locator("path.fb-hit").count();
      for (let i = 0; i < many; i++) {
        const at = await spot(i); if (!at) continue; await page.mouse.move(...at); await painted(say(`sobre a linha ${i}`)); await page.mouse.click(...at); await painted(say(`linha ${i} escolhida`));
        await page.keyboard.press("Escape"); await page.mouse.move(5, 5); await page.waitForTimeout(250); await board.locator("path.fb-hit").nth(i).focus(); await painted(say(`foco na linha ${i}`)); await page.keyboard.press("Enter"); await painted(say(`linha ${i} aberta pelo teclado`)); await page.keyboard.press("Escape"); await page.waitForTimeout(250);
      }
      const from = page.locator('[data-step="plano"]'), to = page.locator('[data-step="concluir"]'); await from.hover(); const p = (await from.locator(".fb-port").first().boundingBox())!, t = (await to.boundingBox())!;
      await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await page.mouse.down(); await page.mouse.move(t.x + 40, t.y + 20, { steps: 5 }); await expect(board.locator(".fb-line.pulled")).toHaveCount(1); await painted(say("puxando")); await page.keyboard.press("Escape"); await page.mouse.up();
      const piece = (await page.locator(".fb-piece").first().boundingBox())!, over = await spot(0); if (over) { await page.mouse.move(piece.x + 60, piece.y + 14); await page.mouse.down(); await page.mouse.move(...over, { steps: 5 }); await painted(say("peça em cima da linha")); await page.keyboard.press("Escape"); await page.mouse.up(); }
    }
    await page.locator('[data-step="testes"] .fb-open').click({ position: { x: 20, y: 20 } }); await page.getByRole("button", { name: "Desligar" }).click(); await expect(board.locator(".fb-line.detour")).not.toHaveCount(0); await painted("etapa desligada");
  } finally { await page.close(); await server.close(); }
});
