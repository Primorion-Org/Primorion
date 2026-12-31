/** What shows up in the corner never changes the size or the place of a screen, and never covers where the person writes. */
import { expect, test, type Page } from "@playwright/test";
import { palette, THEMES } from "../../src/catalog/themes.ts";
import { folder, start } from "./servidor.ts";

let server: Awaited<ReturnType<typeof start>>, page: Page, more: Record<string, unknown> = {}, runs: ((all: any[]) => any[]) = all => all; const errors: string[] = [];
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/canto-${name}.png` }); };
/** The page asks for the state again by itself. Here, every half second. */
const tell = async (state: Record<string, unknown>, change: typeof runs = all => all) => { more = state; runs = change; for (let i = 0; i < 2; i++) await page.waitForResponse(/\/api\/state$/); await page.waitForTimeout(150); };
const installing = { tool: "agy", key: "gemini", name: "Gemini", kind: "install", state: "failed", step: 2, total: 3, restart: false, detail: "A internet caiu no meio.", at: 5_000, needs: null, queue: [] };
const doing = () => page.locator(".doing");
const measure = () => page.evaluate(() => {
  const main = document.querySelector("main")!, at = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(" "); };
  return { roll: main.scrollHeight, main: at(main), parts: [...main.children, ...main.querySelectorAll(".page > *, .page > * > *, .talk2-write, .talk2-feed")].map(e => `${e.className} ${at(e)}`) };
});
const covered = () => page.evaluate(() => { const d = document.querySelector(".doing")?.getBoundingClientRect(); return d ? [...document.querySelectorAll(".talk2-write, .talk2-top button")].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > d.left && r.left < d.right && r.bottom > d.top && r.top < d.bottom; }).map(e => e.className) : ["sem aviso"]; });

test.beforeAll(async ({ browser }) => {
  server = await start(0, "canto"); await send("settings", { setup: "feita", season: "off", motion: "off", theme: "light" }); const { agents } = await send("state");
  const project = await send("projects", { name: "Loja da Ana", description: "Loja", rootPath: folder("alfa"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] });
  await send("runs", { projectId: project.id, title: "Central de pendências inteligente", objective: "Mostrar tudo.", criteria: "Mostra tudo.", scenario: "success", requireApproval: true, mode: "simulation", pace: "decisao", maxMinutes: null, maxTokens: null, budgetUsd: 0 });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => { const usual = window.setInterval; window.setInterval = ((f: () => void, ms: number, ...rest: []) => usual(f, ms === 5000 ? 500 : ms, ...rest)) as typeof setInterval; });
  await page.route("**/api/state", async r => { try { const real = await r.fetch(), v = await real.json() as any; await r.fulfill({ response: real, json: { ...v, looking: { search: null, proofs: [], queue: [] }, installing: null, ...more, runs: runs(v.runs) } }); } catch { /* the page went on */ } });
  await page.goto(`${server.url}/#/`); await page.locator("main h1").first().waitFor();
});
test.afterAll(async () => { await page?.close(); await server?.close(); expect(errors).toEqual([]); });

for (const [w, h] of [[420, 800], [1093, 614], [1366, 768], [1920, 1080], [2304, 1057]] as const) test(`${w}: nenhuma tela muda de tamanho nem de lugar com o aviso do canto`, async () => {
  test.setTimeout(150_000); await page.setViewportSize({ width: w, height: h });
  for (const route of ["", "conversas", "painel", "projetos", `projetos/${(await send("state")).projects[0].id}`, "execucoes", "execucoes/R-001", "erros", "fluxos", "agentes", "loja", "configuracoes", "configuracoes/ias", "ajuda"]) {
    const there = route === "configuracoes/ias" || route === "configuracoes"; await tell({}); await page.evaluate(r => { location.hash = `#/${r}`; }, route); await page.locator("main h1").first().waitFor(); if (route === "conversas") { await page.locator(".inicio-day").waitFor(); /* Narrow, the list came over the box. */ if (w < 1200) { await page.keyboard.press("Escape"); await expect(page.locator(".inicio-side")).toHaveCount(0); } } await page.waitForTimeout(500);
    const before = await measure(); await tell({ installing: { ...installing, at: Date.now() } }); if (!there) await expect(doing()).toBeVisible(); await page.waitForTimeout(300); expect(await measure(), `${route} com o aviso`).toEqual(before);
    if (route === "conversas") { expect(await covered(), "caixa de escrever").toEqual([]); await photo(`conversas-${w}`); await page.getByLabel("Escreva para a IA").click(); await page.waitForTimeout(200); expect(await covered(), "escrevendo").toEqual([]); expect(await measure()).toEqual(before); await page.getByLabel("Escreva para a IA").blur(); }
    await tell({}); await expect(doing()).toHaveCount(0); expect(await measure(), `${route} depois`).toEqual(before);
  }
});

test("problema parece problema: diz a causa, com o botão que resolve, e se lê bem em claro, escuro e nos temas", async () => {
  await page.setViewportSize({ width: 1366, height: 768 }); await tell({}); await page.evaluate(() => { location.hash = "#/ajuda"; });
  await tell({}, all => all.map(r => ({ ...r, state: "EXECUTING", working: true, waits: null, going: { name: "Planejamento", at: Date.now() - 9000, queued: false, talking: false } }))); await expect(doing()).toContainText("Planejamento");
  const out = (v: any) => v.map((r: any) => ({ ...r, state: "BLOCKED", stopped: "falha", working: false, going: null, waits: "attention", blockedReason: "Planejamento: Falta entrar na conta do Claude Code. Em Configurações, IAs, clique em “Entrar na conta”." }));
  const { real } = await send("state"); await tell({ real: { ...real, ais: real.ais.map((a: any) => a.id === "claude-code" ? { ...a, signedOut: true } : a) } }, out);
  const card = doing().locator("li"); await expect(card).toContainText("Parou: falta entrar na conta do Claude Code."); await expect(card).not.toContainText("resolver um problema"); await expect(card.getByRole("button", { name: /^Entrar na conta/ })).toBeVisible(); await expect(card.getByRole("button", { name: /^Abrir o pedido/ })).toBeVisible();
  // Read in the screen: the colour of the words against what is painted behind them.
  const contrast = () => page.evaluate(() => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!, rgb = (over: string, under = "#fff") => { c.fillStyle = under; c.fillRect(0, 0, 1, 1); c.fillStyle = over; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const light = (v: number[]) => { const [r, g, b] = v.map(x => { const n = x / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }); return .2126 * r! + .7152 * g! + .0722 * b!; }, ratio = (a: string, b: string) => { const [x, y] = [light(rgb(a)), light(rgb(b))].sort((p, q) => q - p); return (x! + .05) / (y! + .05); };
    const li = document.querySelector(".doing li")!, bg = getComputedStyle(li).backgroundColor, sign = getComputedStyle(li.querySelector(".doing-top > .ico")!);
    return { why: ratio(getComputedStyle(li.querySelector(".viv-why")!).color, bg), title: ratio(getComputedStyle(li.querySelector(".doing-top b")!).color, bg), sign: ratio(sign.color, sign.backgroundColor), edge: ratio(getComputedStyle(li).borderTopColor, getComputedStyle(document.body).backgroundColor) };
  });
  for (const [name, body] of [["", null], ...Object.entries(THEMES)] as const) for (const theme of ["light", "dark"] as const) {
    await page.evaluate(([t, vars]) => { const { style, dataset } = document.documentElement; dataset.theme = t; for (const v of [...style].filter(v => v.startsWith("--") && !["--doing", "--menu"].includes(v))) style.removeProperty(v); for (const [k, v] of Object.entries(vars)) style.setProperty(k, v); }, [theme, body ? palette(body[theme], theme === "dark") : {}] as const); await page.waitForTimeout(60);
    const c = await contrast(); for (const [what, least] of [["why", 4.5], ["title", 4.5], ["sign", 3], ["edge", 3]] as const) expect(c[what], `${what}, ${theme} ${name}`).toBeGreaterThanOrEqual(least); if (!name) await photo(`problema-${theme}`);
  }
  await page.evaluate(() => { document.documentElement.removeAttribute("style"); document.documentElement.dataset.theme = "light"; });
  // Signed in again: the same notice goes on with the request.
  await tell({ real: { ...real, ais: real.ais.map((a: any) => ({ ...a, signedOut: false })) } }, out); await expect(card).toContainText("A conta já está conectada."); await expect(card.getByRole("button", { name: /^Continuar o pedido/ })).toBeVisible();
  await page.evaluate(() => { location.hash = "#/conversas"; }); await page.waitForTimeout(1200); await expect(page.getByRole("region", { name: "Precisa de você" })).toContainText("Parou em Planejamento: falta entrar na conta do Claude Code."); await expect(doing(), "o canto não repete").toHaveCount(0); await photo("problema-inicio");
});
