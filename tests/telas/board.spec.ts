/** The board of the Estúdio, only with the real mouse and the real keyboard: every gesture, what it changes and what it does not. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const problems: string[] = [], photos = process.env.HARNESS_FOTOS;
const photo = async (name: string) => { if (photos) { await page.waitForTimeout(250); await page.screenshot({ path: `${photos}/board-${name}.png` }); } };
const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").waitFor(); await page.waitForTimeout(250); };
const board = () => page.getByRole("group", { name: /Desenho do fluxo/ }), step = (name: string) => board().locator(".fb-step", { has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) }).first();
const middle = async (of: Locator) => { const b = (await of.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
/** Where the name of a step is: never over a skill. */
const face = async (name: string) => { const b = (await step(name).boundingBox())!; return [b.x + b.width * .25, b.y + b.height * .35] as const; };
/** The panel opens and closes, and the drawing fits again. */
const calm = () => page.waitForTimeout(300);
const pull = async (from: readonly [number, number], to: readonly [number, number], drop = true) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(...to, { steps: 4 }); if (drop) await page.mouse.up(); };
/** What is drawn: each step with its place, and each line. */
const drawn = () => board().evaluate(b => JSON.stringify([[...b.querySelectorAll<HTMLElement>(".fb-step")].map(n => [n.querySelector("b")!.textContent, n.style.left, n.style.top]), [...b.querySelectorAll("path.fb-hit")].map(p => p.getAttribute("d"))]));
const bar = (name: string) => page.locator(".bench").getByRole("button", { name, exact: true }).first();
const ready = async (name: string) => { await page.getByRole("button", { name: "Escolher um pronto" }).click(); await page.getByRole("dialog").locator(".fls-row", { has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); };
const places = () => board().locator(".fb-step").evaluateAll(all => all.map(n => `${n.querySelector("b")!.textContent} ${(n as HTMLElement).style.left} ${(n as HTMLElement).style.top}`));

test.beforeAll(async ({ browser }) => {
  server = await start(0, "board"); await call("settings", { season: "off", setup: "feita", motion: "off" });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.setDefaultTimeout(8000);
  page.on("pageerror", e => problems.push(e.message)); page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
  await open("workflows"); const later = page.getByRole("button", { name: "Agora não" }); if (await later.count()) await later.click();
});
test.afterEach(() => { expect(problems.splice(0)).toEqual([]); });
test.afterAll(async () => { await page.close(); await server.close(); });

test("o Desfazer do aviso volta só a remoção, e não o que foi feito antes", async () => {
  await open("workflows/implementacao"); const c = await face("Concluir"); await pull(c, [c[0] + 60, c[1] - 40]); const before = await places();
  await page.mouse.click(...await face("Implementar")); await page.getByRole("button", { name: "Remover etapa" }).click(); await expect(step("Implementar")).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Desfazer" }).click(); await expect(step("Implementar")).toBeVisible(); expect(await places()).toEqual(before);
});
test("clicar e arrastar funcionam também na parte da etapa onde ficam as skills", async () => {
  await open("workflows/implementacao"); const chip = await middle(step("Implementar").locator(".fb-skill").first()), top = (await step("Implementar").boundingBox())!.y;
  await pull(chip, [chip[0], chip[1] + 50]); expect((await step("Implementar").boundingBox())!.y).toBeGreaterThan(top + 30);
  await page.mouse.click(...await middle(step("Implementar").locator(".fb-skill").first())); await expect(page.getByRole("region", { name: "Etapa: Implementar" })).toBeVisible();
});
test("Esc no meio de qualquer gesto deixa tudo como estava", async () => {
  await open("workflows/implementacao"); const before = await drawn(), area = (await board().boundingBox())!, free = [area.x + 40, area.y + area.height * .55] as const;
  await pull(await face("Planejamento"), free, false); await expect.poll(drawn).not.toBe(before); await page.keyboard.press("Escape"); await page.mouse.up(); expect(await drawn()).toBe(before);
  await page.mouse.move(...await face("Planejamento")); await pull(await middle(step("Planejamento").locator(".fb-port").first()), await middle(step("Testes")), false); await page.keyboard.press("Escape"); await page.mouse.up(); await expect(page.getByRole("dialog")).toHaveCount(0); expect(await drawn()).toBe(before);
  await pull(await middle(page.locator(".fb-piece", { hasText: "Design" })), free, false); await expect(page.locator(".fb-carried")).toBeVisible(); await page.keyboard.press("Escape"); await page.mouse.up(); await expect(page.locator(".fb-carried")).toHaveCount(0); expect(await drawn()).toBe(before);
  await expect(bar("Desfazer")).toBeDisabled();
});
test("depois de descartar, não há o que refazer", async () => {
  await open("workflows/implementacao"); for (const by of [40, 60]) { const c = await face("Concluir"); await pull(c, [c[0] + by, c[1] - 30]); }
  await bar("Desfazer").click(); await expect(bar("Refazer")).toBeEnabled();
  await discard(); await expect(bar("Refazer")).toBeDisabled();
});
test("o nome da etapa cabe inteiro na capa do fluxo", async () => {
  await open("loja/fluxos"); const names = page.locator(".flow-card b"); await expect(names.filter({ hasText: "Planejamento" }).first()).toBeVisible();
  expect(await names.evaluateAll(all => all.filter(b => b.scrollWidth > b.clientWidth).map(b => b.textContent))).not.toContain("Planejamento");
});

/** Steps whose place in the window is under something that is not the drawing, or out of it. */
const hidden = () => board().evaluate(b => { const r = b.getBoundingClientRect(); return [...b.querySelectorAll<HTMLElement>(".fb-step")].filter(n => { const s = n.getBoundingClientRect(), at = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2); return s.left < r.left - 1 || s.right > r.right + 1 || s.top < r.top - 1 || s.bottom > r.bottom + 1 || !n.contains(at); }).map(n => n.querySelector("b")!.textContent); });
for (const [w, h] of [[1366, 768], [1920, 1080]] as const) test(`o painel aberto não cobre nem corta nenhuma etapa, em ${w}`, async () => {
  await page.setViewportSize({ width: w, height: h });
  for (const flow of ["implementacao", "implementacao-com-design"]) {
    await open(`workflows/${flow}`); expect(await hidden()).toEqual([]);
    for (const name of ["Planejamento", "Testes", "Pausar"]) { await page.mouse.click(...await face(name)); await expect(page.getByRole("region", { name: `Etapa: ${name}` })).toBeVisible(); await expect.poll(hidden).toEqual([]); await expect(step(name)).toHaveClass(/chosen/); }
    await photo(`${w}-painel-${flow}`); await page.keyboard.press("Escape"); await expect(page.getByRole("region", { name: /^Etapa/ })).toHaveCount(0);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
});
test("as peças e o painel recolhem e abrem, e a escolha continua depois de recarregar", async () => {
  await open("workflows/implementacao"); const wide = async () => (await board().boundingBox())!.width, was = await wide();
  await bar("Recolher as peças").click(); await expect.poll(wide).toBeGreaterThan(was + 150); await page.reload(); await expect(bar("Abrir as peças")).toBeVisible();
  await bar("Abrir as peças").click(); await expect(page.locator(".fb-piece", { hasText: "Design" })).toBeVisible();
  await page.mouse.click(...await face("Testes")); await bar("Recolher o painel").click(); await expect(page.getByRole("region", { name: "Etapa: Testes" })).toHaveCount(0);
  await page.mouse.click(...await face("Implementar")); await expect(step("Implementar")).toHaveClass(/chosen/); await expect(page.getByRole("region", { name: /^Etapa/ })).toHaveCount(0);
  await page.mouse.dblclick(...await face("Implementar")); await expect(page.getByRole("region", { name: "Etapa: Implementar" })).toBeVisible();
});
test("tela cheia: ocupa a janela, e o botão e a tecla F ligam e desligam", async () => {
  await open("workflows/implementacao"); const area = async () => { const b = (await board().boundingBox())!; return b.width * b.height; }, was = await area();
  await page.getByRole("button", { name: "Tela cheia" }).click(); await expect.poll(area).toBeGreaterThan(was * 1.4); await expect(page.getByRole("button", { name: "Novo fluxo", exact: true })).toHaveCount(1); await expect.poll(hidden).toEqual([]); await photo("cheia"); await page.keyboard.press("f"); await expect.poll(area).toBe(was);
  await board().focus(); await page.keyboard.press("f"); await expect(page.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible(); await page.getByRole("button", { name: "Sair da tela cheia" }).click(); await expect.poll(area).toBe(was);
});
test("novo fluxo começa vazio, à vista em Montar, e um fluxo pronto é uma escolha", async () => {
  await open("workflows/implementacao"); await page.getByRole("button", { name: "Novo fluxo", exact: true }).click(); await expect(page.getByText("Comece por uma etapa")).toBeVisible(); await expect(board().locator(".fb-step")).toHaveCount(0); await photo("novo");
  await page.getByRole("button", { name: "Colocar Planejamento" }).last().click(); await expect(board().locator(".fb-step")).toHaveCount(1); await expect(step("Planejamento")).toContainText("Começo"); await bar("Desfazer").click();
  await ready("Implementação"); await expect(board().locator(".fb-step")).toHaveCount(7); await expect(page.getByText("Completo, falta salvar")).toBeVisible(); await expect.poll(hidden).toEqual([]);
  await discard();
});
test("de longe, nada fica pequeno demais para ler", async () => {
  await open("workflows/implementacao-com-design");
  const small = () => page.locator(".fb").evaluate(b => { const out: string[] = []; for (const e of b.querySelectorAll<HTMLElement>("*")) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) || !e.getClientRects().length || e.closest("option")) continue; const scale = e.offsetWidth ? e.getBoundingClientRect().width / e.offsetWidth : 1, px = parseFloat(getComputedStyle(e).fontSize) * scale; if (px < 10.9) out.push(`${e.textContent!.trim().slice(0, 20)} ${px.toFixed(1)}`); } return out; });
  expect(await small()).toEqual([]); await page.mouse.click(...await face("Testes")); await page.waitForTimeout(200); expect(await small()).toEqual([]);
});
test("excluir o fluxo leva para a lista", async () => {
  await call("workflows", { id: null, expectedVersion: 0, body: { ...(await call("state")).workflows[0].body, name: "Para excluir" } }); await open("workflows/para-excluir");
  await page.getByRole("button", { name: "Dados do fluxo" }).first().click(); const out = page.getByRole("button", { name: "Excluir", exact: true }); await expect(out).toBeInViewport(); await out.click(); await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await expect(page).toHaveURL(/#\/fluxos$/); await expect(page.getByText("Implementação com design").first()).toBeVisible();
});

const count = () => board().locator(".fb-step").count(), lines = () => board().locator("path.fb-hit").evaluateAll(all => all.map(p => p.getAttribute("aria-label")!).sort());
const port = (name: string, side: string) => middle(step(name).locator(`.fb-port.${side}`)), blank = async () => { await open("workflows/novo"); await expect(page.getByText("Comece por uma etapa")).toBeVisible(); };
const add = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\. Colocar no board`) }), said = () => page.locator(".fb-say");
const discard = async () => { await page.getByRole("button", { name: "Outras formas de salvar" }).click(); await page.getByRole("button", { name: /^Descartar as mudanças/ }).click(); await page.getByRole("dialog").getByRole("button", { name: /^(Descartar|Excluir rascunho)$/ }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); await expect(page.getByText(/^(Rascunho guardado|Guardando…)$/)).toHaveCount(0); };
test("clicar em uma peça não cria nada; arrastar cria uma, e o botão de mais cria e já liga", async () => {
  await blank(); const pieces = page.locator(".fb-piece"); for (let i = 0; i < await pieces.count(); i++) { const b = pieces.nth(i); await b.scrollIntoViewIfNeeded(); await b.click({ position: { x: 60, y: 14 } }); } expect(await count()).toBe(0); await expect(said()).toContainText("ou clique no + dela");
  await add("Planejamento").click(); await add("Engenharia").click(); await add("Testes").click(); expect(await count()).toBe(3); expect(await lines()).toEqual(["Ligação de Engenharia para Testes, quando passar", "Ligação de Planejamento para Engenharia, quando passar"]); await expect.poll(hidden).toEqual([]);
  await discard();
});
test("puxar de qualquer lado liga, e soltar no vazio pergunta o que vem depois", async () => {
  await blank(); const area = (await board().boundingBox())!; for (const [name, x, y] of [["Planejamento", .3, .3], ["Engenharia", .7, .7]] as const) await pull(await middle(page.locator(".fb-piece", { hasText: name })), [area.x + area.width * x, area.y + area.height * y]);
  for (const side of ["direita", "esquerda", "cima", "baixo"]) {
    await page.mouse.move(...await face("Planejamento")); expect((await step("Planejamento").locator(`.fb-port.${side}`).boundingBox())!.width).toBeGreaterThanOrEqual(24);
    await pull(await port("Planejamento", side), await face("Engenharia")); expect(await lines()).toEqual(["Ligação de Planejamento para Engenharia, quando passar"]); await page.keyboard.press("Control+z"); expect(await lines()).toEqual([]); await page.waitForTimeout(300);
    await page.mouse.move(...await face("Planejamento")); const before = await drawn(); await pull(await port("Planejamento", side), [area.x + area.width * .5, area.y + area.height * .5]); const ask = page.getByRole("dialog", { name: "Próxima etapa" }); await expect(ask).toBeVisible(); if (side === "direita") await photo("vazio"); await page.keyboard.press("Escape"); await expect(ask).toHaveCount(0); await page.waitForTimeout(300); expect(await drawn()).toBe(before);
  }
  await page.mouse.move(...await face("Planejamento")); await pull(await port("Planejamento", "baixo"), [area.x + area.width * .3, area.y + area.height * .75]); await page.getByLabel("Buscar a próxima etapa").fill("testes"); await page.keyboard.press("Enter");
  await expect(step("Testes")).toHaveClass(/chosen/); expect(await lines()).toEqual(["Ligação de Planejamento para Testes, quando passar"]); await expect(said()).toContainText("Colocou “Testes” depois de “Planejamento”.");
  await calm();
  // The second line of the tests goes, without asking, to the exit that is free.
  await page.mouse.move(...await face("Testes")); await pull(await port("Testes", "direita"), await face("Engenharia")); await calm(); await page.mouse.move(...await face("Testes")); await pull(await port("Testes", "cima"), await face("Planejamento")); expect(await lines()).toContain("Ligação de Testes para Engenharia, quando passar"); await expect(said()).toContainText("ganhou o limite de 2 vezes"); await discard();
});
test("Delete remove a etapa e emenda o caminho, também a primeira e a última", async () => {
  await open("workflows/implementacao"); const before = await drawn(); await page.mouse.click(...await face("Implementar")); await page.keyboard.press("Delete"); await expect(step("Implementar")).toHaveCount(0); expect(await lines()).toContain("Ligação de Planejamento para Testes, quando passar"); await expect(said()).toContainText("“Planejamento” agora vai para “Testes”"); await photo("emenda");
  await said().getByRole("button", { name: "Desfazer" }).click(); expect(await drawn()).toBe(before); await calm();
  await page.mouse.click(...await face("Planejamento")); await page.keyboard.press("Backspace"); await expect(step("Implementar")).toContainText("Começo");
  while (await count()) { await board().locator(".fb-open").first().focus(); const n = await count(); await page.keyboard.press("Enter"); await expect(page.getByRole("button", { name: "Remover etapa" })).toBeVisible(); await page.keyboard.press("Delete"); await expect.poll(count).toBeLessThan(n); }
  await expect(page.getByText("Comece por uma etapa")).toBeVisible(); await expect(page.getByRole("button", { name: "Falta 1 ponto" })).toBeVisible(); await discard();
});
test("as pontas de uma linha escolhida vão para outra etapa, e Delete tira a linha", async () => {
  await open("workflows/implementacao"); const on = (name: string) => board().getByRole("button", { name, exact: true }), choose = async (name: string) => { const at = await on(name).evaluate(p => { const q = p as unknown as SVGPathElement, a = q.getPointAtLength(q.getTotalLength() * .5), m = q.getScreenCTM()!; return [a.x * m.a + m.e, a.y * m.d + m.f] as [number, number]; }); await page.mouse.click(...at); };
  await choose("Ligação de Planejamento para Implementar, quando passar"); await expect(page.getByRole("region", { name: "Ligação" })).toBeVisible(); await calm(); await photo("pontas"); await pull(await middle(board().locator(".fb-end").last()), await face("Testes")); expect(await lines()).toContain("Ligação de Planejamento para Testes, quando passar");
  await page.keyboard.press("Control+z"); await calm(); await choose("Ligação de Planejamento para Implementar, quando passar"); await calm(); const n = (await lines()).length, before = await drawn(); await pull(await middle(board().locator(".fb-end").last()), [(await board().boundingBox())!.x + 30, (await board().boundingBox())!.y + 200]); expect(await drawn()).toBe(before);
  await page.keyboard.press("Delete"); await expect.poll(async () => (await lines()).length).toBe(n - 1); await discard();
});
test("roda, espaço, botão do meio e Ctrl com a roda movem e aproximam, e o desenho nunca some", async () => {
  await open("workflows/implementacao"); const at = async () => (await step("Planejamento").boundingBox())!, b = (await board().boundingBox())!, mid = [b.x + b.width * .5, b.y + b.height * .55] as const, a = await at(); await page.mouse.move(...mid);
  await page.mouse.wheel(0, 60); await expect.poll(async () => Math.round((await at()).y - a.y)).toBe(-60); await page.keyboard.down("Shift"); await page.mouse.wheel(0, 50); await page.keyboard.up("Shift"); await expect.poll(async () => Math.round((await at()).x - a.x)).toBe(-50); expect(await page.locator("main").evaluate(m => m.scrollTop)).toBe(0);
  await page.keyboard.down("Control"); await page.mouse.wheel(0, -100); await page.keyboard.up("Control"); await expect.poll(async () => (await at()).width).toBeGreaterThan(a.width * 1.05); await page.getByRole("button", { name: "Recentralizar" }).click();
  const before = await places(), c = await at(); await page.mouse.move(...mid); await page.keyboard.down("Space"); await pull(await face("Planejamento"), [c.x + 140, c.y + 70]); await page.keyboard.up("Space"); expect((await at()).x).toBeGreaterThan(c.x + 30); expect(await places()).toEqual(before);
  const d = await at(); await page.mouse.move(...await face("Planejamento")); await page.mouse.down({ button: "middle" }); await page.mouse.move(d.x + 30, d.y + 90, { steps: 4 }); await page.mouse.up({ button: "middle" }); expect(await places()).toEqual(before); expect((await at()).y).not.toBe(d.y);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(900, 900); await page.waitForTimeout(100); expect(await board().evaluate(e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll(".fb-step")].some(n => { const s = n.getBoundingClientRect(); return s.right > r.left && s.left < r.right && s.bottom > r.top && s.top < r.bottom; }); })).toBe(true);
});
test("uma etapa solta em cima de outra encosta no lugar vago, e os botões dela não cobrem ninguém", async () => {
  await open("workflows/implementacao"); await pull(await face("Planejamento"), await face("Concluir")); await page.waitForTimeout(100);
  expect(await board().evaluate(b => { const all = [...b.querySelectorAll(".fb-step")].map(e => e.getBoundingClientRect()); return all.some((x, i) => all.some((y, j) => i < j && x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top)); })).toBe(false); await discard();
  for (const flow of ["implementacao", "implementacao-com-design"]) { await open(`workflows/${flow}`); for (const name of await board().locator(".fb-step b").allInnerTexts()) { await page.mouse.click(...await face(name)); await expect(step(name).locator(".fb-tools")).toBeVisible(); await page.waitForTimeout(60);
    expect(await step(name).evaluate(me => { const t = me.querySelector(".fb-tools")!.getBoundingClientRect(); return [...document.querySelectorAll(".fb-step")].filter(e => e !== me).some(e => { const s = e.getBoundingClientRect(); return t.left < s.right && t.right > s.left && t.top < s.bottom && t.bottom > s.top; }); }), `${name} em ${flow}`).toBe(false); } }
  for (const button of await board().locator(".fb-tools button").all()) { expect(await button.getAttribute("aria-label")).toBeTruthy(); expect(await button.getAttribute("title")).toBeTruthy(); }
});
test("só com o teclado: criar, ligar, abrir, sair e remover, sem perder o foco", async () => {
  await blank(); await page.getByRole("button", { name: "Colocar Planejamento" }).last().focus(); await page.keyboard.press("Enter"); for (const name of ["Engenharia", "Concluir"]) { await add(name).focus(); await page.keyboard.press("Enter"); }
  expect(await lines()).toEqual(["Ligação de Engenharia para Concluir, quando passar", "Ligação de Planejamento para Engenharia, quando passar"]);
  const now = () => page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute("aria-label") ?? e.innerText; });
  await step("Engenharia").locator(".fb-open").focus(); await page.keyboard.press("Enter"); await expect.poll(now).toBe("Engenharia"); await page.keyboard.press("Escape"); await expect.poll(now).toMatch(/^Engenharia\. Agente/);
  await page.keyboard.press("Space"); await expect.poll(now).toBe("Engenharia"); await page.keyboard.press("Escape"); await expect.poll(now).toMatch(/^Engenharia\. Agente/); await page.keyboard.press("Enter"); await page.keyboard.press("Escape");
  const y = (await step("Engenharia").boundingBox())!.y; await page.keyboard.press("ArrowDown"); expect((await step("Engenharia").boundingBox())!.y).toBeGreaterThan(y);
  await board().getByRole("button", { name: /^Ligação de Engenharia/ }).focus(); await page.keyboard.press("Enter"); await expect.poll(now).toBe("Ligação"); await page.keyboard.press("Escape"); await expect.poll(now).toMatch(/^Desenho|^Ligação/);
  await step("Engenharia").locator(".fb-open").focus(); await page.keyboard.press("Enter"); await expect.poll(now).toBe("Engenharia"); await page.getByRole("button", { name: "Remover etapa" }).press("Enter"); await expect.poll(now).toMatch(/^Planejamento\./); expect(await lines()).toEqual(["Ligação de Planejamento para Concluir, quando passar"]); await discard();
});

test("o limite de tentativas fica na linha: ver, mudar, escolher o fim, e o que é salvo continua igual", async () => {
  const body = async () => (await call("state")).workflows.find((w: any) => w.id === "implementacao").body, was = JSON.stringify(await body());
  await open("workflows/implementacao"); await expect(step("Tentar de novo")).toHaveCount(0); expect(await count()).toBe(7); const tag = board().locator(".fb-tag.limit"); await expect(tag).toHaveText("Não passou · até 2×"); await photo("limite");
  await tag.click(); const box = page.getByRole("group", { name: "Limite de tentativas" }); await expect(box).toContainText("2 vezes"); await expect(box.getByLabel("Quando acabar, vai para")).toHaveValue("pausar"); await calm();
  await page.getByRole("button", { name: "Uma vez a mais" }).click(); await expect(tag).toHaveText("Não passou · até 3×"); for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Uma vez a mais" }).click(); await expect(page.getByRole("button", { name: "Uma vez a mais" })).toBeDisabled();
  await box.getByLabel("Quando acabar, vai para").selectOption(""); await expect(tag).toHaveClass(/wrong/); await page.getByRole("button", { name: "Pausar e chamar você" }).click(); await expect(page.getByText("Completo, falta salvar")).toBeVisible();
  while (await bar("Desfazer").isEnabled()) await bar("Desfazer").click(); await expect(tag).toHaveText("Não passou · até 2×"); await expect(page.getByText("Versão 1, salva")).toBeVisible(); expect(JSON.stringify(await body())).toBe(was);
  await tag.click(); await calm(); await pull(await middle(board().locator(".fb-end").last()), await face("Planejamento")); expect(await lines()).toContain("Ligação de Testes para Planejamento, quando não passar, até 2 vezes"); await page.keyboard.press("Delete"); await expect(tag).toHaveCount(0); await discard();
  await expect(page.locator(".fb-piece", { hasText: "Tentar de novo" })).toHaveCount(0);
});

const state = () => call("state"), kept = () => page.getByText("Rascunho guardado", { exact: true });
test("fluxo incompleto fica guardado sozinho, volta igual ao recarregar, e o pedido usa a última versão", async () => {
  await open("workflows/implementacao"); await page.mouse.click(...await face("Pausar")); await page.keyboard.press("Delete"); const c = await face("Concluir"); await pull(c, [c[0] + 50, c[1] - 30]); const now = await drawn(); await expect(kept()).toBeVisible(); await photo("rascunho");
  await page.reload(); await expect(step("Concluir")).toBeVisible(); await expect(step("Pausar")).toHaveCount(0); await calm(); expect(await drawn()).toBe(now);
  await page.getByRole("button", { name: "Salvar rascunho" }).click(); await expect(said()).toContainText(/Os pedidos continuam na versão 1 até você resolver \d+ pontos?/);
  const s = await state(), body = s.workflows.find((w: any) => w.id === "implementacao").body; expect(body.nodes.some((n: any) => n.id === "pausar")).toBe(true); expect(s.drafts.map((d: any) => d.id)).toEqual(["implementacao"]);
  const project = await call("projects", { name: "Com rascunho", description: "", rootPath: "", workflowId: "implementacao", team: s.agents.map((a: any) => a.id), allowAgents: false, checks: [], mainKind: "completo", parts: [] }), run = await call("runs", { projectId: project.id, title: "Teste", objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true });
  expect((await call(`runs/${run.id}`)).run.snapshot.workflow.nodes.some((n: any) => n.id === "pausar")).toBe(true);
  // Leaving and coming back asks nothing and loses nothing.
  await page.getByRole("link", { name: "Painel" }).first().click(); await expect(page).toHaveURL(/painel$/); await open("fluxos"); await expect(page.getByText("Tem um rascunho por salvar")).toBeVisible();
  await open("workflows/implementacao"); await expect(step("Pausar")).toHaveCount(0); await discard(); await expect(step("Pausar")).toBeVisible(); await expect(page.getByText("Versão 1, salva")).toBeVisible(); expect((await state()).drafts).toEqual([]);
});
test("sair logo depois de mexer não perde nada", async () => {
  await open("workflows/implementacao"); const c = await face("Concluir"); await pull(c, [c[0] + 50, c[1] - 30]); const now = await drawn(); await page.getByRole("link", { name: "Painel" }).first().click(); await expect.poll(async () => (await state()).drafts.length).toBe(1);
  await page.getByRole("link", { name: "Estúdio" }).click(); await expect(step("Concluir")).toBeVisible(); await calm(); expect(await drawn()).toBe(now); await discard();
});
test("fluxo novo: fica em Fluxos como rascunho, continua de lá, e ao salvar vira um fluxo só", async () => {
  await blank(); await add("Planejamento").click(); await expect(kept()).toBeVisible(); await expect(page).toHaveURL(/workflows\/rascunho-1$/); await page.reload(); await expect(step("Planejamento")).toBeVisible();
  await page.getByRole("button", { name: "Novo fluxo", exact: true }).click(); await expect(page.getByText("Comece por uma etapa")).toBeVisible(); await expect(page.getByRole("button", { name: /^Fluxo aberto/ })).toContainText("Novo fluxo 2"); await add("Engenharia").click(); await expect(page).toHaveURL(/rascunho-2$/);
  await open("fluxos"); const list = page.getByRole("region", { name: "Seus" }); await expect(list.getByRole("article")).toHaveCount(2); await photo("fluxos-rascunhos"); await list.getByRole("button", { name: "Excluir o rascunho Novo fluxo 2" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Excluir rascunho" }).click(); await expect(list.getByRole("article")).toHaveCount(1);
  await list.getByRole("button", { name: "Continuar" }).click(); await bar("Desfazer").isDisabled(); await page.mouse.click(...await face("Planejamento")); await page.keyboard.press("Delete"); await ready("Implementação"); await expect(page.getByText("Completo, falta salvar")).toBeVisible();
  await page.getByRole("button", { name: "Salvar versão" }).click(); await expect(page).toHaveURL(/workflows\/novo-fluxo$/); await expect(page.getByText("Versão 1, salva")).toBeVisible(); const s = await state(); expect(s.drafts).toEqual([]); expect(s.workflows.filter((w: any) => w.body.name === "Novo fluxo")).toHaveLength(1);
  await call("items/workflow/novo-fluxo/remove", {});
});
test("salvar um fluxo do Primorion oferece um novo antes, e salvar como novo não toca no original", async () => {
  await open("workflows/implementacao"); await page.mouse.click(...await face("Testes")); await step("Testes").getByRole("button", { name: "Desligar" }).click(); await expect(page.getByText("Completo, falta salvar")).toBeVisible();
  await page.getByRole("button", { name: "Salvar versão" }).click(); const box = page.getByRole("dialog"); await expect(box).toContainText("Com rascunho usa este fluxo"); await photo("oficial"); await box.getByRole("button", { name: "Salvar como novo" }).click(); await expect(box.getByLabel("Nome do fluxo novo")).toHaveValue("Implementação (cópia)"); await box.getByLabel("Nome do fluxo novo").fill("Meu jeito"); await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/workflows\/meu-jeito$/); await expect(page.getByText("Versão 1, salva")).toBeVisible(); const s = await state(), of = (id: string) => s.workflows.find((w: any) => w.id === id); expect(of("implementacao").version).toBe(1); expect(of("meu-jeito").body.nodes.find((n: any) => n.id === "testes").off).toBe(true); expect(s.drafts).toEqual([]);
  // One of the person saves without asking.
  await page.mouse.click(...await face("Testes")); await step("Testes").getByRole("button", { name: "Ligar" }).click(); await expect(page.getByText("Completo, falta salvar")).toBeVisible(); await page.keyboard.press("Control+s"); await expect(page.getByText("Versão 2, salva")).toBeVisible(); await expect(box).toHaveCount(0);
  await call("items/workflow/meu-jeito/remove", {});
});
test("o botão de tela cheia tem o mesmo estilo nos dois tamanhos", async () => {
  await open("workflows/implementacao"); const look = (name: string) => page.getByRole("button", { name, exact: true }).evaluate(b => { const s = getComputedStyle(b); return [s.color, s.backgroundColor, s.borderTopColor, s.borderTopWidth, s.boxShadow, s.fontWeight, b.getBoundingClientRect().height]; });
  await page.mouse.move(5, 400); const small = await look("Tela cheia"); await page.getByRole("button", { name: "Tela cheia" }).click(); await page.mouse.move(5, 400); await page.waitForTimeout(150); expect(await look("Sair da tela cheia")).toEqual(small); await page.keyboard.press("Escape");
});
test("cada grupo de peças recolhe, lembra, mostra quantas tem, e a busca abre os que têm resultado", async () => {
  await open("workflows/implementacao"); const head = (name: string) => page.locator(".fb-pieces").getByRole("button", { name: new RegExp(`^${name}`) }), piece = (name: string) => page.locator(".fb-piece", { hasText: name });
  await expect(head("Agentes")).toHaveText(/Agentes\s*5/); await expect(head("Paradas e conferências")).toHaveText(/5$/); await head("Agentes").click(); await head("Paradas e conferências").click(); await expect(piece("Planejamento")).toHaveCount(0); await expect(piece("Testes de regressão")).toBeInViewport(); await photo("grupos");
  await page.reload(); await expect(head("Agentes")).toHaveAttribute("aria-expanded", "false"); await expect(piece("Planejamento")).toHaveCount(0);
  await page.getByLabel("Buscar peças").fill("engenh"); await expect(piece("Engenharia")).toBeVisible(); await page.getByLabel("Buscar peças").fill(""); await expect(piece("Engenharia")).toHaveCount(0);
  await head("Agentes").focus(); await page.keyboard.press("Enter"); await expect(piece("Engenharia")).toBeVisible();
  await bar("Recolher as peças").click(); await page.getByRole("button", { name: "Abrir as peças: Paradas e conferências" }).click(); await expect(piece("Pausar")).toBeVisible();
});
const at = (name: string) => step(name).evaluate(n => [parseFloat((n as HTMLElement).style.left), parseFloat((n as HTMLElement).style.top)] as [number, number]);
test("a grade desenhada é a que prende, em qualquer zoom; Alt solta; e alinhar tudo é uma mudança só", async () => {
  await open("workflows/implementacao"); const grid = bar("Alinhar à grade"); await expect(grid).toHaveAttribute("aria-pressed", "true");
  // The dots that are on the screen are where the corner of a step can be, whatever the zoom.
  const dots = () => board().evaluate(b => { const d = b.querySelector<HTMLElement>(".brd-dots")!, r = d.getBoundingClientRect(), o = b.getBoundingClientRect(), [px, py] = [r.left - o.left, r.top - o.top], size = parseFloat(d.style.backgroundSize), z = Number(b.querySelector<HTMLElement>(".fb-drawing")!.style.transform.match(/scale\(([\d.]+)\)/)![1]), t = b.querySelector<HTMLElement>(".fb-drawing")!.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/)!; const near = (v: number) => Math.abs(v / 20 - Math.round(v / 20)); return { step: size / z, off: Math.max(near((px! + size / 2 - Number(t[1])) / z), near((py! + size / 2 - Number(t[2])) / z)) }; });
  for (const by of [0, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1]) { if (by > 0) await bar("Diminuir").click(); if (by < 0) await bar("Aumentar").click(); const d = await dots(); expect(Math.abs(d.step - Math.round(d.step / 20) * 20)).toBeLessThan(.01); expect(d.off).toBeLessThan(.02); }
  await page.getByRole("button", { name: "Recentralizar" }).click(); const f = await face("Concluir"); await pull(f, [f[0] + 13, f[1] + 37], false); await page.waitForTimeout(120); let p = await at("Concluir"); await photo("guias"); await page.mouse.up(); p = await at("Concluir"); expect(p[1] % 20 === 0 || await board().locator(".fb-step").evaluateAll((all, y) => all.some(n => Math.abs(parseFloat((n as HTMLElement).style.top) + parseFloat((n as HTMLElement).style.height) / 2 - (y + 30)) < .01), p[1])).toBe(true);
  // Level with the middle of a taller step: the line between them is straight.
  const g = await face("Concluir"), r = (await step("Revisão independente").boundingBox())!, me = (await step("Concluir").boundingBox())!; await pull(g, [g[0], g[1] + (r.y + r.height / 2) - (me.y + me.height / 2) + 4], false); await expect(board().locator(".fb-guide")).not.toHaveCount(0); await page.mouse.up(); const [a, b] = [await at("Concluir"), await at("Revisão independente")]; expect(a[1] + 30).toBe(b[1] + 50); await expect(board().locator(".fb-guide")).toHaveCount(0);
  await page.keyboard.down("Alt"); const c = await face("Concluir"); await pull(c, [c[0] + 9, c[1] - 11]); await page.keyboard.up("Alt"); const loose = await at("Concluir"); expect(loose[0] % 20 !== 0 || loose[1] % 20 !== 0).toBe(true);
  await grid.click(); await expect(grid).toHaveAttribute("aria-pressed", "false"); const before = await places(); await grid.click(); await said().getByRole("button", { name: "Alinhar tudo agora" }).click(); for (const s of await places()) expect(s.match(/-?[\d.]+(?=px)/g)!.every(v => Number(v) % 20 === 0), s).toBe(true); await photo("alinhado");
  await said().getByRole("button", { name: "Desfazer" }).click(); expect(await places()).toEqual(before); await grid.click(); await page.reload(); await expect(grid).toHaveAttribute("aria-pressed", "false"); await grid.click(); await discard();
});
for (const [w, h] of [[1366, 768], [1920, 1080]] as const) test(`o painel aberto traz tudo o que a faixa recolhida oferece, com o que falta sempre à vista, em ${w}`, async () => {
  await page.setViewportSize({ width: w, height: h }); await open("workflows/implementacao"); await page.mouse.click(...await face("Pausar")); await page.keyboard.press("Delete"); await expect(page.getByRole("button", { name: /^Faltam \d/ })).toBeVisible();
  const head = page.getByRole("group", { name: "O que o painel mostra" }), names = () => head.getByRole("button").evaluateAll(all => all.slice(1).map(b => b.getAttribute("aria-label"))), falta = head.getByRole("button", { name: /^Ver o que falta: \d+ pontos/ }), many = (await falta.innerText()).trim(); expect(Number(many)).toBeGreaterThan(1);
  const closed = await names(); await photo(`${w}-faixa`); await bar("Abrir o painel").click(); await expect(page.getByRole("region", { name: "O que falta no fluxo" }).getByRole("listitem")).toHaveCount(Number(many)); expect(await names()).toEqual(closed); await expect(falta).toContainText(many); await photo(`${w}-falta`);
  await head.getByRole("button", { name: "Ver os dados do fluxo" }).click(); await expect(page.getByLabel("Nome do fluxo")).toBeVisible(); await expect(falta).toContainText(many); await calm();
  await page.mouse.click(...await face("Testes")); await expect(page.getByRole("region", { name: "Etapa: Testes" })).toBeVisible(); await expect(falta).toContainText(many); await falta.click(); await head.getByRole("button", { name: "Ver: Etapa" }).click(); await expect(page.getByRole("region", { name: "Etapa: Testes" })).toBeVisible(); await photo(`${w}-abas`);
  expect(await head.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true); await bar("Recolher o painel").click(); await expect(falta).toContainText(many); await bar("Abrir o painel").click(); await expect(page.getByRole("region", { name: "Etapa: Testes" })).toBeVisible(); await discard(); await page.setViewportSize({ width: 1366, height: 768 });
});
test("escolher várias por área e por Shift, mover juntas, duplicar, copiar para outro fluxo e escolher tudo", async () => {
  await open("workflows/implementacao"); const chosen = () => board().locator(".fb-step.chosen b").allInnerTexts(), im = (await step("Implementar").boundingBox())!, t = (await step("Testes").boundingBox())!;
  await page.keyboard.down("Shift"); await pull([im.x - 12, im.y - 14], [t.x + t.width + 14, t.y + t.height + 4], false); await expect(page.locator(".fb-area")).toBeVisible(); await photo("area"); await page.mouse.up(); await page.keyboard.up("Shift"); expect((await chosen()).sort()).toEqual(["Implementar", "Testes"]); await calm();
  await expect(page.getByRole("region", { name: "Etapas escolhidas" })).toBeVisible(); const n = await count(), lim = await board().locator(".fb-tag.limit").count(); await page.keyboard.press("Control+d"); await expect.poll(count).toBe(n + 2); expect(await board().locator(".fb-tag.limit").count()).toBe(lim + 1); expect(await chosen()).toHaveLength(2); await photo("duplicado");
  await page.keyboard.press("Control+z"); expect(await count()).toBe(n); await calm(); await page.mouse.click(...await face("Implementar")); await page.keyboard.down("Shift"); await page.mouse.click(...await face("Testes")); await page.keyboard.up("Shift"); await calm();
  const before = [await at("Implementar"), await at("Testes")]; const f = await face("Testes"); await pull(f, [f[0], f[1] - 60]); const after = [await at("Implementar"), await at("Testes")]; expect(after[0]![1] - before[0]![1]).toBe(after[1]![1] - before[1]![1]); expect(after[1]![1]).toBeLessThan(before[1]![1]); expect(await chosen()).toHaveLength(2);
  await page.keyboard.press("Control+c"); await discard(); await page.getByRole("button", { name: "Novo fluxo", exact: true }).click(); await expect(page.getByText("Comece por uma etapa")).toBeVisible(); await board().focus(); await page.keyboard.press("Control+v"); await expect.poll(count).toBeGreaterThanOrEqual(2); await expect(step("Implementar")).toBeVisible(); expect(await lines()).toContain("Ligação de Testes para Implementar, quando não passar, até 2 vezes");
  await page.keyboard.press("Control+a"); expect(await chosen()).toHaveLength(await count()); await page.keyboard.press("Delete"); expect(await count()).toBe(0);
});
test("a câmera desliza até onde vai, uma mão no board a para, e sem movimento ela vai direto", async () => {
  const where = () => board().locator(".fb-drawing").evaluate(e => (e as HTMLElement).style.transform), watch = (name: string) => page.evaluate(async label => { const d = document.querySelector<HTMLElement>(".fb-drawing")!, seen = new Set<string>(); [...document.querySelectorAll<HTMLElement>(".fb button")].find(b => b.innerText.trim() === label || b.ariaLabel === label)!.click(); const end = performance.now() + 450; while (performance.now() < end) { await new Promise(requestAnimationFrame); seen.add(d.style.transform); } return seen.size; }, name);
  await call("settings", { motion: "on" }); await open("workflows/implementacao"); await page.waitForTimeout(300); const all = await where(); for (let i = 0; i < 2; i++) await bar("Aumentar").click(); await page.waitForTimeout(400); expect(await where()).not.toBe(all); expect(await watch("Recentralizar")).toBeGreaterThan(3); expect(await where()).toBe(all);
  // Two quick clicks add up, and a hand stops everything.
  await bar("Aumentar").click(); await bar("Aumentar").click(); await page.waitForTimeout(400); const z = Number((await where()).match(/scale\(([\d.]+)/)![1]), z0 = Number(all.match(/scale\(([\d.]+)/)![1]); expect(z / z0).toBeGreaterThan(1.28);
  const b = (await board().boundingBox())!; await page.mouse.move(b.x + 30, b.y + b.height - 30); await page.evaluate(() => { (document.querySelector('.fb-zoom button[aria-label="Diminuir"]') as HTMLElement).click(); }); await page.mouse.down(); const stopped = await where(); await page.waitForTimeout(300); expect(await where()).toBe(stopped); await page.mouse.up();
  await call("settings", { motion: "off" }); await page.reload(); await page.waitForTimeout(400); await bar("Aumentar").click(); expect(await watch("Recentralizar")).toBe(1);
});
const menu = () => page.locator(".fb-context"), item = (name: string | RegExp) => menu().getByRole("menuitem", { name });
const lineAt = (key: string) => board().locator(`path.fb-hit[data-line="${key}"]`).evaluate(p => { const q = p as SVGPathElement, m = q.getScreenCTM()!, long = q.getTotalLength(); for (let k = 1; k < 40; k++) { const a = q.getPointAtLength(long * k / 40), x = a.x * m.a + m.e, y = a.y * m.d + m.f; const e = document.elementFromPoint(x, y); if (e?.closest("[data-line]")?.getAttribute("data-line") === q.dataset.line) return [x, y] as [number, number]; } throw new Error("linha coberta"); });
for (const [w, h] of [[1366, 768], [1920, 1080]] as const) test(`botão direito: o menu é nosso, em uma etapa, em uma linha e no fundo, em ${w}`, async () => {
  await page.setViewportSize({ width: w, height: h }); await open("workflows/implementacao"); const right = async (at: readonly [number, number]) => { await page.mouse.click(at[0], at[1], { button: "right" }); await expect(menu()).toBeVisible(); const m = (await menu().boundingBox())!; expect(m.x >= 0 && m.y >= 0 && m.x + m.width <= w && m.y + m.height <= h).toBe(true); };
  await right(await face("Testes")); await expect(menu().getByRole("menuitem")).toHaveText([/Abrir/, /Colocar a próxima/, /Trocar quem faz/, /Começar por aqui/, /Duplicar.*Ctrl\+D/, /Copiar.*Ctrl\+C/, /Recortar.*Ctrl\+X/, /Desligar/, /Remover.*Delete/]); await photo(`${w}-menu-etapa`);
  await item(/Trocar quem faz/).click(); await expect(menu().getByRole("menuitemradio", { name: "Qualidade" })).toHaveAttribute("aria-checked", "true"); await menu().getByRole("menuitemradio", { name: "Engenharia" }).click(); await expect(step("Testes")).toContainText("Engenharia"); await calm();
  await right(await face("Implementar")); await item(/Começar por aqui/).click(); await expect(step("Implementar")).toContainText("Começo"); await calm(); await right(await face("Concluir")); await expect(item(/Trocar quem faz/)).toHaveCount(0); await expect(item(/Colocar a próxima/)).toHaveCount(0); await page.keyboard.press("Escape"); await expect(menu()).toHaveCount(0); await calm();
  await right(await lineAt("testes failure")); await photo(`${w}-menu-linha`); await item(/Limite: 2 vezes/).click(); await menu().getByRole("menuitemradio", { name: "4 vezes" }).click(); await expect(board().locator(".fb-tag.limit")).toContainText("4×"); await calm();
  await right(await lineAt("testes failure")); await item(/Quando segue/).click(); await expect(menu().getByRole("menuitemradio", { name: "Não passou" })).toHaveAttribute("aria-checked", "true"); await page.keyboard.press("Escape"); await expect(item(/Quando segue/)).toBeVisible(); await item(/Tirar a ligação/).click(); await expect(board().locator(".fb-tag.limit")).toHaveCount(0); await calm();
  await right(await lineAt("plano success")); await expect(item(/Inverter/)).toHaveAttribute("aria-disabled", "true"); await page.keyboard.press("Escape"); await calm(); await right(await lineAt("implementar success")); await item(/Inverter/).click(); expect(await lines()).toContain("Ligação de Testes para Implementar, quando não passar"); await page.keyboard.press("Control+z"); await calm();
  await right(await lineAt("revisao success")); await item(/Colocar etapa no meio/).click(); await expect(page.getByRole("dialog", { name: "Próxima etapa" })).toContainText("entra no meio"); await page.getByLabel("Buscar a próxima etapa").fill("design"); await page.keyboard.press("Enter"); expect(await lines()).toEqual(expect.arrayContaining(["Ligação de Revisão independente para Design, quando passar", "Ligação de Design para Concluir, quando passar"])); await calm();
  const b = (await board().boundingBox())!, free = [b.x + 26, b.y + b.height * .55] as const, n = await count(); await right(free); await photo(`${w}-menu-fundo`); await item(/Colocar etapa aqui/).click(); await page.getByRole("dialog", { name: "Colocar etapa aqui" }).getByLabel(/Buscar/).fill("engenharia"); await page.keyboard.press("Enter"); expect(await count()).toBe(n + 1); await calm();
  await right([b.x + b.width - 60, b.y + b.height - 8]).catch(() => {}); await page.keyboard.press("Escape"); await discard(); await page.setViewportSize({ width: 1366, height: 768 });
});
test("Shift+F10 abre o mesmo menu, as setas andam nele, e em um campo de texto o nosso não aparece", async () => {
  await open("workflows/implementacao"); await step("Implementar").locator(".fb-open").focus(); await page.keyboard.press("Shift+F10"); await expect(menu()).toHaveAttribute("aria-label", "Implementar"); const now = () => page.evaluate(() => (document.activeElement as HTMLElement).innerText.trim()); expect(await now()).toMatch(/^Abrir/); await page.keyboard.press("ArrowDown"); expect(await now()).toMatch(/^Colocar a próxima/); await page.keyboard.press("End"); expect(await now()).toMatch(/^Remover/); await page.keyboard.press("t"); expect(await now()).toMatch(/^Trocar/); await page.keyboard.press("ArrowRight"); expect(await now()).toBe("Trocar quem faz"); await page.keyboard.press("ArrowLeft"); await expect(item(/Remover/)).toBeVisible(); await page.keyboard.press("Escape"); await expect(menu()).toHaveCount(0); await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toMatch(/^Implementar\./);
  await board().focus(); await page.keyboard.press("Shift+F10"); await expect(menu()).toHaveAttribute("aria-label", "Board"); await item(/Tela cheia/).click(); await expect(page.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible(); await page.keyboard.press("Escape"); await calm();
  const blocked = (s: string) => page.evaluate(q => !document.querySelector(q)!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), s); await blocked(".fb-pieces input"); await expect(menu()).toHaveCount(0); await page.keyboard.press("Escape"); expect(await blocked(".fb-foot")).toBe(true); expect(await blocked(".fb-pieces h2")).toBe(true); await expect(menu()).toHaveCount(0);
});
test("a próxima etapa em um clique na bolinha, ou com Alt e seta, já ligada e ao lado", async () => {
  await blank(); await page.getByRole("button", { name: "Colocar Planejamento" }).last().click(); await calm();
  for (const [side, dx, dy] of [["direita", 1, 0], ["baixo", 0, 1]] as const) { const p = await at("Planejamento"); await page.mouse.move(...await face("Planejamento")); await page.mouse.click(...await port("Planejamento", side)); await page.getByLabel("Buscar a próxima etapa").fill("engenharia"); await page.keyboard.press("Enter"); const e = await at("Engenharia"); expect([Math.sign(e[0] - p[0]), Math.sign(e[1] - p[1])]).toEqual([dx, dy]); expect(await lines()).toEqual(["Ligação de Planejamento para Engenharia, quando passar"]); await expect(step("Engenharia")).toHaveClass(/chosen/); await photo(`proxima-${side}`); await page.keyboard.press("Control+z"); await calm(); }
  await step("Planejamento").locator(".fb-open").focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Escape"); await step("Planejamento").locator(".fb-open").click(); await page.keyboard.press("Alt+ArrowRight"); await page.getByLabel("Buscar a próxima etapa").fill("testes"); await page.keyboard.press("Enter"); expect(await lines()).toEqual(["Ligação de Planejamento para Testes, quando passar"]); await calm(); await discard();
});
test("arrastar uma etapa só mexe nas linhas dela, sem o selo pular, e ao soltar todas se arrumam", async () => {
  await open("workflows/implementacao"); const ways = () => board().locator("path.fb-hit").evaluateAll(all => Object.fromEntries(all.map(p => [(p as SVGElement).dataset.line!, p.getAttribute("d")!]))), before = await ways(), f = await face("Pausar"), tags = () => board().locator('.fb-tag[data-line$="failure"]:not(.limit)').evaluateAll(all => all.map(t => [parseFloat((t as HTMLElement).style.left), parseFloat((t as HTMLElement).style.top)]));
  await page.mouse.move(...f); await page.mouse.down(); let last = await tags(), jumps = 0; for (let i = 1; i <= 25; i++) { await page.mouse.move(f[0], f[1] - i * 3); await page.waitForTimeout(25); const now = await tags(); now.forEach((t, k) => { if (Math.hypot(t[0]! - last[k]![0]!, t[1]! - last[k]![1]!) > 40) jumps++; }); last = now; }
  const during = await ways(); await photo("arrastando"); for (const key of Object.keys(before)) if (!/^(revisao|aprovacao) failure$/.test(key)) expect(during[key], key).toBe(before[key]); expect(during["revisao failure"]).not.toBe(before["revisao failure"]); expect(jumps).toBeLessThanOrEqual(1);
  await page.mouse.up(); await calm(); const after = await ways(); await page.reload(); await calm(); expect(await ways()).toEqual(after); await discard();
});
