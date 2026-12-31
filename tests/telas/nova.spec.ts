/** The screens of the Primorion, as a person uses them. */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { COMPUTERS, pretend, type Name } from "./computadores.ts";
import { folder, start } from "./servidor.ts";

test.describe.configure({ mode: "serial" });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const problems: string[] = [], photo = async (name: string) => { if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/nova-${name}.png` }); };
const send = (path: string, body: unknown) => page.evaluate(async ([path, body]) => {
  const r = await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')!.content}` }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text()); return r.json();
}, [path, body] as const);
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); };
test.beforeAll(async ({ browser }) => {
  server = await start(0, "nova"); page = await browser.newPage(); await page.setViewportSize({ width: 1366, height: 768 });
  page.on("pageerror", e => problems.push(e.message)); page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
});
test.afterEach(() => { expect(problems.splice(0)).toEqual([]); });
test.afterAll(async () => { await page.close(); await server.close(); });

test("primeira abertura: aparece uma vez, nada é obrigatório, e o lembrete some quando a pessoa quer", async () => {
  await page.goto(server.url);
  await expect(page.getByRole("heading", { name: "Bem-vindo ao Primorion" })).toBeVisible();
  await photo("comecar");
  await page.getByRole("button", { name: "Começar" }).click();
  await page.locator(".picks label", { hasText: "Escuro" }).click(); await expect(page.getByRole("radio", { name: "Escuro" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator(".picks label", { hasText: "Claro" }).click(); await expect(page.getByRole("radio", { name: "Claro" })).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await page.getByLabel("Pasta").fill(folder("alfa"));
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Vamos ligar a primeira IA" })).toBeVisible();
  // Each account leads to one AI, and the choice is there after a restart of the computer.
  for (const [account, ai] of [["ChatGPT", "Codex"], ["Claude, pago", "Claude Code"], ["Google", "Gemini"], ["Nenhuma, ou não sei", "opencode"]]) { await page.locator(".picks label", { hasText: account! }).click(); await expect(page.getByRole("region", { name: `Recomendada: ${ai}` })).toBeVisible({ timeout: 20_000 }); }
  await photo("recomendada");
  await page.goto("about:blank"); await page.goto(server.url);
  await expect(page.getByRole("region", { name: "Recomendada: opencode" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByLabel("Pasta")).toHaveValue(folder("alfa"));
  await page.getByRole("button", { name: "Configurar depois" }).click();
  await expect(page.getByRole("heading", { name: "Falta uma IA para trabalhar com você." })).toBeVisible();
  await page.getByRole("button", { name: "Instalar o opencode" }).click();
  await expect(page.getByRole("heading", { name: "Vamos ligar a primeira IA" })).toBeVisible();
  await page.getByRole("button", { name: "Pular este passo" }).click();
  await page.getByRole("button", { name: "Olhar o programa primeiro" }).click();
  await expect(page.getByText("Falta uma IA para trabalhar com você.")).toHaveCount(0);
  await page.goto("about:blank"); await page.goto(server.url);
  await expect(page.getByRole("heading", { name: "Conte o que você quer construir." })).toBeVisible();
});

test("tema de época: ligado de fábrica, desliga inteiro ou só as animações, e só existe nas datas dele", async () => {
  const before = page.viewportSize()!; await page.setViewportSize({ width: before.width, height: 900 }); // The scene of the menu needs room.
  const real = await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any, html = page.locator("html");
  const at = async (day: string) => { await page.unroute("**/api/state").catch(() => {}); await page.route("**/api/state", async route => { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date(`${day}T12:00:00`).getTime() } }); }); };
  expect([real.settings.season, real.settings.pieces]).toEqual(["on", ""]);
  await at("2026-12-25"); await open("");
  await expect(html).toHaveAttribute("data-season", "natal");
  await expect(page.locator(".snowmen .snowman")).toHaveCount(4);
  await photo("natal");
  await open("configuracoes/geral");
  await page.getByRole("link", { name: "Aparência" }).click();
  // One page has it all, and each place is chosen once, whatever the theme that dresses it.
  for (const title of ["Modo", "Tema", "Espaço", "Animações", "Temas de época"]) await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const piece = (name: string, how: string) => page.getByRole("group", { name: `${name}: como aparece`, exact: true }).getByRole("button", { name: how });
  await page.getByText("Escolher em cada lugar").click();
  await piece("Fundo", "Escondido").click();
  await piece("Alto do menu", "Parado").click();
  await expect(piece("Alto do menu", "Parado")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".snow")).toHaveCount(0);
  await expect(page.locator(".lights")).toHaveAttribute("data-piece-still", "");
  await expect(page.locator(".side-scene")).not.toHaveAttribute("data-piece-still", "");
  await photo("pecas");
  await piece("Paisagem do menu", "Parado").click();
  await expect(page.locator(".side-scene")).toHaveAttribute("data-piece-still", "");
  const motion = page.getByRole("radiogroup", { name: "Movimento na tela" });
  await motion.getByRole("radio", { name: /^Desligadas/ }).click(); await expect(html).toHaveAttribute("data-still", "");
  await motion.getByRole("radio", { name: /^Ligadas/ }).click(); await expect(html).not.toHaveAttribute("data-still", "");
  await expect(page.locator(".snow")).toHaveCount(0);
  await piece("Fundo", "Animado").click(); await expect(page.locator(".snow")).toHaveCount(1);
  for (const name of ["Alto do menu", "Paisagem do menu"]) await piece(name, "Animado").click();
  await expect(page.locator(".side-scene, .lights").and(page.locator("[data-piece-still]"))).toHaveCount(0);
  const year = page.getByRole("list", { name: "Calendário dos temas de época" }).getByRole("listitem");
  await page.getByText("Ver as datas do ano").click(); await expect(year).toHaveCount(11);
  await expect(year.first()).toContainText("Agora"); await expect(year.first()).toContainText("1º a 30 de dezembro");
  await expect(year.nth(1)).toContainText("Próximo"); await expect(year.nth(1)).toContainText("Ano-novo");
  await expect(year.filter({ hasText: "Páscoa" })).toContainText("25 a 28 de março"); await expect(year.filter({ hasText: "Páscoa" })).toContainText("Domingo de Páscoa: 28 de março");
  await expect(year.getByRole("button")).toHaveCount(0); await expect(page.locator("main")).not.toContainText("Em breve"); await expect(page.getByText("Os próximos chegam nas atualizações.")).toBeVisible();
  await expect(year.locator("svg")).toHaveCount(11);
  await page.getByLabel("Tema de época", { exact: true }).click();
  await expect(html).not.toHaveAttribute("data-season", /./);
  await expect(page.locator(".snow, .lights, .side-scene")).toHaveCount(0);
  await send("settings", { season: "on" });
  await at("2026-08-10"); await open("");
  await expect(html).not.toHaveAttribute("data-season", /./);
  await page.unroute("**/api/state");
  await page.setViewportSize(before);
});

test("aviso do tema de época: uma vez só, ligado ou desligado, sem cobrir botões, e o botão ativa na hora", async ({ browser }) => {
  const visit = async (from?: Awaited<ReturnType<typeof browser.newContext>>) => {
    const context = from ?? await browser.newContext(), p = await context.newPage();
    await p.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date("2026-12-25T12:00:00").getTime() } }); } catch { /* closed */ } });
    await p.goto(`${server.url}/#/execucoes`); await p.locator("main h1").waitFor(); await p.waitForTimeout(700); return p;
  }, pop = (p: Page) => p.locator(".season-pop");
  await send("settings", { season: "on" });
  let p = await visit(); const context = p.context();
  await expect(pop(p)).toContainText("O tema de Natal chegou"); if (process.env.HARNESS_FOTOS) await p.screenshot({ path: `${process.env.HARNESS_FOTOS}/nova-aviso-chegou.png` });
  await p.getByRole("button", { name: "Entendi" }).click(); await expect(pop(p)).toHaveCount(0); await p.close();
  p = await visit(context); await expect(pop(p)).toHaveCount(0); await p.close();
  await send("settings", { season: "off" });
  // Closed, it does not come back, whatever the choice was. Another person, with the themes off, hears it once too.
  p = await visit(context); await expect(pop(p)).toHaveCount(0); await p.close();
  p = await visit(); const other = p.context(); await expect(pop(p)).toBeVisible(); await expect(pop(p)).toContainText("Você ainda não viu o tema de Natal"); await p.getByRole("button", { name: "Agora não" }).click(); await p.reload(); await p.waitForTimeout(1500); await expect(pop(p)).toHaveCount(0); await other.close();
  // Where it would cover something that can be used, it waits.
  p = await visit(await browser.newContext({ viewport: { width: 1100, height: 700 } })); await p.goto(`${server.url}/#/loja`); await p.locator(".front, .shelf").first().waitFor(); await p.waitForTimeout(1500);
  expect(await p.evaluate(() => { const e = document.querySelector<HTMLElement>(".season-pop"); if (!e || getComputedStyle(e).visibility !== "visible") return []; const m = e.getBoundingClientRect(); return [...document.querySelectorAll("main button, main a")].filter(x => { const b = x.getBoundingClientRect(); return b.width && b.left < m.right && b.right > m.left && b.top < m.bottom && b.bottom > m.top; }).map(x => x.textContent); })).toEqual([]); await p.context().close();
  p = await visit(await browser.newContext()); if (process.env.HARNESS_FOTOS) await p.screenshot({ path: `${process.env.HARNESS_FOTOS}/nova-aviso-perdeu.png` });
  await p.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(p.locator("html")).toHaveAttribute("data-season", "natal"); await expect(pop(p)).toHaveCount(0);
  await p.context().close(); await context.close();
});

test("Ano-novo: veste cada lugar com o desenho dele, no claro e no escuro, e a escolha de um lugar vale para todo tema", async ({ browser }) => {
  await send("settings", { season: "on", motion: "on" });
  const p = await (await browser.newContext({ viewport: { width: 1360, height: 860 } })).newPage(), broken: string[] = []; p.on("pageerror", e => broken.push(e.message));
  await p.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date("2027-01-02T12:00:00").getTime() } }); } catch { /* closed */ } });
  await p.goto(`${server.url}/#/`);
  await expect(p.locator("html")).toHaveAttribute("data-season", "ano-novo");
  await expect(p.locator(".party .friend")).toHaveCount(4); await expect(p.locator(".snowman, .santa-hat")).toHaveCount(0);
  // Where the person writes, the invitation waits for another screen.
  await expect(p.locator(".season-pop")).toBeHidden(); await p.evaluate(() => { location.hash = "#/execucoes"; }); await expect(p.locator(".season-pop")).toBeVisible();
  await expect(p.locator(".season-pop")).toContainText("O tema de Ano-novo chegou");
  const shot = async (name: string) => { if (process.env.HARNESS_FOTOS) { await p.waitForTimeout(900); await p.screenshot({ path: `${process.env.HARNESS_FOTOS}/ano-novo-${name}.png` }); } };
  await shot("aviso"); await p.getByRole("button", { name: "Entendi" }).click(); await p.evaluate(() => { location.hash = "#/"; }); await expect(p.locator(".party .friend")).toHaveCount(4); await shot("claro");
  await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await shot("escuro");
  await p.setViewportSize({ width: 390, height: 844 }); await shot("celular");
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await p.setViewportSize({ width: 1360, height: 860 }); await p.goto(`${server.url}/#/configuracoes/animacoes`);
  const piece = (name: string, how: string) => p.getByRole("group", { name: `${name}: como aparece`, exact: true }).getByRole("button", { name: how });
  await p.getByText("Escolher em cada lugar").click(); await piece("Paisagem do menu", "Escondido").click(); await expect(p.locator(".town")).toHaveCount(0); await shot("componentes");
  const saved = (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).settings.pieces;
  expect(saved).toBe("lugar.side=off");
  await piece("Paisagem do menu", "Animado").click(); await expect(p.locator(".town")).toHaveCount(1);
  expect(broken).toEqual([]); await p.context().close();
});

test("movimento: vem ligado mesmo com as animações do Windows desligadas, e cada escolha vale na hora e na abertura", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" }), calm = await context.newPage(), moving = () => calm.evaluate(() => document.getAnimations().filter(a => a.playState === "running").length + document.querySelectorAll("canvas[data-moving]").length);
  const falls = async () => { const look = async () => (await calm.screenshot({ caret: "hide" })).toString("base64"); const before = await look(); await calm.waitForTimeout(900); return before !== await look(); };
  await send("settings", { season: "on", motion: "on" });
  await calm.route("**/api/state", async route => { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date("2026-12-25T12:00:00").getTime() } }); });
  await calm.goto(`${server.url}/#/`); await calm.locator(".snowmen").waitFor();
  await expect.poll(moving).toBeGreaterThanOrEqual(4); expect(await falls()).toBe(true);
  await send("settings", { motion: "system" }); await calm.reload(); await calm.locator(".snowmen").waitFor(); await calm.waitForTimeout(1500);
  expect([await moving(), await falls()]).toEqual([0, false]);
  await expect(calm.locator("html")).toHaveAttribute("data-still", "");
  await send("settings", { motion: "on" }); await context.close();
});

test("enfeites: cada um se mexe de verdade, em toda tela, e a paisagem fica logo acima do pé do menu", async ({ browser }) => {
  await send("settings", { season: "on", motion: "on" });
  for (const [date, parts] of [["2026-12-25", [".mold-menu .lights", ".side-scene", ".snowmen"]], ["2026-12-31", [".side-scene", ".snowmen, .party"]]] as const) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 960 } }); // Below 930 the characters of the first page give their place.
    await p.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date(`${date}T12:00:00`).getTime() } }); } catch { /* closed */ } });
    // An animation can be “running” and the drawing stopped: only what is on the screen counts.
    const drawn = async (part: string) => { const box = (await p.locator(part).first().boundingBox())!, look = async () => (await p.screenshot({ clip: box, caret: "hide" })).toString("base64"), before = await look(); await p.waitForTimeout(700); return before !== await look(); };
    for (const route of ["", "projetos", "configuracoes"]) {
      await p.goto(`${server.url}/#/${route}`); await p.locator(".side-scene").waitFor();
      for (const part of parts) if (await p.locator(part).count()) { await expect(p.locator(part).first().locator("canvas[data-moving]")).toHaveCount(1); await expect(p.locator(part).first().locator("svg[data-palco]")).not.toHaveCount(0); expect(await drawn(part), `${part} em ${date}, ${route || "inicio"}`).toBe(true); }
      const scene = (await p.locator(".side-scene").boundingBox())!, low = (await p.locator(".mold-remind, .mold-foot").first().boundingBox())!;
      expect(low.y - scene.y - scene.height).toBeLessThan(20);
    }
    if (process.env.HARNESS_FOTOS) await p.screenshot({ path: `${process.env.HARNESS_FOTOS}/nova-paisagem-${date}.png` });
    await p.setViewportSize({ width: 1280, height: 440 }); await expect(p.locator(".side-scene")).toHaveCount(0);
    await p.close();
  }
});

test("barra da janela: só no programa, com busca pelo teclado, e a página só pede, nunca comanda", async ({ browser }) => {
  await open(""); await expect(page.locator(".title-bar")).toHaveCount(1); await expect(page.getByRole("button", { name: "Minimizar" })).toHaveCount(0);
  const own = await browser.newPage(); await own.addInitScript(() => { (window as any).primorionJanela = { barra: true }; (window as any).asked = []; window.open = ((url: string) => { (window as any).asked.push(url); return null; }) as typeof window.open; });
  await own.goto(`${server.url}/#/projetos`);
  await own.getByRole("button", { name: "Minimizar" }).click(); await own.getByRole("button", { name: "Maximizar" }).click();
  await own.evaluate(() => dispatchEvent(new CustomEvent("primorion-janela", { detail: true })));
  await expect(own.getByRole("button", { name: "Restaurar" })).toBeVisible();
  await own.getByRole("button", { name: "Fechar a janela" }).click();
  expect(await own.evaluate(() => (window as any).asked)).toEqual(["minimizar", "maximizar", "esconder"].map(w => `http://acao.harness/${w}`));
  await own.keyboard.press("Control+k"); await own.keyboard.type("apar"); await own.keyboard.press("Enter");
  await expect(own).toHaveURL(/configuracoes\/aparencia$/);
  await own.getByRole("button", { name: "Voltar" }).first().click(); await expect(own).toHaveURL(/projetos$/);
  await own.close();
});

test("com uma caixa aberta, a janela continua obedecendo, e o que está atrás não", async ({ browser }) => {
  const own = await browser.newPage(); await own.addInitScript(() => { (window as any).primorionJanela = { barra: true }; (window as any).asked = []; window.open = ((url: string) => { (window as any).asked.push(url); return null; }) as typeof window.open; });
  await own.goto(`${server.url}/#/projetos/novo`); const box = own.getByRole("dialog"); await expect(box).toBeVisible();
  for (const name of ["Minimizar", "Maximizar", "Fechar a janela"]) await own.getByRole("button", { name }).click();
  await own.locator(".mold-way").dispatchEvent("mousedown", { button: 0 });
  expect(await own.evaluate(() => (window as any).asked)).toEqual(["minimizar", "maximizar", "esconder", "arrastar"].map(w => `http://acao.harness/${w}`));
  expect(await own.evaluate(() => [".shell", ".mold-way", ".mold-brand"].map(s => document.querySelector<HTMLElement>(s)!.inert))).toEqual([true, true, true]);
  expect(await own.evaluate(() => { const d = document.querySelector("dialog")!.getBoundingClientRect(), bar = document.querySelector(".title-bar")!.getBoundingClientRect(); return d.top >= bar.bottom && d.bottom <= innerHeight; })).toBe(true);
  await own.keyboard.press("Escape"); await expect(box).toHaveCount(0);
  expect(await own.evaluate(() => document.querySelector<HTMLElement>(".shell")!.inert)).toBe(false);
  // A link of a box goes out through the program, one time, and the address can be copied with the box still open.
  await own.context().grantPermissions(["clipboard-read", "clipboard-write"]); await own.goto(`${server.url}/#/mcps/conectar-github`); await own.evaluate(() => { (window as any).asked = []; });
  await own.getByRole("link", { name: "Página oficial" }).click(); expect(await own.evaluate(() => (window as any).asked)).toEqual([expect.stringMatching(/^https:\/\/github\.com\//)]);
  await expect(own.locator(".toast")).toContainText("Abrindo github.com no seu navegador."); if (process.env.HARNESS_FOTOS) await own.screenshot({ path: `${process.env.HARNESS_FOTOS}/nova-link.png` });
  await own.getByRole("button", { name: "Copiar o endereço" }).click(); await expect(own.locator(".toast")).toContainText("Endereço copiado."); expect(await own.evaluate(() => navigator.clipboard.readText())).toMatch(/^https:\/\/github\.com\//); await own.close();
});

test("abre toda tela no computador e no celular", async () => {
  test.setTimeout(180_000);
  await open("");
  await expect(page.getByRole("heading", { name: "Conte o que você quer construir." })).toBeVisible();
  // Without a project, the person can already ask. What is missing comes next, and the request is not lost.
  await photo("vazio"); await page.getByLabel("Escreva para a IA").fill("Criar um site para a padaria"); await page.getByRole("button", { name: "Criar o projeto", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Novo projeto" })).toContainText("Criar um site para a padaria"); await photo("vazio-pedido"); await page.keyboard.press("Escape");
  await expect(page.getByLabel("Escreva para a IA")).toHaveValue("Criar um site para a padaria"); await page.getByLabel("Escreva para a IA").fill("");
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 768 });
    for (const route of ["", "painel", "projetos", "execucoes", "workflows", "agentes", "skills", "mcps", "erros", "diagnostico", "configuracoes", "configuracoes/aparencia", "configuracoes/animacoes", "configuracoes/ias", "configuracoes/backup", "configuracoes/atualizacao", "ajuda", "novidades", "loja", "loja/agentes", "loja/meus-itens", "loja/seguranca", "loja/banco-sem-susto"]) {
      await open(route);
      expect(await page.locator("main").innerText(), route).not.toMatch(/undefined|NaN|\[object/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route} em ${width}`).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });
});

test("início e projetos: dizem o que falta, o pedido escrito não se perde, e cada forma de ver mostra o mesmo", async () => {
  const names = ["Loja Aurora", "Central de notas", "Agenda da clínica"];
  for (const [i, name] of names.entries()) { mkdirSync(folder(`nova-${i}`), { recursive: true }); await send("projects", { name, description: "", rootPath: folder(`nova-${i}`), workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, checks: [], mainKind: "completo", parts: [] }); }
  await open("");
  await expect(page.getByRole("heading", { name: /Está tudo em dia\.$/ })).toBeVisible();
  await page.getByLabel("Escreva para a IA").fill("Criar a busca por etiqueta"); await page.getByRole("button", { name: "Novo pedido", exact: true }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByRole("heading", { name: "Novo pedido" })).toBeVisible();
  expect(await form.locator("input, textarea").evaluateAll(all => all.map(e => (e as HTMLInputElement).value))).toContain("Criar a busca por etiqueta");
  await photo("pedido");
  await form.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByLabel("Escreva para a IA")).toHaveValue("Criar a busca por etiqueta");
  // Two runs of one project: one waits a decision, the other was not started.
  const run = async (title: string) => {
    await open(""); await page.getByLabel("Escreva para a IA").fill(title); await page.getByRole("button", { name: "Novo pedido", exact: true }).click(); await form.getByLabel("Projeto", { exact: true }).selectOption({ label: "Loja Aurora" });
    await form.getByText("Quem trabalha, limites e modo", { exact: true }).click(); await form.getByLabel("Como fazer").selectOption("simulation"); await form.getByLabel("Pronto quando").fill("Funciona"); await form.getByRole("button", { name: "Guardar para depois" }).click();
    await expect(page.getByRole("heading", { name: new RegExp(title) })).toBeVisible();
  };
  await run("Tela de login");
  await page.getByRole("button", { name: "Iniciar pedido" }).click();
  await expect(page.getByRole("button", { name: "Aprovar", exact: true })).toBeVisible();
  await photo("execucao");
  await run("Cadastro de produtos");
  await open("");
  const card = page.getByRole("region", { name: "Precisa de você" }).getByRole("listitem");
  await expect(card.filter({ hasText: "Tela de login" })).toContainText("Ficou pronto e espera a sua aprovação.");
  await expect(card.filter({ hasText: "Cadastro de produtos" })).toContainText("Ainda não começou.");
  await photo("inicio");
  await open("projetos");
  await expect(page.locator(".projetos-card").filter({ hasText: "Loja Aurora" })).toContainText(/Resultado pronto para aprovar[^]*Tela de login\. E mais 1 espera você/);
  await photo("projetos");
  await page.getByRole("button", { name: "Lista", exact: true }).click(); await photo("lista");
  const lines = page.locator(".projetos-list > li"); await expect(lines).toHaveCount(3); await page.getByLabel("Ordenar por", { exact: true }).selectOption("name"); await expect(lines.first()).toContainText("Agenda da clínica");
  await page.reload(); await expect(lines).toHaveCount(3); await page.getByLabel("Buscar projeto").fill("CLINICA"); await expect(lines).toHaveCount(1); await page.getByLabel("Buscar projeto").fill("");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await photo("escuro");
  await expect(page.getByText(/interface antiga/i)).toHaveCount(0);
});

test("loja: vitrine, busca e filtros que se somam, e um clique desfaz tudo", async () => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await open("");
  // One place in the menu for each screen.
  const menu = page.getByRole("navigation", { name: "Principal" }), here = () => menu.locator("[aria-current=page]");
  await menu.getByRole("link", { name: "Estúdio" }).click(); await expect(page).toHaveURL(/#\/workflows$/); await expect(here()).toHaveText("Estúdio");
  await menu.getByRole("link", { name: "Loja", exact: true }).click(); await expect(here()).toHaveText("Loja"); await photo("loja");
  // Going and coming never adds a name to the way that is written on top.
  const way = page.locator(".mold-way li"); for (let i = 0; i < 5; i++) { await menu.getByRole("link", { name: "Estúdio" }).click(); await expect(way).toHaveText([/^Estúdio/]); await menu.getByRole("link", { name: "Loja", exact: true }).click(); await expect(way).toHaveText([/^Loja$/]); }
  await expect(page.getByRole("region", { name: "Destaques" })).toBeVisible();
  // Every shelf ends where the page ends, on any width.
  for (const width of [1366, 1920, 2560, 1100, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(async () => {
      const gaps = await page.locator(".store-row .shelf").evaluateAll(all => all.map(shelf => {
        const cards = [...shelf.children].map(e => e.getBoundingClientRect()).filter(b => b.width > 0), first = cards[0]!;
        return Math.abs(shelf.getBoundingClientRect().right - Math.max(...cards.filter(b => Math.abs(b.y - first.y) < 6).map(b => b.right)));
      }));
      expect(gaps.length).toBeGreaterThan(3); expect(Math.max(...gaps), `largura ${width}`).toBeLessThan(3);
    }).toPass({ timeout: 4000 });
  }
  // Every highlight has the same size, so the page under it does not jump.
  for (const width of [1920, 1366, 1120, 900, 420]) { await page.setViewportSize({ width, height: 900 }); const sizes = new Set<string>(); for (const n of [1, 2, 3, 4, 5, 6, 7]) { await page.getByRole("button", { name: new RegExp(`^Destaque ${n}:`) }).click(); await page.waitForTimeout(150); if (width === 1366) await photo(`destaque-${n}`); sizes.add(await page.locator(".front").evaluate(f => [f, f.querySelector(".front-art")!.firstElementChild!].map(e => [(e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight].join("x")).join(" "))); expect(await page.locator(".front").evaluate(f => f.scrollHeight - f.clientHeight)).toBeLessThan(2); } expect([...sizes], `largura ${width}`).toHaveLength(1); }
  await page.setViewportSize({ width: 1366, height: 768 });
  // The first highlight is always the Loja itself. The item of the others changes with the week, and the call stays.
  for (const [n, call] of [[1, "Deixe o Primorion do seu jeito"], [2, "Mais um par de olhos antes de aprovar"], [3, "Troque a cor do seu dia"], [4, "Sua tela se explica sozinha?"]] as const) { await page.getByRole("button", { name: new RegExp(`^Destaque ${n}:`) }).click(); await expect(page.getByRole("region", { name: "Destaques" }).getByRole("heading")).toHaveText(call); }
  // The kinds are filters of the same screen: what was typed stays, and the page does not arrive again.
  const cards = page.locator(".offer"), kind = (name: string) => page.getByRole("group", { name: "Tipo" }).getByRole("button", { name }), search = page.getByLabel("Buscar na Loja"), why = page.getByLabel("Categoria"), lacking = page.getByRole("button", { name: "Esconder instalados" }), front = page.getByRole("region", { name: "Destaques" });
  await page.locator(".page").evaluate(e => { (e as any).same = true; });
  await search.fill("banco"); await expect(front).toHaveCount(0); const all = await cards.count(); expect(all).toBeGreaterThan(2);
  await kind("Skills").click(); await expect(page).toHaveURL(/loja\/skills$/); await expect(search).toHaveValue("banco"); await expect(cards).toHaveCount(1);
  expect(await page.locator(".page").evaluate(e => (e as any).same)).toBe(true); expect(await page.title()).toBe("Skills · Loja · Primorion");
  await search.fill(""); await expect(front).toBeVisible(); await expect(cards).toHaveCount(11);
  // The banner is of the whole Loja: the same element, in the same slide and the same place, whatever is filtered. Only what is under it changes.
  await front.getByRole("button", { name: /^Destaque 3:/ }).click(); const said = await front.getByRole("heading").textContent(); await front.evaluate(e => { (e as any).same = true; });
  for (const name of ["Temas", "Agentes", "Skills", "Fluxos", "MCPs"]) { await kind(name).click(); await expect(kind(name)).toHaveAttribute("aria-pressed", "true"); await expect(front.getByRole("heading")).toHaveText(said!); expect(await front.evaluate(e => (e as any).same), name).toBe(true); await photo(`loja-${name}`); }
  await lacking.click(); await expect(front.getByRole("heading")).toHaveText(said!); await lacking.click();
  // The cards come in without walking: a click made right after the filter hits the one that was seen.
  await kind("Temas").click(); await expect(kind("Temas")).toHaveAttribute("aria-pressed", "true"); await expect(page).toHaveURL(/loja\/temas$/); const at = () => cards.nth(3).evaluate(e => Math.round(e.getBoundingClientRect().top * 10)), first = await at(); for (let i = 0; i < 6; i++) { expect(await at()).toBe(first); await page.waitForTimeout(40); }
  // Any item, of any kind, opens in a box over the Loja. Closing it leaves the filter, the height of the page and the address as they were.
  for (const [name, link] of [["Temas", ""], ["Agentes", ""], ["Skills", ""], ["Fluxos", ""], ["MCPs", ""]] as const) {
    await kind(name).click(); await expect(kind(name)).toHaveAttribute("aria-pressed", "true"); await expect(page.locator(".store-row h2").first()).not.toHaveText("Comece por aqui"); const card = cards.nth(3), title = (await card.locator(".about b").textContent())!, url = page.url(); await card.locator(".offer-open").scrollIntoViewIfNeeded(); const high = () => page.evaluate(() => [document.querySelector(".body")!.scrollTop, document.querySelector("main")!.scrollTop, scrollY].join()), was = await high();
    await card.locator(".offer-open").click(); const box = page.getByRole("dialog", { name: `${link}${title}` }); await expect(box).toBeVisible(); await photo(`loja-caixa-${name}`); expect(page.url()).toBe(url); await expect(kind(name)).toHaveAttribute("aria-pressed", "true");
    if (name !== "MCPs") { await box.locator(".offer-open").first().click(); const back = page.getByRole("button", { name: "Voltar ao anterior" }); await expect(back).toBeVisible(); await expect(page.getByRole("dialog")).toHaveCount(1); await back.click(); await expect(box).toBeVisible(); }
    await page.getByRole("dialog").getByRole("button", { name: "Fechar", exact: true }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); expect(page.url()).toBe(url); expect(await high(), name).toBe(was);
  }
  await kind("MCPs").click(); await expect(page.locator(".mold-way")).toHaveText(/Loja\s*\/?\s*MCPs$/); await kind("Agentes").click();
  await expect(why.locator("option", { hasText: "Temas animados" })).toHaveCount(0);
  await kind("Tudo").click(); await why.selectOption({ label: "Banco de dados" }); await expect(cards).toHaveCount(8); await expect(page.getByRole("status").filter({ hasText: "8 itens" })).toBeVisible();
  await kind("Temas").click(); await expect(cards).toHaveCount(11); await why.selectOption({ label: "Temas animados" }); await expect(cards).toHaveCount(8); await expect(page.locator(".offer .moves")).toHaveCount(8); await photo("loja-filtros");
  await search.fill("nada disso"); await expect(page.getByText("Nada encontrado")).toBeVisible(); await page.getByRole("button", { name: "Limpar", exact: true }).click(); await expect(search).toHaveValue(""); await expect(front).toBeVisible();
  await kind("Agentes").click(); const agents = await cards.count(); await lacking.click(); expect(await cards.count()).toBeLessThan(agents); await expect(page.locator(".offer .has")).toHaveCount(0); await lacking.click();
  await kind("Tudo").click(); await search.fill("SEGURANCA revisao"); await expect(cards).toHaveCount(1); await expect(cards).toContainText("Com revisão de segurança");
  // The cover shows the real steps, with the person before the end. An agent is a piece like the others, and never a face.
  await open("loja/fluxos"); const steps = page.locator(".offer", { hasText: "Com revisão de segurança" }).locator(".flow-card"); await expect(steps).toHaveText(["Planejamento", "Implementar", "Testes", "Revisão", "Segurança", "Você", "Pronto"]);
  expect(await steps.locator("b").evaluateAll(all => all.filter(b => b.scrollWidth > b.clientWidth).map(b => b.textContent))).toEqual([]);
  // Cards or a list, remembered on this computer; the first page of the Loja has only its shelves.
  const view = (name: string) => page.getByRole("group", { name: "Forma de ver" }).getByRole("button", { name }); await view("Lista").click(); await expect(page.locator(".offer.line")).toHaveCount(7); await page.reload(); await expect(page.locator(".offer.line")).toHaveCount(7); await view("Cartões").click(); await expect(page.locator(".offer.line")).toHaveCount(0);
  await kind("MCPs").click(); await expect(page).toHaveURL(/loja\/mcps$/); await expect(cards.first()).toContainText("Em teste"); await expect(cards.first().getByRole("button", { name: /^Instalar / })).toBeVisible();
  await front.getByRole("button", { name: "Comece por aqui" }).click(); await expect(page).toHaveURL(/#\/loja$/); await expect(page.getByRole("heading", { name: "Comece por aqui" })).toBeInViewport(); await expect(view("Lista")).toHaveCount(1); await view("Cartões").click();
});
test("pé do menu: um botão com o que é do programa, pelo clique e pelo teclado", async () => {
  await open("projetos"); const foot = page.getByRole("button", { name: "Configurações, diagnóstico, ajuda e novidades" }), box = page.locator(".mold-more");
  await expect(box).toHaveCount(0); await foot.click(); await expect(box.getByRole("link")).toHaveCount(4); await expect(foot).toContainText(/Versão \d/); await photo("pe");
  await page.keyboard.press("ArrowDown"); await expect(box.getByRole("link", { name: "Diagnóstico" })).toBeFocused(); await page.keyboard.press("Escape"); await expect(box).toHaveCount(0); await expect(foot).toBeFocused();
  await foot.click(); await page.locator("main h1").click(); await expect(box).toHaveCount(0);
  for (const [name, url] of [["Configurações", /configuracoes$/], ["Diagnóstico", /configuracoes\/diagnostico$/], ["Ajuda", /ajuda$/], ["Novidades", /novidades$/]] as const) { await foot.click(); await box.getByRole("link", { name }).click(); await expect(page).toHaveURL(url); await expect(box).toHaveCount(0); await expect.poll(() => page.title()).toContain(name); }
});
test("experimentar um tema: veste a tela por alguns segundos, sem o de época, e não salva nada", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } }), p = await context.newPage(), saved = async () => { const s = (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).settings; return [s.colours, s.season, s.themes]; };
  await send("settings", { season: "on" }); const kept = await saved();
  await p.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...await r.json(), now: new Date("2026-12-25T12:00:00").getTime() } }); } catch { /* closed */ } });
  await p.goto(`${server.url}/#/loja/tema-hacker`); await expect(p.locator("html")).toHaveAttribute("data-season", "natal");
  const brand = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--brand").trim()), before = await brand();
  await p.getByRole("button", { name: "Experimentar no programa" }).click();
  const bar = p.locator(".trial-bar"); await expect(bar).toContainText("Experimentando Hacker, sem o tema de Natal"); await expect(p.locator("html")).not.toHaveAttribute("data-season", /./); expect(await brand()).not.toBe(before);
  await p.goto(`${server.url}/#/`); await expect(p.locator(".body > .tinted, .body canvas").first()).toBeAttached(); await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "Voltar agora" }).click(); await expect(bar).toHaveCount(0); await expect(p.locator("html")).toHaveAttribute("data-season", "natal"); expect(await brand()).toBe(before);
  // It also comes back alone.
  await p.goto(`${server.url}/#/loja/tema-fada`); await p.getByRole("button", { name: "Experimentar no programa" }).click(); await expect(bar).toBeVisible(); await expect(bar).toHaveCount(0, { timeout: 17_000 }); expect(await brand()).toBe(before);
  expect(await saved()).toEqual(kept); await context.close();
});
test("loja: o instalador traz junto o que falta, uma vez só, e Meus itens abre, exporta e remove", async () => {
  await open("loja/agentes");
  await page.getByLabel("Buscar na Loja").fill("tabelas");
  await page.getByRole("button", { name: "Instalar Cuidado com o banco", exact: true }).click();
  // An item of the Loja goes in at once. The installer is only for a file that came from outside.
  await expect(page.locator(".toast")).toContainText("Cuidado com o banco: instalado. Veio junto: Banco sem susto."); await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Instalar Cuidado com o banco", exact: true })).toHaveCount(0);
  await open("loja/meus-itens");
  const row = (name: string) => page.locator(".mine-card", { hasText: name });
  await expect(row("Banco sem susto").first()).toBeVisible(); await expect(row("Caçador de lentidão")).toHaveCount(0); await photo("meus-itens");
  // The seal says when it is no longer as it came, and one click takes it back.
  await expect(row("Cuidado com o banco").locator(".seal")).toHaveText("Oficial");
  const state = await page.evaluate(async () => (await fetch("/api/state", { headers: { Authorization: `Bearer ${document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')!.content}` } })).json()) as any, bank = state.agents.find((a: any) => a.body.name === "Cuidado com o banco");
  await send("agents", { id: bank.id, expectedVersion: bank.version, body: { ...bank.body, instructions: "Outra coisa." } }); await page.reload();
  await expect(row("Cuidado com o banco").locator(".seal")).toHaveText("Editado"); await page.getByRole("button", { name: "Voltar ao original: Cuidado com o banco" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Voltar ao original" }).click(); await expect(row("Cuidado com o banco").locator(".seal")).toHaveText("Oficial");
  await page.getByLabel("De onde veio").selectOption({ label: "Loja ou arquivo" }); await expect(row("Planejamento")).toHaveCount(0); await expect(row("Banco sem susto").first()).toBeVisible(); await page.getByLabel("De onde veio").selectOption({ label: "Todos" });
  // What something still uses does not leave, and the reason is told.
  const leave = async (name: string, also = false) => { await page.getByRole("button", { name: `Desinstalar ${name}` }).first().click(); if (also) await page.getByRole("dialog").getByRole("checkbox").check(); await page.getByRole("dialog").getByRole("button", { name: "Desinstalar" }).click(); };
  // It says where it is used before leaving, and the flow without which a step would stop holds the agent.
  await page.getByRole("button", { name: "Desinstalar Banco sem susto" }).first().click(); await expect(page.getByRole("dialog")).toContainText("Está em uso aqui"); await expect(page.getByRole("dialog").locator(".used-in")).toContainText("Cuidado com o banco"); await photo("desinstalar-em-uso"); await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
  // From the Loja itself: the card takes the agent and what came with it, and the item can be installed again.
  await open("loja/agentes"); await leave("Cuidado com o banco", true); await expect(page.getByRole("button", { name: "Instalar Cuidado com o banco", exact: true })).toBeVisible(); await expect(page.getByRole("dialog")).toHaveCount(0);
  await open("loja/meus-itens"); await expect(row("Banco sem susto")).toHaveCount(0);
  // From the page of a theme in use.
  await open("loja/tema-hacker"); await page.getByRole("button", { name: "Instalar", exact: true }).first().click(); await page.locator(".item-do").getByRole("button", { name: "Usar agora" }).click(); await expect(page.locator(".item-do")).toContainText("Em uso"); await page.waitForTimeout(2600); expect(await page.locator(".page").evaluate(e => { let least = 1; for (let at: Element | null = e; at; at = at.parentElement) least = Math.min(least, Number(getComputedStyle(at).opacity)); return least; })).toBe(1); await photo("tema-hacker");
  await page.getByRole("button", { name: "Desinstalar", exact: true }).click(); const sure = page.getByRole("dialog", { name: /^Desinstalar / }); await expect(sure).toContainText("volta às cores do Primorion"); await sure.getByRole("button", { name: "Desinstalar" }).click();
  await expect(page.locator(".item-do").getByRole("button", { name: "Instalar" })).toBeVisible();
});
test("temas: um desenho em SVG entra como enfeite, vai junto no arquivo, e o que não é só desenho é recusado", async () => {
  const news = page.locator(".season-pop"); await page.addLocatorHandler(news, () => news.locator(".ghost").click()); await open("loja/criar-tema"); await page.getByLabel("Nome do tema").fill("Com desenho"); await page.getByRole("tab", { name: "Em cima do símbolo" }).click();
  const give = (body: string) => page.getByLabel("Em cima do símbolo: arquivo do desenho").setInputFiles({ name: "gato.svg", mimeType: "image/svg+xml", buffer: Buffer.from(body) }), top = page.locator(".stage .topper");
  await give('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><script>window.entrou = 1</script><path d="M0 0h40v40z"/></svg>');
  await expect(page.locator("main").getByRole("alert").first()).toBeInViewport(); await expect(top).toHaveCount(0); await photo("desenho-recusado");
  await give('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M8 18V6l8 6h8l8-6v12a12 12 0 0 1-24 0z" fill="#f2b84b"/><circle cx="15" cy="20" r="2"/></svg>');
  await expect(top.locator('path[fill="#f2b84b"]')).toHaveCount(1); await photo("desenho-proprio"); await page.getByRole("button", { name: "Salvar e usar" }).click();
  const row = page.locator(".mine-card", { hasText: "Com desenho" }); await expect(row).toContainText("Em uso"); await row.getByRole("button", { name: "Exportar" }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Salvar arquivo" }).click()]), text = readFileSync((await file.path())!, "utf8");
  expect(text).not.toContain("<svg"); expect(text).toContain("M8 18V6"); expect(await page.evaluate(() => "entrou" in window)).toBe(false);
  await row.getByRole("button", { name: /^Excluir/ }).click(); await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click(); await expect(row).toHaveCount(0);
  await page.getByLabel("Arquivo de um item do Primorion").setInputFiles({ name: "x.ptema", mimeType: "application/json", buffer: Buffer.from(text) }); const box = page.getByRole("dialog", { name: "Instalador do Primorion" });
  await expect(box).toContainText("Em cima do símbolo: Desenho próprio"); await box.getByRole("button", { name: "Instalar", exact: true }).click(); await box.getByRole("button", { name: "Fechar" }).last().click(); await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: /^Desinstalar/ }).click(); await page.getByRole("dialog").getByRole("button", { name: "Desinstalar" }).click(); await expect(row).toHaveCount(0); await page.removeLocatorHandler(news);
});
test("temas: criar, usar no programa inteiro, exportar, remover e instalar de volta pelo arquivo", async () => {
  await open("loja/criar-tema");
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
  const before = await bg(), dark = await page.evaluate(() => document.documentElement.dataset.theme === "dark");
  await page.getByLabel(`Texto, ${dark ? "no escuro" : "no claro"}`).fill(dark ? "#202224" : "#f0f0f0");
  await expect(page.getByText(/O texto quase some/)).toBeVisible(); await page.getByRole("button", { name: "Corrigir para mim" }).click(); await expect(page.getByText(/Dá para ler bem/)).toBeVisible();
  await page.getByLabel(`Fundo, ${dark ? "no escuro" : "no claro"}`).fill(dark ? "#101a10" : "#f0fff0");
  await page.getByLabel("Nome do tema").fill("Tarde de chuva"); 
  const place = async (name: string) => { await page.getByRole("tab", { name }).click(); await page.locator(".wear-groups details").evaluateAll(all => all.forEach(d => { (d as HTMLDetailsElement).open = true; })); };
  await place("Partículas"); await page.getByRole("group", { name: "Partículas", exact: true }).getByRole("button", { name: "Bolhas" }).click(); await page.getByRole("group", { name: "Partículas: quantidade" }).getByRole("button", { name: "Muitas" }).click();
  await place("Rodapé do Início"); await page.getByRole("group", { name: "Rodapé do Início", exact: true }).getByRole("button", { name: "Ondas" }).click(); await place("Em cima do símbolo"); await page.getByRole("group", { name: "Em cima do símbolo", exact: true }).getByRole("button", { name: "Coroa" }).click(); await page.getByLabel("Cor: Em cima do símbolo").fill("#ffcc00");
  await expect(page.locator(".stage .wave")).toHaveCount(3); await expect(page.locator(".stage .topper.coroa")).toBeVisible(); await expect(page.locator(".stage canvas")).toBeVisible(); await photo("criar-tema");
  await page.getByRole("button", { name: "Salvar e usar" }).click();
  await expect.poll(bg).toBe(dark ? "#101a10" : "#f0fff0"); await page.reload(); await expect.poll(bg).toBe(dark ? "#101a10" : "#f0fff0");
  const row = page.getByRole("article", { name: "Tarde de chuva", exact: true }); await expect(row).toContainText("Em uso");
  await row.getByRole("button", { name: "Exportar" }).click(); await page.getByLabel("Seu nome").fill("Ana");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Salvar arquivo" }).click()]);
  expect(file.suggestedFilename()).toBe("Tarde de chuva.ptema"); const saved = (await file.path())!;
  await row.getByRole("button", { name: "Excluir" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await expect(row).toHaveCount(0); await expect.poll(bg).toBe(before);
  const give = (name: string, body: Buffer) => page.getByLabel("Arquivo de um item do Primorion").setInputFiles({ name, mimeType: "application/json", buffer: body });
  await give("Tarde.ptema", readFileSync(saved)); const box = page.getByRole("dialog", { name: "Instalador do Primorion" });
  await expect(box).toContainText("Por Ana"); await expect(box).toContainText("Muda as cores e os enfeites. Não roda nada."); await expect(box).toContainText("Rodapé do Início: Ondas"); await photo("instalar-arquivo");
  await box.getByRole("button", { name: "Instalar", exact: true }).click(); await box.getByRole("button", { name: "Usar agora" }).click();
  await expect.poll(bg).toBe(dark ? "#101a10" : "#f0fff0"); await expect(row).toContainText("De um arquivo, por Ana");
  await give("Tarde.ptema", readFileSync(saved)); await expect(box).toContainText("Já existe um tema com esse nome aqui"); await box.getByRole("button", { name: "Manter os dois" }).click(); await box.getByRole("button", { name: "Fechar" }).last().click();
  await expect(page.getByRole("article", { name: "Tarde de chuva 2", exact: true })).toHaveCount(1);
  await give("foto.json", Buffer.from("não é um item")); await expect(box.getByRole("alert")).toContainText("Não consegui ler este arquivo"); expect(problems.splice(0).every(p => p.includes("400") || p.includes("422"))).toBe(true); await box.getByRole("button", { name: "Fechar" }).last().click();
  // Out of the time of the year, the pieces of the theme are on the screen.
  await send("settings", { season: "off", setup: "feita" }); await page.goto(`${server.url}/#/`); await page.reload(); await expect(page.locator(".body > .tinted .wave").first()).toBeVisible(); await expect(page.locator(".mold-brand .topper.coroa")).toBeVisible();
  await send("settings", { colours: "", season: "on" });
});
test("dois cliques em um arquivo: o programa entrega, e o instalador aparece em qualquer tela", async () => {
  const at = `${folder("alfa")}/Revisor.pagente`; writeFileSync(at, JSON.stringify({ format: "primorion-item", schema: 1, kind: "agente", name: "Revisor rápido", author: "João", about: "Revisor", body: { name: "Revisor rápido", role: "Revisor", instructions: "# Passos\n\nLeia tudo.", skills: [], mcps: [], bindings: [{ provider: "codex", model: "x" }], permissions: { read: "allow", write: "deny", network: "allow" } } }));
  // The program opens a window only for the installer. The other screens do not take the file.
  await open("ajuda"); server.receive(at); await page.reload(); await page.waitForTimeout(500); const box = page.getByRole("dialog", { name: "Instalador do Primorion" }); await expect(box).toHaveCount(0);
  const asked: string[] = []; await page.exposeFunction("pediu", (u: string) => { asked.push(u); }); await page.addInitScript(() => { window.open = u => { (window as any).pediu(String(u)); return null; }; });
  await page.goto(`${server.url}/?caixa#/instalador`); await expect(box).toContainText("Revisor rápido"); await expect(box).toContainText("não passou por nenhuma conferência"); await expect(page.getByRole("navigation")).toHaveCount(0);
  expect(asked).toContain("http://acao.harness/caixa-pronta"); await photo("caixa");
  await box.getByRole("button", { name: "Agente Revisor rápido" }).click(); await expect(box).toContainText("Leia tudo.");
  await box.getByRole("button", { name: "Instalar", exact: true }).click(); await box.getByRole("button", { name: "Ver na Biblioteca" }).click(); await expect.poll(() => asked).toContain("http://acao.harness/abrir/agentes/revisor-rapido");
  writeFileSync(at, "quebrado"); server.receive(at); await page.evaluate(() => dispatchEvent(new Event("primorion-arquivo"))); await expect(box.getByRole("alert")).toContainText("Não consegui ler este arquivo"); problems.splice(0);
  await box.getByRole("button", { name: "Fechar" }).last().click(); await expect.poll(() => asked).toContain("http://acao.harness/fechar-caixa"); await page.goto(`${server.url}/#/ajuda`); await page.reload();
});
test("projeto e pedido: as partes abrem, o pedido vem preenchido, e a decisão fica à vista", async () => {
  await open("projetos"); await page.getByRole("button", { name: "Cartões" }).click();
  await page.locator(".projetos-card").filter({ hasText: "Loja Aurora" }).getByRole("button", { name: /^Loja Aurora/ }).click();
  await expect(page.getByRole("heading", { name: "Esperando você neste projeto" })).toBeVisible(); await photo("projeto");
  await page.getByLabel("Escreva para a IA").fill("Recuperar senha"); await page.getByRole("button", { name: "Fazer um pedido", exact: true }).click();
  await expect(page.getByRole("dialog").locator("input, textarea").first()).toBeVisible();
  expect(await page.getByRole("dialog").locator("input, textarea").evaluateAll(all => all.map(e => (e as HTMLInputElement).value))).toContain("Recuperar senha");
  await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
  for (const tab of ["Documentos", "Configurar", "Pedidos"]) { await page.getByRole("tab", { name: tab }).click(); await photo(`projeto-${tab.slice(0, 4)}`); expect(await page.locator("main").innerText()).not.toMatch(/undefined|NaN|\[object/); }
  await page.getByRole("button", { name: "Ver o resultado: Tela de login" }).click();
  await expect(page.getByRole("button", { name: "Aprovar", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Pedido e limites" }).click();
  await expect(page.getByRole("heading", { name: "Pronto quando" })).toBeVisible(); await photo("execucao-aberta");
  await page.getByRole("button", { name: "Aprovar", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Aprovar" }).click();
  await expect(page.getByRole("button", { name: "Aprovar", exact: true })).toHaveCount(0);
  await open("execucoes"); await photo("execucoes");
  await page.getByRole("button", { name: "Esperando você" }).click();
  await expect(page.locator(".runs-table tbody tr")).toHaveCount(1);
  await page.getByLabel("Buscar pedido").fill("nada disso"); await page.getByRole("button", { name: "Limpar os filtros" }).click();
  await expect(page.locator(".runs-table tbody tr")).toHaveCount(2);
  await open("painel"); await photo("painel"); await open("configuracoes/ias"); await photo("config-ias"); await open("configuracoes"); await photo("config");
  await open("novidades"); await expect(page.locator(".release").first()).toContainText("Você está aqui"); await photo("novidades");
  expect(await page.locator("main").innerText()).not.toMatch(/—|\*\*/);
});
test("fluxos da Loja: cada um roda do começo ao fim na simulação e espera a aprovação", async () => {
  const headers = { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, call = async (path: string, body?: object) => { const r = await fetch(`${server.url}/api/${path}`, { headers, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(`${path}: ${await r.text()}`); return r.json() as any; };
  for (const id of ["ajuste-rapido", "corrigir-um-erro", "com-seguranca", "mexer-no-banco", "antes-de-publicar"]) {
    const flow = await call(`store/${id}/install`, {}), team = [...new Set(flow.body.nodes.flatMap((n: any) => n.agentId ?? []))];
    const project = await call("projects", { name: `Fluxo ${id}`, description: "", rootPath: "", workflowId: flow.id, team, allowAgents: false, checks: [] });
    const made = await call("runs", { projectId: project.id, title: id, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true }), run = made.run?.id ?? made.id;
    let now = await call(`runs/${run}/advance`, {}); expect(now.run.state, id).toBe("AWAITING_APPROVAL");
    now = await call(`runs/${run}/decide`, { decision: "approved", reason: "ok", fingerprint: now.fingerprint }); if (now.run.state !== "COMPLETED") now = await call(`runs/${run}/advance`, {});
    expect(now.run.state, id).toBe("COMPLETED"); expect(now.stages.length, id).toBeGreaterThanOrEqual(flow.body.nodes.filter((n: any) => ["agent", "gate", "review"].includes(n.kind)).length);
  }
});

test("sem nenhuma IA: o pedido fica guardado, o pedido não começa, e um botão leva até a ativação", async () => {
  mkdirSync(folder("nova-sem-ia"), { recursive: true });
  await send("projects", { name: "Sem IA", description: "", rootPath: folder("nova-sem-ia"), workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] });
  await open("execucoes");
  await page.getByRole("button", { name: "Novo pedido" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Projeto", { exact: true }).selectOption({ label: "Sem IA" });
  await dialog.getByLabel("O que você quer").fill("Uma tela"); await dialog.getByLabel("Nome curto").fill("Tela sem IA"); await dialog.getByLabel("Pronto quando").fill("Abre");
  await expect(dialog.getByText("Falta ativar uma IA neste computador.")).toBeVisible();
  await expect(dialog).not.toContainText("npm run");
  await expect(dialog.getByRole("button", { name: "Criar e começar" })).toHaveCount(0); await dialog.getByRole("button", { name: "Guardar pedido" }).click();
  await expect(page.getByRole("heading", { name: "Tela sem IA" })).toBeVisible();
  const begin = page.getByRole("button", { name: "Iniciar pedido" }), activate = page.getByRole("button", { name: "Ativar uma IA" }), id = page.url().split("/").at(-1)!;
  await expect(begin).toBeDisabled(); await expect(page.getByText("O seu pedido está guardado.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("npm run"); await photo("sem-ia");
  // The answer of the program changes, and so does what the person can do.
  const answer = async (change: (state: any) => any) => { await page.unroute("**/api/state").catch(() => {}); await page.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: change(await r.json()) }); } catch { /* closed */ } }); await page.reload(); await page.getByRole("heading", { name: "Tela sem IA" }).waitFor(); };
  const ready = (s: any, body: object) => ({ ...s, real: { ...s.real, ...body, ais: s.real.ais.map((a: any, i: number) => i ? a : { ...a, ready: true, approved: false }) } });
  await answer(s => ready(s, { ready: false, reason: "x" }));
  await expect(begin).toBeDisabled(); await page.getByRole("button", { name: "Permitir em Configurações" }).click(); await expect(page).toHaveURL(/configuracoes\/ias$/); await page.goBack();
  await answer(s => ({ ...s, real: { ...s.real, ready: false, reason: "Todas as IAs estão desligadas." } }));
  await expect(begin).toBeDisabled(); await expect(page.getByRole("button", { name: "Ligar em Configurações" })).toBeVisible();
  await answer(s => ({ ...ready(s, { ready: false }), settings: { ...s.settings, paused: true } }));
  await expect(begin).toBeDisabled(); await expect(page.getByText("clique antes em “Voltar a trabalhar”")).toBeVisible();
  await answer(s => ready(s, { ready: true, reason: "" }));
  await expect(begin).toBeEnabled();
  await page.unroute("**/api/state"); await page.reload();
  await activate.click();
  await expect(page).toHaveURL(/configuracoes\/diagnostico$/); await expect(page.getByRole("heading", { name: "Diagnóstico", exact: true })).toBeVisible();
  // An AI that has just been activated shows the way back to the run that waits.
  await page.route("**/api/state", async route => { try { const r = await route.fetch(); await route.fulfill({ response: r, json: ready(await r.json(), { ready: true, reason: "" }) }); } catch { /* closed */ } });
  await page.route("**/api/diagnostics", async route => { const r = await route.fetch(), j = await r.json(); await route.fulfill({ response: r, json: { ...j, verifications: { claude: { tool: "claude", running: false, ok: true, lines: [], at: Date.now(), stage: "task", need: null, again: false, ended: Date.now() } }, tools: j.tools.map((t: any) => t.command === "claude" ? { ...t, released: { ready: true, reason: "", at: 1, version: "2.1.0", changed: false } } : t) } }); });
  await page.reload();
  await page.getByRole("button", { name: "Abrir o pedido que espera" }).click();
  await expect(page).toHaveURL(new RegExp(`execucoes/${id}$`));
  await page.unroute("**/api/diagnostics"); await page.unroute("**/api/state");
});

const ai = (name: string) => page.getByRole("listitem", { name, exact: true });
const see = async (name: Name, asked: { action: string; body: any }[] = []) => { await pretend(page, name, asked); await open("configuracoes/diagnostico"); await expect(ai("Claude Code")).toBeVisible(); };
test("Diagnóstico: diz em qual lado está cada IA, onde ela trabalha e o que falta, em computadores bem diferentes", async () => {
  const button = (name: string, label: string) => ai(name).getByRole("button", { name: `${label}: ${name}` }), side = (name: string) => page.getByRole("article", { name, exact: true });
  await see("linuxFechado");
  await expect(button("Claude Code", "Ativar no Windows")).toBeVisible(); await expect(button("Codex", "Procurar no Linux")).toBeVisible();
  await expect(ai("Codex")).toContainText("Instalada, 0.172.0"); await expect(ai("Codex")).toContainText("Ainda não olhei: o Linux está fechado"); await expect(ai("Codex")).not.toContainText("Não instalada");
  await see("linuxSemIa");
  await expect(ai("opencode")).toContainText("Achei no Windows. Para trabalhar nos projetos, ela precisa estar também no Linux."); await expect(button("opencode", "Instalar no Linux")).toBeVisible();
  await see("nosDois");
  await expect(ai("Gemini").getByText("Instalada, 1.0.10")).toHaveCount(2); await expect(button("Gemini", "Ativar no Linux")).toBeEnabled();
  await ai("Claude Code").getByRole("button", { name: "Detalhes: Claude Code" }).click();
  const test = ai("Claude Code").getByRole("button", { name: "Testar a conta" });
  await expect(ai("Claude Code").getByRole("heading", { name: "Instalado em" })).toBeVisible(); await expect(ai("Claude Code")).toContainText("C:\\Users\\Ana\\.local\\bin\\claude.exe");
  const said = (await ai("Claude Code").getByText("Conta conectada.").boundingBox())!, at = (await test.boundingBox())!;
  expect(said.x - at.x - at.width).toBeLessThan(40); expect(Math.abs(said.y + said.height / 2 - at.y - at.height / 2)).toBeLessThan(8);
  await see("semLinux");
  await expect(side("Linux")).toContainText("não é obrigatório"); await expect(side("Linux").getByRole("button", { name: "Instalar o Linux" })).toBeVisible();
  await side("Linux").getByRole("button", { name: "Instalar o Linux" }).click(); await expect(page.getByRole("dialog")).toContainText("Você reinicia o computador."); await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
  await see("soWindows"); await expect(button("Codex", "Instalar o Linux")).toBeVisible(); await expect(side("Linux")).toContainText("Não é obrigatório");
  await see("meioLinux"); await expect(side("Linux").getByRole("button", { name: "Terminar o Linux" })).toBeVisible();
  await see("home"); await expect(ai("Codex")).toContainText("Instalada, 0.172.0");
  // No command is in sight, in any of them, before somebody asks for the details.
  for (const name of Object.keys(COMPUTERS) as Name[]) { await see(name); expect(await page.locator(".computer").innerText(), name).not.toMatch(/agy login|sudo|npm run|curl|release|No terminal/i); }
});
test("Diagnóstico: procurar olha os dois lados, falta de login se resolve no cartão, e a fila começa sozinha ou é cancelada", async () => {
  const asked: { action: string; body: any }[] = [], last = () => asked.at(-1);
  await see("nosDois", asked);
  await page.getByRole("button", { name: "Procurar neste computador" }).click(); await expect.poll(last).toEqual({ action: "check", body: { linux: true } });
  await page.getByRole("button", { name: "Procurar no Windows" }).click(); await expect.poll(last).toEqual({ action: "check", body: { linux: false, only: "windows" } });
  await page.getByRole("article", { name: "Linux", exact: true }).getByRole("button", { name: "Procurar no Linux" }).click(); await expect.poll(last).toEqual({ action: "check", body: { linux: true, only: "linux" } });
  await see("procurando"); await expect(page.getByRole("status").filter({ hasText: "Linux: abrindo" })).toBeVisible(); await expect(ai("Claude Code").getByRole("button", { name: "Ativar no Windows: Claude Code" })).toBeEnabled();
  await see("semConta", asked);
  await expect(ai("Gemini")).toContainText("Falta entrar na sua conta do Google."); await expect(ai("Gemini")).not.toContainText("Git");
  await ai("Gemini").getByRole("button", { name: "Entrar na conta: Gemini" }).click();
  await expect.poll(last).toEqual({ action: "install", body: { tool: "agy", kind: "login" } });
  // What opens in a column never moves the other one.
  await see("nosDois"); await page.waitForTimeout(700); /* the cards have arrived */ const apart = async (a: string, b: string) => Math.round((await ai(b).boundingBox())!.y - (await ai(a).boundingBox())!.y), left = await apart("Claude Code", "Gemini"), right = await apart("Codex", "opencode");
  await ai("Codex").getByRole("button", { name: "Detalhes: Codex" }).click(); expect(await apart("Claude Code", "Gemini")).toBe(left); expect(await apart("Codex", "opencode")).toBeGreaterThan(right); await photo("diagnostico-detalhes");
  await see("fila", asked);
  await expect(ai("Claude Code")).toContainText("Testar se ela fica só na pasta permitida"); await expect(ai("Claude Code")).toContainText(/Há \d+ min \d+ s/);
  await expect(ai("Codex")).toContainText("Na fila. Começa quando o Claude Code terminar."); await expect(ai("opencode").getByRole("button", { name: "Ativar no Linux: opencode" })).toBeEnabled();
  await ai("Codex").getByRole("button", { name: "Sair da fila: Codex" }).click(); await expect.poll(last).toEqual({ action: "unqueue", body: { tool: "codex" } });
  await see("nosDois"); await ai("Claude Code").getByRole("button", { name: "Escolher onde ela trabalha" }).click(); await expect(page).toHaveURL(/configuracoes\/ias$/);
  await page.getByRole("button", { name: "Conferir este computador" }).click(); await expect(page).toHaveURL(/configuracoes\/diagnostico$/);
  await page.unroute(/\/api\/diagnostics(\/|$)/);
});
test("pedidos: começar pela lista, uma ao lado da outra, sem sair da tela", async () => {
  const id = (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).projects[0].id;
  for (const title of ["Lado a", "Lado b"]) await send("runs", { projectId: id, title, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true });
  await open("execucoes"); await photo("execucoes-comecar"); for (const title of ["Lado a", "Lado b"]) { await page.getByRole("button", { name: `Começar: ${title}` }).click(); await expect(page.getByRole("button", { name: `Ver o resultado: ${title}` })).toBeVisible(); }
  await expect(page).toHaveURL(/#\/execucoes$/);
});
test("pedidos: tabela ou cartões mostram o mesmo, e a escolha fica", async () => {
  await open("execucoes"); const view = page.getByRole("group", { name: "Forma de ver" });
  await expect(page.locator(".runs-table")).toBeVisible(); const many = await page.locator(".runs-table tbody tr").count();
  await view.getByRole("button", { name: "Cartões" }).click(); await expect(page.locator(".run-card")).toHaveCount(many);
  await page.reload(); await expect(page.locator(".run-card")).toHaveCount(many); await view.getByRole("button", { name: "Tabela" }).click(); await expect(page.locator(".runs-table")).toBeVisible();
});
test("início: um pedido para um projeto que ainda não existe cria o projeto e continua", async () => {
  await page.route("**/api/state", async r => { try { const real = await r.fetch(), v = await real.json() as any; await r.fulfill({ response: real, json: { ...v, projects: v.projects.filter((p: any) => p.name === "Padaria da Vila"), runs: [] } }); } catch { /* the page went on */ } });
  await open(""); await page.getByLabel("Escreva para a IA").fill("Criar um site para a padaria"); await page.getByRole("button", { name: "Criar o projeto", exact: true }).click();
  const box = page.getByRole("dialog"); mkdirSync(folder("casa-nova"), { recursive: true }); await expect(box.locator(".lacks")).toHaveText("Falta: Nome."); await box.getByLabel("Nome", { exact: true }).fill("Padaria da Vila"); await box.getByLabel("Onde vai ficar").fill(folder("casa-nova")); await box.getByRole("button", { name: "Criar o projeto" }).click();
  await expect(box.getByRole("heading", { name: "Novo pedido" })).toBeVisible(); await expect(box.locator(".lacks")).toHaveText("Falta: a linguagem do projeto, para o Primorion saber como testar."); await expect(box.getByLabel("Código e documentação")).toBeChecked(); expect(await box.locator("input, textarea").evaluateAll(all => all.map(e => (e as HTMLInputElement).value))).toContain("Criar um site para a padaria"); await photo("padaria"); await page.keyboard.press("Escape"); await page.unroute("**/api/state");
});
test("janelinha do relógio: pequena, cada opção em uma linha", async ({ browser }) => {
  const own = await browser.newPage({ viewport: { width: 256, height: 240 } }); await own.goto(`${server.url}/#/bandeja`); await expect(own.getByRole("button", { name: "Encerrar o Primorion" })).toBeVisible();
  const high = await own.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tray > section > button")].map(b => b.offsetHeight)); expect(Math.max(...high)).toBeLessThanOrEqual(44);
  expect(await own.locator(".tray header").evaluate(h => (h as HTMLElement).offsetHeight)).toBeLessThanOrEqual(58); expect(await own.evaluate(() => document.documentElement.scrollWidth)).toBe(256); await own.close();
});
