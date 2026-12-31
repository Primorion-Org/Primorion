/** The frame of every screen: the menu, the search, the top, and what the person can do with each one, with the mouse and with the keyboard. */
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page, first = "", errors: string[] = [];
const send = async (path: string, body: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
const open = async (route: string, on = page) => { await on.goto(`${server.url}/#/${route}`); await on.reload(); await on.locator("main h1").first().waitFor(); await expect(on.locator(".opening")).toHaveCount(0); };
const photo = async (name: string, on = page) => { if (process.env.HARNESS_FOTOS) { await on.waitForTimeout(350); await on.screenshot({ path: `${process.env.HARNESS_FOTOS}/moldura-${name}.png` }); } };
const menu = () => page.locator(".mold-menu"), item = (name: string | RegExp) => menu().getByRole("link", { name }), wide = async () => Math.round((await menu().boundingBox())?.width ?? 0);
const recent = () => page.getByRole("group", { name: "Projetos recentes" }), parts = () => page.getByRole("group", { name: "Partes da Biblioteca" }), lit = () => page.getByRole("navigation", { name: "Principal" }).locator("[aria-current=page]");
const ask = async (words: string) => { await page.keyboard.press("Control+k"); const field = page.getByLabel("Buscar no Primorion"); await expect(field).toBeFocused(); await field.fill(words); return page.getByRole("option"); };
/** What the server would say with an AI working and with a step that failed. */
const busy = async (on: Page, working = 1) => on.route("**/api/state", async route => { try { const r = await route.fetch(), s = await r.json(); await route.fulfill({ response: r, json: { ...s, runs: [...Array.from({ length: s.settings.paused ? 0 : working }, (_, n) => ({ ...s.runs[0], id: `R-9${n}`, title: `Etiqueta de preço ${n}`, state: "EXECUTING", waits: null, working: true, nodeName: "Programar", step: [2, 5], going: { name: "Programar", at: Date.now(), queued: false, talking: false } })), ...s.runs.map((x: any, n: number) => n === 1 ? { ...x, waits: "attention", stopped: "falha", state: "BLOCKED" } : x)] } }); } catch { /* closed */ } });

test.beforeAll(async ({ browser }) => {
  server = await start(0, "moldura"); page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.on("pageerror", e => errors.push(e.message));
  await send("settings", { setup: "feita", season: "off", motion: "off" });
  for (const name of ["Mercadinho", "Clínica Vida", "Controle de Obras", "Site da Marina", "Um projeto com o nome comprido demais para caber em qualquer menu"]) { const p = await send("projects", { name, description: "", workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, checks: [], mainKind: "completo", parts: [], rootPath: "" }); first ||= p.id;
    for (const title of ["Tela de vendas", "Etiqueta"].slice(0, name === "Mercadinho" ? 2 : 1)) await send("runs", { projectId: p.id, title, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true }); }
  await page.goto(server.url); await page.evaluate(() => { localStorage.setItem("harness-epoca", "x"); sessionStorage.setItem("harness-epoca", "x"); });
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("menu: os grupos, a ordem, os recentes com a situação dita em palavras, e um aceso por vez", async () => {
  await open("painel"); await expect(menu().locator(".mold-group > .mold-link > span, .mold-row > .mold-link > span, .mold-title > span")).toHaveText(["Início", "Painel", "Trabalho", "Projetos", "Pedidos", "Erros e aprendizado", "Criar", "Estúdio", "Biblioteca", "Loja"]); await expect(menu().locator(".mold-group:last-child > .mold-link")).toContainText("Loja");
  await expect(recent().getByRole("link")).toHaveCount(4); await expect(recent().getByRole("link").first()).toHaveText(/, Espera você$/); await photo("menu");
  await recent().getByRole("link").nth(1).click(); await expect(lit()).toHaveCount(1); await expect(lit()).toContainText("Site da Marina");
  // An older one is not in the list, so its place is Projetos.
  await open(`projetos/${first}`); await expect(lit()).toHaveText("Projetos"); expect(await menu().evaluate(m => [...m.querySelectorAll("*")].filter(e => e.getBoundingClientRect().right > m.getBoundingClientRect().right).length)).toBe(0);
  const fold = page.getByRole("button", { name: "Projetos recentes no menu" }); await fold.click(); await expect(recent()).toHaveCount(0); await page.reload(); await expect(fold).toHaveAttribute("aria-expanded", "false"); await fold.click(); await expect(recent()).toBeVisible();
  await send("incidents", { title: "Botão sem ação", detail: "Nada acontece.", projectId: "", severity: "medium" }); await open("erros"); await expect(lit()).toHaveText(/Erros e aprendizado\s*1/); await expect(lit().getByTitle("1 erro aberto")).toBeVisible();
});
test("um grupo aberto por vez: a seta da Biblioteca abre as partes em qualquer tela, e nada é cortado em 768", async () => {
  await open("painel"); const door = page.getByRole("button", { name: "Partes da Biblioteca no menu" }), whole = () => menu().locator(".mold-list").evaluate(l => l.scrollHeight - l.clientHeight);
  expect(await whole()).toBe(0); await door.click(); await expect(page).toHaveURL(/painel$/); await expect(parts().getByRole("link")).toHaveText(["Fluxos", "Agentes", "Skills", "MCPs"]); await expect(recent()).toHaveCount(0); expect(await whole()).toBe(0); await photo("estudio");
  await page.getByRole("button", { name: "Projetos recentes no menu" }).click(); await expect(parts()).toHaveCount(0); await expect(recent()).toBeVisible();
  await item("Estúdio").click(); await expect(parts()).toHaveCount(0); await expect(lit()).toHaveText("Estúdio"); await item("Biblioteca").click(); await expect(parts()).toBeVisible(); await expect(lit()).toHaveText("Fluxos"); await parts().getByRole("link", { name: "Skills" }).click(); await expect(lit()).toHaveText("Skills"); await door.click(); await expect(parts()).toHaveCount(0); await expect(lit()).toHaveText("Biblioteca");
  await item(/^Loja/).click(); await expect(recent()).toBeVisible(); await expect(lit()).toHaveText("Loja");
});
test("recolher: pelo botão ao lado de Buscar e por Ctrl B, fica guardado, e cada desenho diz o que é", async () => {
  await open("projetos"); expect(await wide()).toBe(240); const top = async () => (await page.locator(".page-head").boundingBox())!.y, was = await top();
  await page.keyboard.press("Control+b"); expect(await wide()).toBe(60); expect(await top()).toBe(was); await page.reload(); await expect(page.getByRole("button", { name: "Abrir o menu" })).toBeVisible(); expect(await wide()).toBe(60); await photo("recolhido");
  for (const name of ["Início", "Painel", "Projetos", "Estúdio", "Biblioteca", "Loja"]) await expect(menu().getByRole("link", { name, exact: true })).toHaveAttribute("title", name); await expect(item("Pedidos, 6 esperando você")).toHaveAttribute("title", "Pedidos: 6 esperando você");
  const foot = page.getByRole("button", { name: "Configurações, diagnóstico, ajuda e novidades" }); await expect(foot).toHaveAttribute("title", /^Mais opções\. Versão /); await foot.click(); await expect(page.locator("#menu-do-programa").getByRole("link", { name: "Ajuda" })).toBeInViewport({ ratio: 1 }); await photo("recolhido-mais"); await page.keyboard.press("Escape");
  // Always at sight, beside the search, and the keyboard uses it too.
  const handle = page.locator(".mold-handle"), near = async () => { const b = (await handle.boundingBox())!, f = (await page.locator(".mold-find").boundingBox())!; return [Math.round(b.x - f.x - f.width), Math.round(b.y - f.y)]; };
  expect(await near()).toEqual([-40, 40]); await expect(handle).toHaveAttribute("aria-expanded", "false"); await expect(handle).toHaveAccessibleName("Abrir o menu"); await handle.focus(); await page.keyboard.press("Enter"); expect(await wide()).toBe(240); expect(await near()).toEqual([4, 0]); await expect(handle).toHaveAttribute("aria-expanded", "true"); await expect(handle).toHaveAccessibleName("Recolher o menu");
  await page.mouse.move(900, 600); await expect(handle).toBeVisible(); await expect(handle).toHaveCSS("opacity", "1"); await photo("alcinha"); await expect(page.getByRole("button", { name: "Recolher o menu" })).toHaveCount(1);
});
test("janela estreita: começa recolhido, abre por cima sem empurrar a tela, e sai sozinho", async () => {
  await page.setViewportSize({ width: 1093, height: 614 }); await open("projetos"); expect(await wide()).toBe(60); const x = async () => (await page.locator("main").boundingBox())!.x, was = await x(); await photo("1093");
  await page.getByRole("button", { name: "Abrir o menu" }).click(); expect(await wide()).toBe(240); expect(await x()).toBe(was); await expect(item("Estúdio")).toBeInViewport({ ratio: 1 }); expect(await menu().locator(".mold-list").evaluate(l => l.scrollHeight - l.clientHeight)).toBe(0); await photo("1093-por-cima"); await page.keyboard.press("Escape"); expect(await wide()).toBe(60);
  await page.keyboard.press("Control+b"); await page.locator("main").click({ position: { x: 900, y: 500 } }); expect(await wide()).toBe(60); await page.keyboard.press("Control+b"); await item(/^Pedidos/).click(); await expect(page).toHaveURL(/execucoes$/); expect(await wide()).toBe(60);
  await page.setViewportSize({ width: 390, height: 800 }); await expect(menu()).toBeHidden(); await expect(page.locator(".mold-handle")).toBeHidden(); await page.getByRole("button", { name: "Abrir o menu" }).click(); await expect(item("Loja")).toBeInViewport(); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); await photo("390"); await page.keyboard.press("Escape");
  // The choice of the wide window is still the one of before.
  await page.setViewportSize({ width: 1366, height: 768 }); await expect.poll(wide).toBe(240);
});
test("buscar: por Ctrl K e pelo menu, com os nomes de antes, pelo teclado, e Esc volta para onde estava", async () => {
  await open("painel");
  for (const word of ["erros", "aprendizado"]) { await expect((await ask(word)).filter({ hasText: "Erros e aprendizado" }).first()).toBeVisible(); await page.keyboard.press("Escape"); }
  for (const word of ["execução", "execucoes", "execuções"]) { await expect((await ask(word)).filter({ has: page.getByText("Pedidos", { exact: true }) }), word).toBeVisible(); await page.keyboard.press("Escape"); }
  for (const word of ["nova funcionalidade", "nova execução", "feature", "módulo"]) { await expect((await ask(word)).first(), word).toContainText("Novo pedido"); await page.keyboard.press("Escape"); }
  const found = await ask("merc"); await expect(page.getByRole("group", { name: "Projetos", exact: true })).toContainText("Mercadinho"); await expect(page.getByRole("group", { name: "Pedidos" })).toContainText("Tela de vendas"); await expect(found.first()).toHaveAttribute("aria-selected", "true"); await photo("busca");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await expect(page).toHaveURL(/execucoes\/R-/); await expect(page.locator(".busca-box")).toHaveCount(0);
  const door = menu().getByRole("button", { name: "Buscar" }); await door.click(); await expect(page.getByLabel("Buscar no Primorion")).toBeFocused(); await photo("busca-vazia"); await page.keyboard.press("Escape"); await expect(door).toBeFocused();
  await ask("zzzz"); await expect(page.getByText("Nada encontrado com “zzzz”")).toBeVisible(); await page.mouse.click(200, 740); await expect(page.locator(".busca-box")).toHaveCount(0);
  // Under an open box, nothing opens.
  await open("projetos/novo"); await page.keyboard.press("Control+k"); await page.keyboard.press("Control+b"); await expect(page.locator(".busca-box")).toHaveCount(0); expect(await wide()).toBe(240);
});
test("trabalhando: o número certo, a lista do canto e o Parar que pergunta", async ({ browser }) => {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } }); await busy(p, 5); await open("projetos", p); const bar = p.getByRole("banner"), doing = p.getByRole("region", { name: "O que está rodando" });
  await expect(bar.getByRole("button", { name: "5 trabalhando" })).toBeVisible(); await expect(p.locator(".mold-menu").getByTitle("Deu problema")).toHaveCount(1); await photo("trabalhando", p);
  await doing.getByRole("button", { name: "Recolher os avisos" }).first().click(); await expect(doing.getByRole("listitem")).toHaveCount(0); await bar.getByRole("button", { name: "5 trabalhando" }).click(); await expect(doing.getByRole("listitem")).toHaveCount(5);
  await bar.getByRole("button", { name: "Parar os agentes" }).click(); await expect(p.getByRole("dialog")).toContainText("Parar os agentes agora?"); await p.close();
  await open("projetos"); await expect(page.locator(".mold-busy")).toHaveCount(0);
});
test("sem nenhuma IA: o lembrete fica no menu, menos no Início, e vira um ponto no menu recolhido", async () => {
  await open("projetos"); const remind = menu().getByText("Falta ativar uma IA"); await expect(remind).toBeVisible(); await expect(menu().getByRole("link", { name: "Escolher a minha IA" })).toHaveAttribute("href", "#/comecar/ia");
  await page.keyboard.press("Control+b"); await expect(remind).toHaveCount(0); await expect(menu().getByTitle("Falta ativar uma IA")).toBeVisible(); await page.keyboard.press("Control+b"); await open(""); await expect(remind).toHaveCount(0);
});
test("Loja: diz quantos itens chegaram desde a última visita, e só até a pessoa entrar", async () => {
  await open("painel"); await expect(item("Loja")).toHaveText("Loja"); await page.evaluate(() => { const k = "primorion-loja-vista"; localStorage.setItem(k, localStorage.getItem(k)!.split(" ").slice(3).join(" ")); }); await page.reload(); await expect(item(/^Loja/)).toContainText("3 novos"); await photo("loja-novos");
  await item(/^Loja/).click(); await expect(item(/^Loja/)).toHaveText("Loja"); await open("painel"); await expect(item(/^Loja/)).toHaveText("Loja");
});
test("temas e épocas vestem a moldura nova, no claro e no escuro", async ({ browser }) => {
  test.setTimeout(150_000);
  await send("settings", { season: "on" });
  for (const [name, date, hat] of [["natal", "2026-12-25", ".santa-hat"], ["ano-novo", "2026-12-31", ".party-hat"]] as const) for (const theme of ["light", "dark"]) {
    await send("settings", { theme }); const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await p.route("**/api/state", async route => { try { const r = await route.fetch(), s = await r.json(); await route.fulfill({ response: r, json: { ...s, now: new Date(`${date}T12:00:00`).getTime() } }); } catch { /* closed */ } });
    await open("projetos", p); const at = (await p.locator(`.mold-brand ${hat}`).boundingBox())!; expect(at.y).toBeGreaterThanOrEqual(0); expect(at.x + at.width).toBeLessThan(68); await expect(p.locator(".mold-menu .lights")).toBeVisible();
    await photo(`${name}-${theme}`, p); await p.close();
  }
  await send("settings", { season: "off", theme: "light" });
  for (const id of ["tema-noite-calma", "tema-fada"]) { const t = await send(`store/${id}/install`, {}); await send("settings", { colours: t.id }); await open("projetos"); await expect(page.locator(".mold-brand .topper, .mold-menu .side-scene, .mold-menu .lights").first()).toBeVisible(); await photo(id); }
  await send("settings", { colours: "" });
});
