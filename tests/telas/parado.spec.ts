/** What must not move when the person clicks: opening a box over a list, saving something, and the holes of the Painel. */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "default" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const send = async (route: string, body?: unknown) => { const r = await fetch(`${server.url}/api/${route}`, { headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(await r.text()); return r.json(); };
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); await expect(page.locator(".opening")).toHaveCount(0); await page.waitForTimeout(900); };
const photo = async (name: string) => { const to = process.env.HARNESS_FOTOS; if (to) { mkdirSync(to, { recursive: true }); await page.screenshot({ path: `${to}/parado-${name}.png` }); } };
/** Looks at every frame: the title, the height of the page, and how solid the buttons and the page are. */
const watch = () => page.evaluate(() => { const w = window as any, seen = w.seen = new Set<string>(); w.kept = document.querySelector("main h1"); w.on = true;
  const look = () => { const main = document.querySelector("main")!, h1 = main.querySelector("h1")!; let clear = 1; for (let n: Element | null = h1; n; n = n.parentElement) clear *= Number(getComputedStyle(n).opacity);
    if (h1 !== w.kept) seen.add("a tela foi feita de novo"); if (clear < .99) seen.add("a tela ficou clara"); seen.add(`altura ${main.scrollHeight}`);
    for (const b of main.querySelectorAll<HTMLElement>("button")) if (Number(getComputedStyle(b).opacity) < .97 && !b.dataset.off) seen.add(`apagou: ${b.innerText.trim() || b.getAttribute("aria-label")}`);
    if (w.on) requestAnimationFrame(look); }; for (const b of document.querySelectorAll<HTMLElement>("main button")) if (Number(getComputedStyle(b).opacity) < .97) b.dataset.off = "1"; look(); });
const said = async () => { await page.waitForTimeout(700); const all: string[] = await page.evaluate(() => { (window as any).on = false; return [...(window as any).seen]; }); const tall = all.filter(x => x.startsWith("altura")); return [...all.filter(x => !x.startsWith("altura")), ...(tall.length > 1 ? tall : [])]; };

test.beforeAll(async ({ browser }) => { server = await start(0, "parado"); page = await browser.newPage({ viewport: { width: 1920, height: 1000 } }); await send("settings", { setup: "feita", season: "off", motion: "on" });
  await send("mcps/install/navegador", {}); await send("mcps", { expectedVersion: 0, id: null, body: { name: "DBFlux", transport: "stdio", target: "nao-existe-aqui mcp", scope: "", enabled: true, tools: [] } }); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("MCPs: abrir e fechar a caixa da conexão não mexe na tela de trás", async () => {
  await open("mcps"); await watch();
  await page.getByRole("button", { name: /^(Conectar|Ver a conexão)/ }).first().click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(500);
  await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); expect(await said()).toEqual([]);
});
test("MCPs: todos dizem a situação ao lado do nome, e o que a pessoa trouxe também se testa", async () => {
  const lines = page.locator(".mcp-line", { has: page.getByRole("button", { name: /Desinstalar/ }) }); await expect(lines).toHaveCount(2);
  for (const line of await lines.all()) { await expect(line.locator(".con-name .badge")).toHaveCount(1); await expect(line.locator(".mcp-does .badge")).toHaveCount(0); }
  await photo("mcps"); await page.getByRole("button", { name: "Testar: DBFlux" }).click(); const box = page.getByRole("dialog", { name: "Testar: DBFlux" }); await expect(box).toContainText("Nenhuma ferramenta é usada"); await box.getByRole("button", { name: "Abrir e testar" }).click();
  await expect(box.getByRole("alert")).toContainText("O que fazer:"); await photo("testar"); await box.getByRole("button", { name: "Fechar" }).last().click(); await expect(lines.filter({ hasText: "DBFlux" })).toContainText("Não conectou");
});
for (const [route, button, back] of [["projetos", /Criar|Novo projeto/, "projetos"], ["execucoes", /Novo pedido/, "execucoes"]] as const) test(`${back}: abrir e fechar a caixa não mexe na tela de trás`, async () => {
  await open(route); await watch(); await page.locator("main").getByRole("button", { name: button }).first().click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(500); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); expect(await said()).toEqual([]);
});
test("salvar uma escolha rápida não apaga os botões da tela", async () => {
  await open("configuracoes/aparencia"); await watch(); await send("settings", { width: "full" });
  await page.locator("main").getByRole("radio").nth(1).click({ force: true }); expect((await said()).filter(x => x.startsWith("apagou"))).toEqual([]);
});
test("Painel: nenhuma parte fica longe da de cima", async () => {
  for (const width of [2560, 1920, 1366, 800]) { await page.setViewportSize({ width, height: 1000 }); await open("painel"); if (width === 1920) await photo("painel");
    const holes = await page.locator(".painel-column").evaluateAll(all => all.flatMap(c => [...c.children].slice(1).map((x, i) => Math.round(x.getBoundingClientRect().top - c.children[i]!.getBoundingClientRect().bottom)))); expect(holes.length).toBeGreaterThan(1); expect(Math.max(...holes), `${width}`).toBeLessThan(40); }
});
test("rodapé do menu: “Mais opções” e a versão aparecem inteiras, com ou sem novidade", async () => {
  await page.setViewportSize({ width: 1366, height: 768 }); await open("projetos"); const both = page.locator(".mold-both");
  for (const read of [false, true]) {
    if (read) { await page.goto(`${server.url}/#/novidades`); await expect(both.locator(".mold-news")).toHaveCount(0); } else { await send("settings", { seen: "0.1.0", read: "0.1.0" }); await page.reload(); await expect(both.locator(".mold-news")).toBeVisible(); await photo("rodape"); }
    await expect(both).toContainText("Mais opções"); await expect(both).toContainText(/Versão \d/);
    expect(await both.locator(":scope > *").evaluateAll(all => all.map(x => x.scrollWidth - x.clientWidth).filter(n => n > 0))).toEqual([]);
  }
});
test("Fluxos: a legenda dos selos fica à direita, à vista, e em janela pequena vai para o fim", async () => {
  const help = page.getByRole("complementary", { name: "O que cada selo diz" }), bar = page.locator(".fls-beside .toolbar");
  for (const view of ["Cartões", "Lista"]) for (const width of [2560, 1366, 1000]) { await page.setViewportSize({ width, height: 900 }); await open("fluxos"); await page.getByRole("button", { name: view }).click(); await expect(help).toBeVisible(); const h = (await help.boundingBox())!, b = (await bar.boundingBox())!;
    if (width > 1279) { expect(h.x).toBeGreaterThan(b.x + b.width); expect(Math.abs(h.y - b.y)).toBeLessThan(8); } else expect(h.y).toBeGreaterThan(b.y + 100);
    expect(await page.locator("main").evaluate(m => m.scrollWidth <= m.clientWidth)).toBe(true); await photo(`fluxos-${view}-${width}`); }
});
test("Fluxos: os botões de cada cartão ficam em uma linha, na mesma altura em toda a fileira", async () => {
  const from = (await send("state")).workflows.find((w: any) => w.id === "implementacao-com-design"); await send("workflows", { id: null, expectedVersion: 0, body: { ...from.body, name: "Implementação com design (cópia)" } }); await send("workflows/drafts", { id: null, base: 0, body: { ...from.body, name: "Novo fluxo", description: "Passa por Planejamento." } });
  for (const width of [2560, 1366, 1100, 800]) { await page.setViewportSize({ width, height: 1080 }); await open("fluxos"); await page.getByRole("button", { name: "Cartões" }).click(); await expect(page.locator(".flow-item")).toHaveCount(4); if (width < 2560) await photo(`cartoes-${width}`);
    const feet = await page.locator(".flow-item").evaluateAll(all => all.map(c => { const f = c.querySelector("footer")!, r = f.getBoundingClientRect(), mids = [...f.querySelectorAll("button")].map(b => { const x = b.getBoundingClientRect(); return Math.round(x.top + x.height / 2); }); return { top: Math.round(c.getBoundingClientRect().top), foot: Math.round(r.top), spread: Math.max(...mids) - Math.min(...mids), out: [...f.children].some(x => x.getBoundingClientRect().right > r.right + 1) }; }));
    expect(feet.filter(f => f.spread > 1 || f.out), `${width}`).toEqual([]); for (const f of feet) expect(feet.filter(o => o.top === f.top).every(o => Math.abs(o.foot - f.foot) < 2), `${width}: rodapés da fileira`).toBe(true); }
});
test("Biblioteca: todas as partes explicam o que são, com a mesma peça", async () => {
  await page.setViewportSize({ width: 1920, height: 1080 }); const says = page.locator(".bib-box");
  for (const [route, title] of [["fluxos", "Fluxo é"], ["agentes", "Agente é"], ["skills", "Skill é"], ["mcps", "MCP liga"], ["loja/meus-itens", "tudo o que você tem"]] as const) { await open(route); await expect(says).toHaveCount(1); await expect(says).toContainText(title); await expect(says.getByRole("listitem")).toHaveCount(3); await photo(`explica-${route.replace("/", "-")}`); }
  await expect(says.getByRole("button")).toHaveCount(0); await open("agentes/engenharia"); await expect(says).toHaveCount(0);
});
test("MCPs em cartões: os botões ficam em uma linha", async () => {
  for (const width of [1920, 1366, 1000]) { await page.setViewportSize({ width, height: 1000 }); await open("mcps"); await page.getByRole("button", { name: "Cartões" }).click(); await photo(`mcps-cartoes-${width}`);
    expect(await page.locator(".cards .mcp-does").evaluateAll(all => all.map(f => { const mids = [...f.querySelectorAll("button")].map(b => { const x = b.getBoundingClientRect(); return x.top + x.height / 2; }); return Math.max(...mids) - Math.min(...mids); }).filter(x => x > 1)), `${width}`).toEqual([]); }
  await page.getByRole("button", { name: "Lista" }).click();
});
