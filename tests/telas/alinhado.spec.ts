/** The owner found one button out of line at a time. This looks at all: in a row, a button stands in the line of the field beside it, and not in the middle of its name and its box. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.use({ actionTimeout: 10_000 });
/** Pairs of neighbours, field and button, on the same row, whose middles are not at the same height. */
const crooked = (page: Page, where: string) => page.evaluate(place => {
  const out: string[] = [], seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== "hidden"; };
  for (const field of document.querySelectorAll<HTMLElement>(".modal-layer .field, main .field, .modal-layer label, main label")) {
    if (document.querySelector(".modal-layer") && !field.closest(".modal-layer")) continue;
    const box = field.querySelector<HTMLElement>("select, input:not([type=checkbox], [type=radio], [type=range]), textarea"); if (!box || box.tagName === "TEXTAREA" || !seen(box)) continue; const b = box.getBoundingClientRect(), row = field.parentElement!;
    for (const near of row.children) { if (near === field || !near.matches("button, a.secondary, a.primary, .row") || !seen(near)) continue; const e = near.matches(".row") ? near.querySelector("button, a.secondary, a.primary") : near; if (!e || !seen(e)) continue; const r = e.getBoundingClientRect(), f = field.getBoundingClientRect(); if (r.bottom <= f.top || r.top >= f.bottom || r.left < f.right - 2 && r.right > f.left + 2) continue; const off = Math.round(Math.abs(r.top + r.height / 2 - b.top - b.height / 2)); if (off > 2) out.push(`${place}: “${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 30)}” está ${off} px fora da linha de “${(field.textContent ?? "").trim().slice(0, 30)}”`); }
  }
  return out;
}, where);
test("em toda tela, o botão fica na linha do campo ao lado", async ({ browser }) => {
  test.setTimeout(400_000); const server = await start(0, "alinhado"), page = await browser.newPage({ viewport: { width: 1366, height: 900 } }), wrong: string[] = [];
  const send = async (route: string, body?: unknown) => { const r = await fetch(`${server.url}/api/${route}`, { headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "alinhado-")), "loja"); const site = path.join(path.dirname(dir), "site"); mkdirSync(dir); mkdirSync(site); writeFileSync(path.join(dir, "package.json"), '{"scripts":{"test":"node t"}}');
  await send("settings", { setup: "feita", season: "off" }); const project = (await send("projects", { name: "Loja", description: "x", rootPath: dir, workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [{ id: "site", name: "Site", kind: "front", path: site }] })).id;
  await page.goto(server.url);
  const go = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); await expect(page.locator(".opening")).toHaveCount(0); await page.waitForTimeout(250); };
  try {
    for (const width of [1366, 2560]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of ["", "painel", "projetos", "projetos/novo", "projetos/pasta", "execucoes", "erros", "workflows/implementacao", "fluxos", "agentes/novo", "skills/novo", "mcps/novo", "loja", "loja/criar-tema", ...["geral", "aparencia", "sons", "ias", "ferramentas", "conexoes", "backup", "atualizacao"].map(k => `configuracoes/${k}`)]) { await go(route); wrong.push(...await crooked(page, `${route || "inicio"} em ${width}`)); }
      for (const tab of ["Conversa", "Documentos", "Configurar"]) { await go(`projetos/${project}`); await page.getByRole("tab", { name: tab }).click(); await page.waitForTimeout(350); wrong.push(...await crooked(page, `projeto, ${tab} em ${width}`)); if (process.env.HARNESS_FOTOS && tab === "Configurar") await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/alinhado-${width}.png`, fullPage: true }); }
      await go(`projetos/${project}`); await page.getByRole("button", { name: "Novo pedido" }).first().click(); await page.getByText("Quem trabalha, limites e modo").click(); await page.waitForTimeout(400); wrong.push(...await crooked(page, `novo pedido em ${width}`)); if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/alinhado-pedido-${width}.png` });
    }
    expect([...new Set(wrong)]).toEqual([]);
  } finally { await page.close(); await server.close(); }
});
