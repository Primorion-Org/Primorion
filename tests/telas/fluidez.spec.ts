/** How smooth the board is on a slow computer: a large flow, the Christmas theme on, a very wide window and the processor held back, as in the machine of who uses it.
 * The limits that do not depend on the clock are exact: while something is dragged React draws nothing again, nothing is saved or checked, and only what moves is touched.
 * The limit of processor time has room, because the machine of the tests varies, and it is only looked at without the imitated slowness.
 * `HARNESS_LENTO=4` holds the processor back, `HARNESS_SO_MEDIR=1` only measures, `HARNESS_FLUIDEZ=arquivo.json` keeps the numbers, `HARNESS_EPOCA=off` takes the theme out. */
import { writeFileSync } from "node:fs";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { start } from "./servidor.ts";
import { largeFlow } from "./fluxo-grande.ts";

const SLOW = Number(process.env.HARNESS_LENTO ?? 1), TURNS = Number(process.env.HARNESS_VOLTAS ?? 90), keepIn = process.env.HARNESS_FLUIDEZ, photos = process.env.HARNESS_FOTOS;
const saved: string[] = [];
type Numbers = { /** Processor time of the page itself, without the slowness that is imitated and without what else the machine is doing: the measure that can be compared. */ cpu: number; cpuPorQuadro: number; durou: number; quadros: number; mediana: number; p95: number; pior: number; acimaDe20: number; longas: number; maisLonga: number; react: number; mexidos: number; mudancasPorQuadro: number; pedidos: number; script: number; estilo: number; layout: number };
/** Runs a gesture and says how each drawing of the screen went. */
async function measure(page: Page, cdp: CDPSession, gesture: () => Promise<void>, steps = TURNS): Promise<Numbers> {
  const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value])) as Record<string, number>;
  let asked = 0; const count = (r: { url(): string }) => { if (/\/api\/(?!events)/.test(r.url())) asked++; if (/workflows\/(drafts|check)/.test(r.url())) saved.push(r.url().split("/api/")[1]!); }; page.on("request", count);
  await page.evaluate(() => { const w = window as unknown as { fl: { frames: number[]; long: number[]; on: boolean; touched: Set<Node>; watch: MutationObserver; tasks: PerformanceObserver; commits0: number } }; const fl = w.fl = { changes: 0, frames: [] as number[], long: [] as number[], on: true, touched: new Set<Node>(), watch: new MutationObserver(all => { fl.changes += all.length; for (const m of all) fl.touched.add(m.target); }), tasks: new PerformanceObserver(l => { for (const e of l.getEntries()) fl.long.push(e.duration); }), commits0: (window as unknown as { commits: number }).commits };
    fl.watch.observe(document.querySelector(".fb")!, { subtree: true, attributes: true, childList: true, characterData: true }); fl.tasks.observe({ entryTypes: ["longtask"] }); let last = 0; const tick = (t: number) => { if (!fl.on) return; if (last) fl.frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const before = await metric(), began = Date.now(); await gesture(); const after = await metric(), took = Date.now() - began; page.off("request", count);
  const got = await page.evaluate(() => { const w = window as unknown as { fl: { frames: number[]; long: number[]; on: boolean; touched: Set<Node>; watch: MutationObserver; tasks: PerformanceObserver; commits0: number }; commits: number }, fl = w.fl; fl.on = false; fl.watch.disconnect(); fl.tasks.disconnect(); return { frames: fl.frames, long: fl.long, react: w.commits - fl.commits0, touched: fl.touched.size, changes: (fl as unknown as { changes: number }).changes }; });
  const f = [...got.frames].sort((a, b) => a - b), at = (q: number) => Math.round((f[Math.min(f.length - 1, Math.floor(f.length * q))] ?? 0) * 10) / 10, ms = (k: string) => Math.round((after[k]! - before[k]!) * 1000);
  const cpu = ms("ThreadTime"); return { cpu, cpuPorQuadro: Math.round(cpu / steps * 100) / 100, durou: took, quadros: f.length, mediana: at(.5), p95: at(.95), pior: at(1), acimaDe20: f.filter(x => x > 20).length, longas: got.long.length, maisLonga: Math.round(Math.max(0, ...got.long)), react: got.react, mexidos: got.touched, mudancasPorQuadro: Math.round(got.changes / steps * 10) / 10, pedidos: asked, script: ms("ScriptDuration"), estilo: ms("RecalcStyleDuration"), layout: ms("LayoutDuration") };
}

test(`o board é fluido em 2560x1080, no Natal, com 30 etapas e 45 setas${SLOW > 1 ? `, com a máquina ${SLOW} vezes mais lenta` : ""}`, async ({ browser }) => {
  test.setTimeout(560_000); const server = await start(0, "fluidez"), page = await browser.newPage({ viewport: { width: 2560, height: 1080 } }), problems: string[] = []; page.on("pageerror", e => problems.push(e.message));
  const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<{ id: string }>;
  try {
    await call("settings", { season: process.env.HARNESS_EPOCA ?? "on", setup: "feita", theme: "dark" }); const kept = await call("workflows/drafts", { id: null, base: 0, body: largeFlow() });
    // React tells each time it draws, also in the program as it is shipped.
    await page.addInitScript(() => { const w = window as unknown as { commits: number; __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown }; w.commits = 0; w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberRoot: () => { w.commits++; }, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {}, checkDCE: () => {} }; });
    await page.goto(`${server.url}/#/workflows/${kept.id}`); await page.locator(".fb-step").nth(29).waitFor(); await expect(page.locator("path.fb-hit")).toHaveCount(45); await page.waitForTimeout(1500);
    if (process.env.HARNESS_EPOCA !== "off") expect(await page.evaluate(() => document.querySelectorAll("canvas[data-moving]").length), "o tema de Natal está ligado e se mexe").toBeGreaterThan(0);
    const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable"); await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOW });
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!, mid = async (sel: string) => { const b = await box(sel); return [b.x + b.width * .3, b.y + b.height * .3] as const; };
    /** The hand moves once for each drawing of the screen, as a mouse does. */
    const sweep = async (from: readonly [number, number], turns = TURNS, far = 260) => { for (let i = 1; i <= turns; i++) { const a = i / turns * Math.PI * 2; await page.mouse.move(from[0] + Math.sin(a) * far, from[1] + Math.sin(a * 2) * far * .5); await page.waitForTimeout(8); } };
    const out: Record<string, Numbers> = new Proxy({}, { set: (all, name, n) => { Reflect.set(all, name, n); console.log(`FLUIDEZ ${SLOW}x ${String(name)} ${JSON.stringify(n)}`); if (keepIn) writeFileSync(keepIn, JSON.stringify({ lento: SLOW, ...all }, null, 1)); return true; } });
    // Nothing happens: what the theme of Christmas costs by itself, to compare.
    out.parado = await measure(page, cdp, () => page.waitForTimeout(TURNS * 1000 / 60), TURNS);
    // One step, in the middle of the flow, with six lines.
    const one = await mid("[data-step='e-15']"); await page.mouse.move(...one); await page.mouse.down(); await page.mouse.move(one[0] + 8, one[1] + 8); out.arrastarUma = await measure(page, cdp, () => sweep(one)); await page.mouse.up(); await page.waitForTimeout(1500);
    if (photos) await page.screenshot({ path: `${photos}/fluidez-depois-de-arrastar.png` });
    // Ten at once.
    await page.locator(".fb-canvas").focus(); for (const id of [8, 9, 10, 14, 15, 16, 20, 21, 22, 27]) await page.locator(`[data-step='e-${id}'] .fb-open`).click({ modifiers: ["Shift"], position: { x: 20, y: 12 } });
    const many = await mid("[data-step='e-15']"); await page.mouse.move(...many); await page.mouse.down(); await page.mouse.move(many[0] + 8, many[1] + 8); out.arrastarDez = await measure(page, cdp, () => sweep(many)); await page.mouse.up(); await page.waitForTimeout(1500);
    // The whole drawing, by the background.
    const b = await box(".fb-canvas"), bg = [b.x + b.width - 60, b.y + b.height - 60] as const; await page.keyboard.press("Escape"); await page.mouse.move(...bg); await page.mouse.down(); await page.mouse.move(bg[0] - 8, bg[1] - 8); out.moverQuadro = await measure(page, cdp, () => sweep([bg[0] - 300, bg[1] - 200], TURNS, 200)); await page.mouse.up(); await page.waitForTimeout(800);
    // Nearer and farther, with Ctrl and the wheel.
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.keyboard.down("Control"); out.zoom = await measure(page, cdp, async () => { for (let i = 0; i < TURNS; i++) { await page.mouse.wheel(0, i % 30 < 15 ? -40 : 40); await page.waitForTimeout(8); } }); await page.keyboard.up("Control"); await page.waitForTimeout(800);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    expect(problems).toEqual([]);
    if (process.env.HARNESS_SO_MEDIR) return;
    const most: Record<string, readonly [react: number, cpu: number, changes: number]> = { parado: [1, 6, 1], arrastarUma: [2, 30, 60], arrastarDez: [2, 40, 160], moverQuadro: [2, 18, 6], zoom: [14, 45, 40] };
    for (const [name, n] of Object.entries(out)) {
      const [react, cpu, changes] = most[name]!;
      // While the hand moves React draws nothing, nothing is sent to be kept or checked, and only what moves is touched.
      expect(n.react, `${name}: redesenhos do React`).toBeLessThanOrEqual(react); expect(saved, `${name}: nada é guardado nem conferido no meio do gesto`).toEqual([]);
      expect(n.mudancasPorQuadro, `${name}: mudanças na tela por movimento`).toBeLessThanOrEqual(changes);
      // The time of the processor only says something without the slowness that is imitated. With room, because the machine of the tests varies.
      if (SLOW === 1) expect(n.cpuPorQuadro, `${name}: milissegundos de processador por movimento`).toBeLessThanOrEqual(cpu);
    }
  } finally { await server.close(); }
});
