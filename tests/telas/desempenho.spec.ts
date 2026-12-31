import { expect, test } from "@playwright/test";
import { start } from "./servidor.ts";

test("sem a janela em uso, o enfeite para, a tela pergunta menos, e tudo volta com a pessoa", async ({ page }) => {
  test.setTimeout(120_000);
  const server = await start(0, "desempenho");
  try {
    const call = (at: string, body: unknown) => fetch(`${server.url}/api/${at}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) });
    await call("settings", { setup: "feita", season: "off" });
    const theme = await (await call("store/tema-noite-calma/install", {})).json();
    await call("settings", { colours: theme.id });
    let asked = 0; page.on("request", r => { if (r.url().endsWith("/api/state")) asked++; });
    await page.goto(`${server.url}/#/ajuda`);
    await expect(page.locator(".opening")).toHaveCount(0);
    const moving = () => page.evaluate(() => [...[...document.querySelectorAll("canvas[data-moving]")].map(() => "canvas"), ...document.getAnimations().filter(a => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).map(a => { const e = a.effect as KeyframeEffect; return `${(e.target as Element).getAttribute("class")}${e.pseudoElement ?? ""}`; })]);
    await expect.poll(async () => (await moving()).length).toBeGreaterThan(0);
    // With nothing new, what is on the screen is not touched.
    await page.waitForTimeout(6000);
    // The page is told that the window lost the focus, as the system does.
    await page.evaluate(() => dispatchEvent(new Event("blur")));
    await page.waitForTimeout(3000);
    expect((await moving()).length).toBeGreaterThan(0);
    await expect(page.locator("html")).toHaveAttribute("data-away", "", { timeout: 20_000 });
    await expect.poll(moving).toEqual([]);
    asked = 0; await page.waitForTimeout(16_000);
    expect(asked).toBeLessThanOrEqual(1);
    asked = 0; await page.evaluate(() => dispatchEvent(new Event("focus")));
    await expect.poll(() => asked).toBe(1);
    await expect.poll(async () => (await moving()).length).toBeGreaterThan(0);
  } finally { await server.close(); }
});

/** The themes move out of the line that answers to the person. What is counted here is the work of that line, and not the frames of a second: a busy computer changes the frames, and not the work. */
test("com o Natal ligado, nada do enfeite pesa na linha que responde à pessoa, e tudo continua se mexendo", async ({ page }) => {
  test.setTimeout(280_000);
  const server = await start(0, "natal"), send = (at: string, body: unknown) => fetch(`${server.url}/api/${at}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) });
  try {
    await send("settings", { setup: "feita", season: "on", motion: "on" }); await page.setViewportSize({ width: 1920, height: 1080 });
    let day = "2026-12-20"; await page.addInitScript(() => localStorage.setItem("harness-epoca", "x")); await page.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: +new Date(`${day}T12:00:00`) } }); } catch { /* the page closed */ } });
    const cdp = await page.context().newCDPSession(page); await cdp.send("Performance.enable");
    const work = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value])) as Record<string, number>;
    const inside = () => page.evaluate(() => document.getAnimations().filter(a => { const e = (a.effect as KeyframeEffect).target as Element; return a.playState === "running" && a.effect?.getTiming().iterations === Infinity && e.closest("svg") && e.localName !== "svg"; }).length);
    const playing = () => page.locator("canvas[data-moving]").count(), looks = async (part: string) => (await page.screenshot({ clip: (await page.locator(part).first().boundingBox())!, caret: "hide" })).toString("base64");
    for (const [when, route, many] of [["2026-12-20", "", 4], ["2026-12-20", "workflows", 4], ["2026-12-31", "", 4]] as const) {
      day = when; await page.goto(`${server.url}/#/${route}`); await page.reload(); await expect(page.locator(".opening")).toHaveCount(0); await expect.poll(playing).toBe(many); await expect.poll(inside, "nenhuma peça se mexe dentro de um SVG").toBe(0);
      const before = await looks(".side-scene"); await page.waitForTimeout(700); expect(await looks(".side-scene"), "a paisagem se mexe").not.toBe(before);
      const a = await work(); await page.waitForTimeout(4000); const b = await work(); expect(b.RecalcStyleCount! - a.RecalcStyleCount!, `estilo refeito com a tela parada, ${when} ${route}`).toBeLessThan(25);
    }
    // The same way of a step in the board, with the theme and without it: the page does the same work.
    const drag = async (season: string) => {
      day = "2026-12-20"; await send("settings", { season }); await page.goto(`${server.url}/#/workflows`); await page.reload(); const step = page.locator(".fb-step").nth(1); await step.waitFor(); await expect(page.locator(".opening")).toHaveCount(0); await expect.poll(playing).toBe(season === "on" ? 4 : 0); await page.waitForTimeout(800);
      const box = (await step.boundingBox())!, x = box.x + box.width * .3, y = box.y + box.height * .3; await page.mouse.move(x, y); await page.mouse.down(); const a = await work(); for (let i = 1; i <= 40; i++) await page.mouse.move(x + Math.sin(i / 8) * 90, y + i * 2); const b = await work(); if (season === "on") expect(await playing(), "o enfeite continua ligado ao arrastar").toBe(4); await page.keyboard.press("Escape"); await page.mouse.up();
      return b.RecalcStyleDuration! - a.RecalcStyleDuration! + b.LayoutDuration! - a.LayoutDuration! + b.ScriptDuration! - a.ScriptDuration!;
    };
    const plain: number[] = [], dressed: number[] = []; for (let i = 0; i < 3; i++) { plain.push(await drag("off")); dressed.push(await drag("on")); }
    console.log(`arrastar uma etapa: sem tema ${plain.map(s => Math.round(s * 1000)).join(", ")} ms; com o Natal ${dressed.map(s => Math.round(s * 1000)).join(", ")} ms`);
    expect(Math.min(...dressed)).toBeLessThan(Math.min(...plain) * 1.6 + .05);
    // Nobody sees what is behind a box or behind the board in the whole screen.
    await page.getByRole("button", { name: "Tela cheia" }).click(); await expect.poll(playing).toBe(0); await page.getByRole("button", { name: "Sair da tela cheia" }).click(); await expect.poll(playing).toBe(4);
  } finally { await server.close(); }
});

test("o clique no menu responde antes da tela, a página cabe na janela, e o estado só viaja quando muda", async ({ page }) => {
  test.setTimeout(200_000);
  const server = await start(0, "clique", false), send = (at: string, body: unknown) => fetch(`${server.url}/api/${at}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) });
  try {
    await send("settings", { setup: "feita", season: "off", theme: "light" }); await page.setViewportSize({ width: 1366, height: 768 });
    const answers: number[] = []; page.on("response", r => { if (r.url().endsWith("/api/state")) answers.push(r.status()); });
    await page.goto(`${server.url}/#/painel`); await expect(page.locator(".opening")).toHaveCount(0); await page.locator("main h1").first().waitFor();
    // In the first picture after the click the menu already shows the new place, and the old screen is still there: the screen comes after.
    for (const [name, route] of [["Loja", "loja"], ["Pedidos", "execucoes"], ["Estúdio", "workflows"], ["Projetos", "projetos"], ["Painel", "painel"]] as const) {
      const lit = await page.evaluate(route => new Promise<readonly [boolean, number]>(done => { const link = document.querySelector<HTMLElement>(`.mold-list a[href="#/${route}"]`)!, watch = new MutationObserver(() => { if (link.getAttribute("aria-current")) { watch.disconnect(); done([!!document.querySelector(".mold-coming"), document.querySelectorAll("main .page").length]); } }); watch.observe(link, { attributes: true }); link.click(); }), route);
      expect(lit, name).toEqual([true, 1]); await expect(page.locator(".mold-coming")).toHaveCount(0); await expect(page.locator(".mold-list a[aria-current]")).toHaveCount(1);
      expect(await page.evaluate(() => { scrollTo(0, 9); return [scrollY, document.documentElement.scrollHeight - innerHeight]; }), `${name} não rola a janela`).toEqual([0, 0]);
    }
    // With nothing new, only the hour comes.
    await page.waitForTimeout(3000); answers.length = 0; await page.waitForTimeout(11_000); expect(answers.length).toBeGreaterThan(0); expect(answers.filter(s => s !== 304)).toEqual([]);
    // What changed elsewhere shows up in the next question, and what the person changes, at once.
    await send("settings", { theme: "dark" }); await expect(page.locator("html")).toHaveAttribute("data-theme", "dark", { timeout: 9000 }); expect(answers).toContain(200);
    await page.goto(`${server.url}/#/configuracoes/aparencia`); await page.getByRole("radio", { name: /^Claro/ }).first().click(); await expect(page.locator("html")).toHaveAttribute("data-theme", "light", { timeout: 2500 });
  } finally { await server.close(); }
});
