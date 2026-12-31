/** The closed menu: one character of the theme over the Loja, in every theme, gone where it does not fit or where the person hid it. */
import { expect, test, type Page } from "@playwright/test";
import { THEMES } from "../../src/catalog/themes.ts";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page, errors: string[] = [], day = "";
const FOTOS = process.env.HARNESS_FOTOS, send = async (path: string, body: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
const one = () => page.locator(".mold-menu .bon-one"), open = async (route = "painel") => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); await expect(page.locator(".opening")).toHaveCount(0); };
const photo = async (name: string) => { if (FOTOS) { await page.waitForTimeout(300); await page.screenshot({ path: `${FOTOS}/bon-${name}.png` }); } }, wear = async (body: object) => { const { id } = await send("themes", { id: null, body }); await send("settings", { colours: id }); return id as string; };
/** It is whole inside the menu, and does not touch the list nor the Loja. */
const fits = async () => { const [b, m, l, s] = await Promise.all([one().locator("svg"), page.locator(".mold-menu"), page.locator(".mold-list"), page.locator(".mold-foot")].map(e => e.boundingBox())); expect(b!.x).toBeGreaterThanOrEqual(m!.x - 3); expect(b!.x + b!.width).toBeLessThanOrEqual(m!.x + m!.width + 3); expect(b!.y).toBeGreaterThanOrEqual(l!.y + l!.height); expect(b!.y + b!.height).toBeLessThanOrEqual(s!.y); };
test.beforeAll(async ({ browser }) => {
  server = await start(0, "bonequinhos"); page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await send("settings", { setup: "feita", season: "off", theme: "light" });
  await page.addInitScript(() => { localStorage.setItem("primorion-menu", "recolhido"); localStorage.setItem("harness-epoca", "x"); }); await page.route("**/api/state", async route => { try { const r = await route.fetch(), s = await r.json(); await route.fulfill({ response: r, json: day ? { ...s, now: +new Date(day), settings: { ...s.settings, season: "on" } } : s }); } catch { /* the page closed */ } });
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("em todo tema da Loja e de época fica um só, inteiro dentro do menu, e o menu aberto volta com a paisagem", async () => {
  await open(); await expect(one()).toHaveCount(0);
  for (const [id, body] of Object.entries(THEMES)) { await wear(body); await open(); await expect(one()).toHaveCount(1); await expect(one().locator("svg")).toHaveCount(1); await fits(); for (const theme of ["light", "dark"]) { await send("settings", { theme }); await open(); await photo(`${id}-${theme === "light" ? "claro" : "escuro"}`); } await send("settings", { theme: "light" }); }
  for (const [id, at] of [["natal", "2026-12-25T12:00"], ["ano-novo", "2027-01-01T12:00"]] as const) { day = at; for (const theme of ["light", "dark"]) { await send("settings", { theme }); await open(); await expect(one()).toHaveCount(1); await fits(); await photo(`${id}-${theme === "light" ? "claro" : "escuro"}`); } } await send("settings", { theme: "light" });
  await expect(one().locator(".estrela")).toHaveCount(1); await page.getByRole("button", { name: "Abrir o menu" }).click(); await expect(one()).toHaveCount(0); await expect(page.locator(".mold-menu .side-scene")).toHaveCount(1); await page.getByRole("button", { name: "Recolher o menu" }).click(); await expect(one()).toHaveCount(1); day = "";
});
test("tema antigo usa o da paisagem; “Nenhum” tira; a paisagem escondida ou parada vale para ele também", async () => {
  const { wear: _, ...plain } = THEMES.fada, moving = () => one().locator("> div").evaluate(e => getComputedStyle(e).animationName);
  await wear({ ...plain, name: "Antigo", wear: { side: { piece: "castelo", colour: "#a03050", still: false, much: 2, pace: 2 } } }); await open(); await expect(one()).toHaveCount(1); expect(await moving()).toBe("bon-hop"); expect(await one().locator("svg .t").first().evaluate(e => getComputedStyle(e).getPropertyValue("--t"))).toContain("#a03050");
  expect(await one().evaluate(e => e.getAnimations({ subtree: true }).length), "só a caixa se mexe").toBe(1);
  await send("settings", { place: { id: "side", show: "still" } }); await open(); expect(await moving()).toBe("none"); await send("settings", { place: { id: "side", show: "on" }, }); await send("settings", { motion: "off" }); await open(); expect(await one().evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0); await send("settings", { motion: "on" });
  await send("settings", { place: { id: "side", show: "off" } }); await open(); await expect(one()).toHaveCount(0); day = "2026-12-25T12:00"; await open(); await expect(one()).toHaveCount(0); day = ""; await send("settings", { place: { id: "side", show: "on" } }); await open(); await expect(one()).toHaveCount(1);
  await wear({ ...plain, name: "Sem ninguém", wear: { side: { piece: "castelo" }, mini: { piece: "nenhum" } } }); await open(); await expect(one()).toHaveCount(0);
});
test("janela baixa: some, em vez de cobrir os itens, e volta quando cabe", async () => {
  await wear({ ...THEMES["mar-profundo"], name: "Mar baixo" }); await open(); await expect(one()).toHaveCount(1);
  let was = -1; for (const height of [900, 768, 700, 640, 600, 560, 500, 440]) { await page.setViewportSize({ width: 1366, height }); await page.waitForTimeout(150); const n = await one().count(); if (n) await fits(); if (was === 0) expect(n, `${height}`).toBe(0); was = n; if ([600, 440].includes(height)) await photo(`baixa-${height}`); } expect(was).toBe(0);
  await page.setViewportSize({ width: 1366, height: 768 }); await expect(one()).toHaveCount(1); await page.setViewportSize({ width: 1093, height: 768 }); await expect(one()).toHaveCount(1); await page.getByRole("button", { name: "Abrir o menu" }).click(); await expect(one()).toHaveCount(0); await page.keyboard.press("Escape"); await expect(one()).toHaveCount(1); await page.setViewportSize({ width: 390, height: 800 }); await expect(one()).toBeHidden(); await page.setViewportSize({ width: 1366, height: 768 });
});
test("Criar tema: escolher quem fica, ou ninguém, ver na prévia, salvar, exportar e abrir de novo", async () => {
  await send("settings", { colours: "" }); await open("loja/criar-tema"); const tab = page.getByRole("tab", { name: /^Menu recolhido/ }), big = page.locator(".sample.large"), picks = page.getByRole("group", { name: "Menu recolhido", exact: true });
  await expect(tab).toContainText("Nada"); await page.getByRole("tab", { name: /^Paisagem do menu/ }).click(); await page.getByRole("button", { name: "Fundo do mar" }).click(); await expect(tab).toContainText("O da paisagem"); await expect(big.locator(".side-scene")).toHaveCount(1);
  await tab.click(); await expect(big.locator(".bon-one")).toHaveCount(1); await expect(big.locator(".side-scene")).toHaveCount(0); await expect(page.locator(".wear-fine")).toContainText("Peixinho, o da paisagem"); for (const g of await page.locator(".wear-groups details").all()) if (await g.getAttribute("open") === null) await g.locator("summary").click(); await photo("criar-tema");
  if (FOTOS) { await page.locator(".wear-row").screenshot({ path: `${FOTOS}/bon-escolha.png` }); }
  await picks.getByRole("button", { name: "Nenhum" }).click(); await expect(big.locator(".bon-one")).toHaveCount(0); await picks.getByRole("button", { name: "Robô" }).click(); await expect(big.locator(".robot")).toHaveCount(1); await expect(tab).toContainText("Robô"); await page.getByRole("button", { name: "Menu aberto" }).click(); await expect(big.locator(".bon-one")).toHaveCount(0);
  await page.getByLabel("Nome do tema").fill("Mar de robôs"); await page.getByRole("button", { name: "Salvar e usar" }).click(); await page.waitForURL(/meus-itens$/); await expect(one().locator(".robot")).toHaveCount(1);
  const saved = JSON.parse((await send("settings", { season: "off" })).themes).find((t: any) => t.body.name === "Mar de robôs"), file = await (await fetch(`${server.url}/api/items/theme/${saved.id}`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any; expect(JSON.stringify(file)).toContain("robo");
  await page.getByRole("button", { name: "Editar" }).last().or(page.getByRole("link", { name: "Editar" }).last()).first().waitFor({ timeout: 3000 }).catch(() => {}); await page.goto(`${server.url}/#/loja/editar-${saved.id}`); await expect(page.getByRole("tab", { name: /^Menu recolhido/ })).toContainText("Robô");
});
test("na Loja, a página do tema mostra os dois menus e diz quem fica", async () => {
  await page.goto(`${server.url}/#/loja/tema-bicharada`); const box = page.getByRole("dialog"); await expect(box).toContainText("Nuvenzinha"); await expect(box).toContainText("No menu recolhido"); await box.getByRole("button", { name: "Recolhido" }).click(); await expect(box.locator(".sample.large .critter").first()).toBeVisible(); await photo("loja");
});
