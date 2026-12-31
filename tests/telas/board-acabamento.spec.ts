/** The finish of the board: the full screen that covers everything, the bar that floats, the lines that the person arranges and the picture of the flow. */
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" });
let server: Awaited<ReturnType<typeof start>>;
const photos = process.env.HARNESS_FOTOS;
const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;
const shot = async (page: Page, name: string) => { if (photos) { await page.waitForTimeout(250); await page.screenshot({ path: `${photos}/acabamento-${name}.png` }); } };
test.beforeAll(async () => { server = await start(0, "acabamento"); await call("settings", { season: "on", setup: "feita", theme: "dark" }); });
test.afterAll(async () => { await server.close(); });

for (const [w, h, menu] of [[2560, 1080, "aberto"], [2560, 1080, "recolhido"], [1000, 700, "aberto"], [760, 620, "aberto"]] as const) test(`tela cheia cobre o menu e os enfeites, com a barra da janela à vista: ${w}, menu ${menu}`, async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); await page.addInitScript(() => { (window as unknown as { primorionJanela: unknown }).primorionJanela = { barra: true }; });
  await page.goto(`${server.url}/#/workflows/implementacao`); await page.locator(".fb-step").first().waitFor(); await page.waitForTimeout(400);
  if (menu === "recolhido") { await page.keyboard.press("Control+b"); await page.waitForTimeout(300); }
  await page.locator(".fb-canvas").focus(); await page.keyboard.press("f"); await expect(page.locator(".fb.full")).toBeVisible(); await page.waitForTimeout(400); await shot(page, `cheia-${w}-${menu}`);
  const seen = await page.evaluate(() => {
    const fb = document.querySelector(".fb.full")!, r = fb.getBoundingClientRect(), bar = document.querySelector(".title-bar")!.getBoundingClientRect(), out: string[] = [];
    if (Math.round(r.left) !== 0 || Math.round(r.right) !== innerWidth || Math.round(r.bottom) !== innerHeight || Math.round(r.top) !== Math.round(bar.bottom)) out.push(`o board não ocupa a janela: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    // Nothing of the program is over the board, at any point of a grid. What is behind does not answer to the mouse, and would not be found: for this look it answers.
    const behind = [...document.querySelectorAll("[inert]")]; behind.forEach(e => e.removeAttribute("inert"));
    for (let x = 3; x < innerWidth; x += Math.max(20, innerWidth / 40)) for (let y = r.top + 3; y < innerHeight; y += Math.max(20, innerHeight / 24)) { const e = document.elementFromPoint(x, y); if (!e || !fb.contains(e)) out.push(`em ${Math.round(x)},${Math.round(y)} está ${e?.className || e?.tagName}`); }
    // Every button of the board is whole inside the window, and none is over another of the same row.
    for (const row of fb.querySelectorAll(".fb-bar, .fb-foot, .brd-dock")) { const all = [...row.querySelectorAll<HTMLElement>(":scope > button, :scope > span > button, :scope > .fb-zoom > *")].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()] as const);
      for (const [e, b] of all) { const name = e.getAttribute("aria-label") ?? e.textContent; if (b.left < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) out.push(`cortado: ${name}`); for (const [o, c] of all) if (o !== e && !e.contains(o) && !o.contains(e) && b.left < c.right - 1 && c.left < b.right - 1 && b.top < c.bottom - 1 && c.top < b.bottom - 1) out.push(`${name} em cima de ${o.getAttribute("aria-label") ?? o.textContent}`); } }
    for (const e of document.querySelectorAll(".title-bar .mold-window button, .title-bar .mold-way > button")) { const b = e.getBoundingClientRect(), top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (b.width && top !== e && !e.contains(top)) out.push(`botão da janela coberto: ${e.getAttribute("aria-label")}`); }
    behind.forEach(e => e.setAttribute("inert", "")); return [...new Set(out)];
  });
  expect(seen).toEqual([]);
  await page.keyboard.press("f"); await expect(page.locator(".fb.full")).toHaveCount(0); await page.close();
});

/** What the eye does not like in a drawing, read from the screen itself: a label over a step or over another label, a line through a step, two lines that go together. */
const faults = (page: Page) => page.locator(".fb-canvas").evaluate(root => {
  const out: string[] = [], box = (e: Element) => e.getBoundingClientRect(), over = (a: DOMRect, b: DOMRect, room = 0) => a.left < b.right - room && b.left < a.right - room && a.top < b.bottom - room && b.top < a.bottom - room;
  const steps = [...root.querySelectorAll<HTMLElement>(".fb-step")].map(e => [e.dataset.step!, box(e)] as const), tags = [...root.querySelectorAll<HTMLElement>(".fb-tag")].map(e => [`${e.dataset.line}: ${e.textContent}`, box(e)] as const);
  for (const [name, t] of tags) { for (const [id, s] of steps) if (over(t, s, 1)) out.push(`a etiqueta ${name} cobre ${id}`); for (const [other, o] of tags) if (other < name && over(t, o, 1)) out.push(`as etiquetas ${name} e ${other} se cobrem`); }
  const m = (root.querySelector(".fb-drawing") as HTMLElement).getBoundingClientRect(), z = Number((root.querySelector<HTMLElement>(".fb-drawing")!.style.transform.match(/scale\(([\d.]+)\)/) ?? [0, 1])[1]);
  const lines = [...root.querySelectorAll<SVGPathElement>("path.fb-hit")].map(p => { const long = p.getTotalLength(), dots: [number, number][] = []; for (let at = 0; at <= long; at += 4) { const q = p.getPointAtLength(at); dots.push([m.left + q.x * z, m.top + q.y * z]); } return [p.dataset.line!, dots] as const; });
  for (const [key, dots] of lines) for (const [id, s] of steps) if (dots.some(([x, y]) => x > s.left + 3 && x < s.right - 3 && y > s.top + 3 && y < s.bottom - 3)) out.push(`a linha ${key} passa por dentro de ${id}`);
  lines.forEach(([key, dots], i) => { for (const [other, more] of lines.slice(i + 1)) { const same = dots.filter(([x, y]) => more.some(([u, v]) => Math.abs(x - u) < 3 * z && Math.abs(y - v) < 3 * z)).length; if (same > 8) out.push(`as linhas ${key} e ${other} andam juntas por ${Math.round(same * 4)}`); } });
  return out;
});
const STORE_FLOWS = ["so-planejamento", "ajuste-rapido", "corrigir-um-erro", "com-seguranca", "mexer-no-banco", "antes-de-publicar", "capricho-nas-telas"];
test("os fluxos que vêm prontos e os da Loja abrem arrumados, sem ninguém mexer", async ({ browser }) => {
  test.setTimeout(240_000); for (const id of STORE_FLOWS) await call(`store/${id}/install`, {});
  const flows: { id: string; body: { name: string } }[] = (await call("state")).workflows; expect(flows.length).toBeGreaterThanOrEqual(9);
  const page = await browser.newPage({ viewport: { width: 1500, height: 860 } }), wrong: string[] = [];
  for (const f of flows) {
    await page.goto(`${server.url}/#/workflows/${f.id}`); await page.locator(".fb-step").first().waitFor(); if (await page.getByRole("button", { name: "Recolher as peças" }).isVisible()) await page.getByRole("button", { name: "Recolher as peças" }).click(); await page.waitForTimeout(500); await shot(page, `fluxo-${f.id}`);
    for (const fault of await faults(page)) wrong.push(`${f.body.name}: ${fault}`);
  }
  expect(wrong).toEqual([]); await page.close();
});

const openBoard = async (page: Page, id = "implementacao") => { await page.goto(`${server.url}/#/workflows/${id}`); await page.locator(".fb-step").first().waitFor(); await page.waitForTimeout(500); };
const dOf = (page: Page, key: string) => page.locator(`path.fb-hit[data-line="${key}"]`).getAttribute("d");
test("as setas acompanham a etapa enquanto ela é arrastada, e ao soltar nada muda de lugar", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); await openBoard(page);
  const b = (await page.locator('[data-step="testes"]').boundingBox())!, from = [b.x + 50, b.y + 30] as const, before = await dOf(page, "testes success"), asked: string[] = []; page.on("request", r => { if (/workflows\/(drafts|check)/.test(r.url())) asked.push(r.url()); });
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 60, from[1] - 40, { steps: 4 }); await page.mouse.move(from[0] + 160, from[1] - 60, { steps: 6 }); await page.waitForTimeout(150);
  // Still in the hand: the lines are already somewhere else, nothing was kept, and no line passes through a step.
  const during = await dOf(page, "testes success"); expect(during).not.toBe(before); expect(asked).toEqual([]); expect((await faults(page)).filter(f => f.includes("passa por dentro"))).toEqual([]);
  await shot(page, "arrastando"); await page.mouse.up(); await page.waitForTimeout(300); expect(await dOf(page, "testes success")).toBe(during);
  // Esc in the middle of it: everything as it was.
  const c = (await page.locator('[data-step="testes"]').boundingBox())!, now = await dOf(page, "testes success"); await page.mouse.move(c.x + 50, c.y + 30); await page.mouse.down(); await page.mouse.move(c.x + 150, c.y + 130, { steps: 5 }); await page.keyboard.press("Escape"); await page.mouse.up(); await page.waitForTimeout(200); expect(await dOf(page, "testes success")).toBe(now);
  await page.close();
});
test("a pessoa arruma a seta: puxa um trecho, escolhe o lado, move a etiqueta, e Voltar ao automático desfaz; fica guardado no fluxo", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); await openBoard(page); const key = "revisao failure", auto = await dOf(page, key);
  await page.locator(`.fb-tag[data-line="${key}"]`).click(); await expect(page.locator(".brd-grip").first()).toBeVisible(); await page.waitForTimeout(600);
  const grip = page.locator(".brd-grip").first(), g = (await grip.boundingBox())!, level = (await grip.getAttribute("class"))!.includes("level"); await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + g.width / 2 + (level ? 0 : 40), g.y + g.height / 2 + (level ? 40 : 0), { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300);
  const pulled = await dOf(page, key); expect(pulled).not.toBe(auto); await expect(page.locator(".fb-say")).toContainText("caminho da linha"); await shot(page, "seta-puxada");
  // The label goes along its line.
  const tag = page.locator(`.fb-tag[data-line="${key}"]`), t = (await tag.boundingBox())!; await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await page.mouse.down(); await page.mouse.move(t.x + t.width / 2 + 70, t.y + t.height / 2 + 50, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300); const moved = (await tag.boundingBox())!; expect(Math.abs(moved.x - t.x) + Math.abs(moved.y - t.y)).toBeGreaterThan(20);
  // By the keyboard too.
  const first = page.locator(".brd-grip").first(); await first.focus(); for (const k of (await first.getAttribute("class"))!.includes("level") ? ["ArrowDown", "ArrowUp"] : ["ArrowLeft", "ArrowRight"]) { if (await dOf(page, key) !== pulled) break; await page.keyboard.press(k); await page.waitForTimeout(200); } expect(await dOf(page, key)).not.toBe(pulled); const mine = await dOf(page, key);
  // It is in the draft of the flow, and nothing of the work changed.
  await expect(page.locator(".save-state")).toHaveText("Rascunho guardado", { timeout: 8000 }); const kept = (await call("state")).drafts.find((d: { id: string }) => d.id === "implementacao").body, official = (await call("state")).workflows.find((w: { id: string }) => w.id === "implementacao").body;
  expect(kept.routes).toHaveLength(1); expect(kept.routes[0]).toMatchObject({ from: "revisao", on: "failure" }); expect(kept.routes[0].bends.length).toBeGreaterThan(0); expect(kept.routes[0].tag).toBeGreaterThanOrEqual(0); const work = (w: { start: string; edges: unknown; nodes: { x: number; y: number }[] }) => [w.start, w.edges, w.nodes.map(({ x: _, y: __, ...n }) => n)]; expect(work(kept)).toEqual(work(official));
  await page.reload(); await page.locator(".fb-step").first().waitFor(); await page.waitForTimeout(500); expect(await dOf(page, key)).toBe(mine);
  // The side, by the menu of the line, and back to what the program does by itself.
  await page.locator(`.fb-tag[data-line="${key}"]`).click({ button: "right" }); await page.getByRole("menuitem", { name: /Sair por/ }).click(); await page.getByRole("menuitemradio", { name: "Baixo" }).click(); await page.waitForTimeout(200); expect((await dOf(page, key))!.startsWith("M")).toBe(true);
  await page.locator(`.fb-tag[data-line="${key}"]`).click({ button: "right" }); await page.getByRole("menuitem", { name: /Voltar ao automático/ }).click(); await page.waitForTimeout(300); expect(await dOf(page, key)).toBe(auto);
  await page.keyboard.press("Control+z"); await page.waitForTimeout(200); expect(await dOf(page, key)).not.toBe(auto); await page.keyboard.press("Control+y"); await page.waitForTimeout(200); expect(await dOf(page, key)).toBe(auto);
  await page.close();
});
test("a barra flutua no meio, embaixo, sem encostar; tem nome e atalho em tudo; e em janela estreita encolhe", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); await openBoard(page); const dock = page.getByRole("toolbar", { name: "Ferramentas do board" });
  const where = async () => { const d = (await dock.boundingBox())!, m = (await page.locator(".fb-middle").boundingBox())!; return { off: Math.abs(d.x + d.width / 2 - (m.x + m.width / 2)), under: m.y + m.height - d.y - d.height, left: d.x - m.x, right: m.x + m.width - d.x - d.width }; };
  let at = await where(); expect(at.off).toBeLessThan(2); expect(at.under).toBeGreaterThanOrEqual(10); expect(at.under).toBeLessThan(40); await shot(page, "barra");
  expect(await dock.getByRole("button").evaluateAll(all => all.filter(b => !b.getAttribute("aria-label") || !b.getAttribute("title")).length)).toBe(0);
  // Nothing is twice: one button for each thing, in the whole board.
  for (const name of ["Desfazer", "Refazer", "Aumentar", "Diminuir", "Recentralizar", "Organizar"]) await expect(page.locator(".fb").getByRole("button", { name, exact: true })).toHaveCount(1);
  // The hand moves the drawing also over a step, and V gives the arrow back.
  const s = (await page.locator('[data-step="plano"]').boundingBox())!; const placed = await page.locator('[data-step="plano"]').evaluate(e => (e as HTMLElement).style.left); await page.locator(".fb-canvas").hover({ position: { x: 20, y: 20 } }); await page.keyboard.press("h"); await expect(dock.getByRole("button", { name: "Mover o quadro" })).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(s.x + 40, s.y + 20); await page.mouse.down(); await page.mouse.move(s.x + 140, s.y + 60, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300); const s2 = (await page.locator('[data-step="plano"]').boundingBox())!; expect(Math.round(s2.x - s.x)).toBe(100); expect(await page.locator('[data-step="plano"]').evaluate(e => (e as HTMLElement).style.left)).toBe(placed);
  await page.keyboard.press("v"); await expect(dock.getByRole("button", { name: "Selecionar" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("n"); await expect(page.getByRole("dialog", { name: "Colocar etapa aqui" })).toBeVisible(); await page.keyboard.press("Escape");
  for (const [w, h] of [[900, 700], [640, 620]] as const) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400); // In a low or narrow board the bar goes to the foot, whole, with the same buttons.
    const d = (await dock.boundingBox())!, f = (await page.locator(".fb").boundingBox())!; expect(d.x).toBeGreaterThanOrEqual(f.x); expect(d.x + d.width).toBeLessThanOrEqual(f.x + f.width + 1); expect(d.y + d.height).toBeLessThanOrEqual(f.y + f.height + 1); await expect(dock.getByRole("button", { name: "Exportar como imagem" })).toBeVisible(); await shot(page, `barra-${w}`); }
  await page.close();
});
test("exportar e copiar como PNG: nítido, com o nome do fluxo, com os três fundos, tudo ou só o selecionado", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true }), page = await context.newPage(); await openBoard(page); const dock = page.getByRole("toolbar", { name: "Ferramentas do board" });
  const sizeOf = async (path: string) => { const { readFileSync } = await import("node:fs"), b = readFileSync(path); expect(b.subarray(1, 4).toString()).toBe("PNG"); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]] as const; };
  const save = async (ground: string, only = false) => { await dock.getByRole("button", { name: "Exportar como imagem" }).click(); const pop = page.getByRole("dialog", { name: "Exportar como imagem" }); if (only) await pop.getByRole("button", { name: "Só o selecionado" }).click(); await pop.getByRole("button", { name: ground }).click(); const [file] = await Promise.all([page.waitForEvent("download"), pop.getByRole("button", { name: "Salvar arquivo" }).click()]); expect(file.suggestedFilename()).toBe("implementacao.png"); const path = `${photos ?? "/tmp"}/exportado-${ground.replace(/ /g, "-")}${only ? "-parte" : ""}.png`; await file.saveAs(path); return sizeOf(path); };
  const whole = await save("Fundo claro"); expect(whole[0]).toBeGreaterThan(1400); expect(whole[1]).toBeGreaterThan(900); await expect(page.locator(".fb-say")).toContainText("implementacao.png");
  const dark = await save("Fundo escuro"); expect(dark.slice(0, 2)).toEqual(whole.slice(0, 2)); const bare = await save("Sem fundo"); expect(bare[2]).toBe(6);
  // Only what is selected: two steps, a smaller picture.
  await page.locator('[data-step="plano"] .fb-open').click({ position: { x: 20, y: 12 } }); await page.locator('[data-step="implementar"] .fb-open').click({ modifiers: ["Shift"], position: { x: 20, y: 12 } }); const part = await save("Fundo claro", true); expect(part[0]).toBeLessThan(whole[0]); expect(part[1]).toBeLessThan(whole[1]);
  // By the right button, with the word that the person asked for.
  const b = (await page.locator(".fb-canvas").boundingBox())!; await page.mouse.click(b.x + 30, b.y + b.height * .6, { button: "right" }); const menu = page.getByRole("menu"); await expect(menu.getByRole("menuitem", { name: /Selecionar tudo/ })).toBeVisible(); await expect(menu.getByText("Escolher tudo")).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Exportar como PNG" }).click(); const [again] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Fundo escuro" }).click()]); expect(again.suggestedFilename()).toBe("implementacao.png");
  // Copying: the picture goes, or the board says that it could not and offers the file.
  await context.grantPermissions(["clipboard-write", "clipboard-read"]).catch(() => {}); await page.mouse.click(b.x + 30, b.y + b.height * .6, { button: "right" }); await page.getByRole("menuitem", { name: "Copiar como PNG" }).click(); await page.getByRole("menuitem", { name: "Sem fundo" }).click();
  await expect(page.locator(".fb-say")).toContainText(/Imagem copiada|não (foi possível|dá para) copiar/); const said = await page.locator(".fb-say").innerText(); if (!said.includes("copiada")) await expect(page.locator(".fb-say").getByRole("button", { name: "Salvar como arquivo" })).toBeVisible();
  await context.close();
});
test("Ctrl+A fora do desenho não seleciona as etapas, e o Delete que vem depois não apaga nada", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); await openBoard(page); const n = await page.locator(".fb-step").count();
  await page.locator(".fb-pieces .fb-add").first().focus(); await page.mouse.move(100, 400); await page.keyboard.press("Control+a"); await expect(page.locator(".fb-step.chosen")).toHaveCount(0); await page.keyboard.press("Delete"); expect(await page.locator(".fb-step").count()).toBe(n);
  await page.locator(".fb-canvas").focus(); await page.keyboard.press("Control+a"); await expect(page.locator(".fb-step.chosen")).toHaveCount(n); await page.close();
});
test("uma pessoa nova cria um fluxo que um projeto aceita só com cliques, sem puxar nenhuma linha", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); await page.goto(`${server.url}/#/workflows/novo`); await expect(page.getByText("Desenhe o caminho do trabalho")).toBeVisible();
  await page.getByLabel("Como ele vai se chamar?").fill("Só com cliques"); await page.getByRole("button", { name: /^Colocar Planejamento/ }).click();
  const plus = async (name: string) => { await page.locator(".fb-pieces").getByRole("button", { name: `${name}. Colocar no board`, exact: true }).first().click(); await page.waitForTimeout(250); };
  await plus("Engenharia"); await plus("Testes"); await plus("Sua aprovação"); await plus("Concluir");
  // The end came linked, after the last step.
  expect(await page.locator("path.fb-hit").evaluateAll(all => all.map(p => p.getAttribute("aria-label")))).toContain("Ligação de Sua aprovação para Concluir, quando passar");
  // What is missing is solved by the buttons beside each point, one click each.
  for (let i = 0; i < 8 && await page.locator(".fb-verdict.warn").count(); i++) { if (!await page.locator(".fb-missing").count()) await page.locator(".fb-verdict.warn").click(); const fix = page.locator(".fb-missing li .secondary").filter({ hasNotText: /^Ver / }).first(); await expect(fix).toBeVisible(); await fix.click(); await page.waitForTimeout(700); }
  await expect(page.locator(".fb-verdict.ok")).toBeVisible(); expect(await page.locator(".fb-step").count()).toBeGreaterThanOrEqual(7); await expect(page.locator(".fb-zoom output")).toHaveText(/^\d+%$/); await shot(page, "so-cliques");
  await page.getByRole("button", { name: "Salvar versão" }).click(); await expect(page).toHaveURL(/workflows\/so-com-cliques$/); const saved = (await call("state")).workflows.find((w: { id: string }) => w.id === "so-com-cliques"); expect(saved).toBeTruthy(); expect((await call("workflows/check", saved.body)).problems).toEqual([]);
  await page.close();
});
