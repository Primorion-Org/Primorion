/** What stays in its place while the person moves around: the tabs of the Estúdio, the pieces of the board, the menu and the width of the screens. */
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const send = async (path: string, body?: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); await expect(page.locator(".opening")).toHaveCount(0); };
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/largura-${name}.png` }); } };
const tabs = () => page.getByRole("navigation", { name: "Partes da Biblioteca" });
test.beforeAll(async ({ browser }) => { server = await start(0, "largura"); page = await browser.newPage({ viewport: { width: 2560, height: 1080 } }); expect((await send("state")).settings.width, "o começo é uma parte da tela").toBe("part"); await send("settings", { setup: "feita", season: "off", motion: "on", width: "full" }); await page.goto(server.url); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("Biblioteca: ao trocar de parte, as abas não piscam nem saem do lugar, e a tela não encolhe", async () => {
  await open("fluxos"); await tabs().waitFor(); const first = (await tabs().boundingBox())!, room = (await page.locator("main").boundingBox())!.width;
  // Every frame of every change: where the tabs are, how solid they are, and whether something is over them.
  await page.evaluate(() => { const seen: string[] = []; (window as any).seen = seen; const look = () => { const t = document.querySelector(".studio-tabs"); if (!t) seen.push("sumiu"); else { const r = t.getBoundingClientRect(); let clear = 1; for (let n: Element | null = t; n; n = n.parentElement) clear *= Number(getComputedStyle(n).opacity); seen.push([Math.round(r.x), Math.round(r.y), Math.round(clear * 100), t.contains(document.elementFromPoint(r.x + 20, r.y + r.height / 2)) ? "" : "coberta"].join(" ")); } requestAnimationFrame(look); }; look(); });
  for (const name of ["Fluxos", "Agentes", "Skills", "MCPs", "Meus itens", "Fluxos", "Agentes"]) { await tabs().getByRole("link", { name, exact: true }).click(); await expect(tabs().locator("[aria-current=page]")).toHaveText(name); await page.waitForTimeout(450); expect((await page.locator("main > .page, main > .page > .bench").last().boundingBox())!.width, name).toBeGreaterThan(room - 90); await photo(name); }
  expect([...new Set(await page.evaluate(() => (window as any).seen as string[]))]).toEqual([`${Math.round(first.x)} ${Math.round(first.y)} 100 `]);
});
test("board: recolher os grupos de peças não mexe o número nem a seta", async () => {
  await page.setViewportSize({ width: 1366, height: 768 }); await open("workflows/implementacao"); const heads = page.locator(".fb-pieces h3 button"); await heads.first().waitFor();
  const right = async () => heads.evaluateAll(all => all.map(b => Math.round(b.getBoundingClientRect().right))), before = await right(), many = await heads.count();
  // The browser of the tests hides the bars: what keeps their room is looked at by itself.
  await expect(page.locator(".fb-pieces .fb-in")).toHaveCSS("scrollbar-gutter", "stable");
  for (let n = 0; n < many; n++) { await heads.nth(n).click(); expect(await right(), `depois de ${n + 1}`).toEqual(before); } await photo("pecas-fechadas");
});
test("largura: uma parte ou a tela toda, à escolha, e vale depois de abrir de novo", async () => {
  await page.setViewportSize({ width: 2560, height: 1080 }); await open("projetos"); const wide = async () => Math.round((await page.locator("main > .page").boundingBox())!.width); expect(await wide()).toBeGreaterThan(2100);
  await open("configuracoes"); await page.getByRole("link", { name: /Aparência/ }).or(page.getByRole("button", { name: /Aparência/ })).first().click(); const choice = page.getByRole("radiogroup", { name: "Largura das telas", includeHidden: true });
  await choice.scrollIntoViewIfNeeded();
  await photo("escolha"); await choice.getByRole("radio", { name: /Uma parte da tela/ }).click(); await expect.poll(async () => (await send("state")).settings.width).toBe("part");
  for (const route of ["projetos", "painel", "loja", "execucoes", "fluxos", "workflows/implementacao"]) { await open(route); expect(await wide(), route).toBe(1500); await photo(`parte-${route.split("/")[0]}`); }
  await send("settings", { width: "full" }); for (const route of ["projetos", "workflows/implementacao"]) { await open(route); expect(await wide(), route).toBeGreaterThan(2100); await photo(`toda-${route.split("/")[0]}`); }
});
test("compacto: cabe mais na tela, em todas as telas, com a mesma letra", async () => {
  await page.setViewportSize({ width: 1366, height: 768 }); const tall = () => page.evaluate(() => { const last = document.querySelector("main > .page")!; return Math.round(last.getBoundingClientRect().height); });
  for (const route of ["painel", "fluxos", "agentes", "skills", "loja/agentes", "configuracoes/aparencia"]) {
    await send("settings", { density: "comfortable" }); await open(route); const before = await tall(), letter = await page.locator("main h1").first().evaluate(x => getComputedStyle(x).fontSize); await photo(`conforto-${route.replace("/", "-")}`);
    await send("settings", { density: "compact" }); await open(route); expect(await tall(), route).toBeLessThan(before - 24); expect(await page.locator("main h1").first().evaluate(x => getComputedStyle(x).fontSize)).toBe(letter); await photo(`compacto-${route.replace("/", "-")}`);
  }
  const [space, width] = [page.getByRole("radiogroup", { name: "Espaço entre as coisas" }), page.getByRole("radiogroup", { name: "Largura das telas" })], a = (await space.boundingBox())!, b = (await width.boundingBox())!; expect(b.x).toBeGreaterThan(a.x + a.width); expect(Math.abs(a.y - b.y)).toBeLessThan(24); await space.scrollIntoViewIfNeeded(); await photo("lado-a-lado");
  await send("settings", { density: "comfortable" });
});
test("menu: aberto ou recolhido fica como a pessoa deixou, mesmo quando a janela esquece", async () => {
  await open("projetos"); await page.getByRole("button", { name: "Recolher o menu" }).click(); await expect.poll(async () => (await send("state")).settings.menu).toBe("small");
  await page.evaluate(() => localStorage.clear()); await open("projetos"); await expect(page.getByRole("button", { name: "Abrir o menu" })).toBeVisible();
  await page.getByRole("button", { name: "Abrir o menu" }).click(); await expect.poll(async () => (await send("state")).settings.menu).toBe("open"); await page.evaluate(() => localStorage.setItem("primorion-menu", "recolhido")); await open("projetos"); await expect(page.getByRole("button", { name: "Recolher o menu" })).toBeVisible();
});
test("em toda a aplicação: quem filtra ou troca de aba só vê mudar o que está embaixo", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "largura-")); for (const [n, name] of ["Mercadinho", "Clínica", "Obras"].entries()) { const dir = path.join(root, name); mkdirSync(dir); const p = await send("projects", { name, description: "Um projeto", workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, rootPath: dir, mainKind: "completo", parts: [], checks: [] }); if (n < 2) await send("runs", { projectId: p.id, title: `Pedido ${n}`, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true }); }
  const first = (await send("state")).projects[0].id, moved: string[] = [];
  for (const [route, bar] of [["loja", ".mold-tabs, .toolbar"], ["projetos", ".toolbar"], ["execucoes", ".toolbar, .mold-tabs"], ["fluxos", ".toolbar"], ["agentes", ".toolbar"], ["skills", ".toolbar"], ["mcps", ".toolbar"], ["loja/meus-itens", ".toolbar"], ["novidades", ".seg, .mold-tabs"], [`projetos/${first}`, ".mold-tabs, [role=tablist]"], ["configuracoes", ".settings > nav"], ["erros", ".toolbar, .mold-tabs"]] as const) {
    await open(route); const at = page.locator(`main :is(${bar})`).first(); if (!await at.count()) { moved.push(`${route}: sem barra`); continue; } const all = at.locator("button:not([disabled]):not([aria-haspopup]), a"), many = Math.min(await all.count(), 9);
    for (let n = 0; n < many; n++) { if (n >= await all.count()) break;
      const one = all.nth(n), name = (await one.textContent())?.trim() || await one.getAttribute("aria-label") || ""; if (/^(Novo|Nova|Importar|Limpar|Criar)/.test(name) || route === "loja" && name === "Meus itens") continue;
      await one.evaluate((el, q) => { const bar = el.closest(q) as HTMLElement, seen = new Set<string>(); let on = true; (window as any).stop = () => { on = false; return [...seen]; }; const look = () => { const now = document.contains(bar) ? bar : document.querySelector(`main :is(${q})`), r = now?.getBoundingClientRect(); let clear = 1; for (let e: Element | null = now ?? null; e; e = e.parentElement) clear *= Number(getComputedStyle(e).opacity); const over = r && document.elementFromPoint(r.x + 8, r.y + r.height / 2)?.closest(".mold-coming") ? " coberta" : ""; seen.add(r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(clear * 100)}${over}` : "sumiu"); if (on) requestAnimationFrame(look); }; look(); }, bar);
      await one.click(); await page.waitForTimeout(380); const seen = await page.evaluate(() => (window as any).stop() as string[]); if (seen.length > 1) moved.push(`${route} › ${name}: ${seen.slice(0, 6).join(" → ")}`);
    }
  }
  expect(moved).toEqual([]);
});
