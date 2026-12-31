/** The Primorion is a program, not a page: what is selected, what the right button brings and where the line of the focus appears. */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { folder, start } from "./servidor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
let server: Awaited<ReturnType<typeof start>>, context: BrowserContext, page: Page, run = "";
const call = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const open = async (route: string, on = page) => { await on.goto(`${server.url}/#/${route}`); await on.reload(); await on.locator("main h1").first().waitFor(); await expect(on.locator(".opening")).toHaveCount(0); };
const chosen = (on = page) => on.evaluate(() => getSelection()!.toString().trim()), copied = () => page.evaluate(() => navigator.clipboard.readText());
const menu = (on = page) => on.getByRole("menu", { name: "O que dá para fazer aqui" }), choices = (on = page) => menu(on).getByRole("menuitem").allTextContents();
const photo = async (name: string, on = page) => { if (process.env.HARNESS_FOTOS) await on.screenshot({ path: `${process.env.HARNESS_FOTOS}/janela-${name}.png` }); };
const drag = async (from: [number, number], to: [number, number]) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); };
/** Whether the browser would still do what the key means to it. */
const free = (on: Page, key: string) => on.evaluate(() => { const seen = (e: KeyboardEvent) => { if (["Control", "Shift"].includes(e.key)) return; removeEventListener("keydown", seen); (window as any).kept = !e.defaultPrevented; e.preventDefault(); }; addEventListener("keydown", seen); }).then(() => on.keyboard.press(key)).then(() => on.evaluate(() => (window as any).kept as boolean));

test.beforeAll(async ({ browser }) => {
  server = await start(0, "janela"); context = await browser.newContext({ viewport: { width: 1400, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] }); page = await context.newPage();
  const s = await call("state"), project = await call("projects", { name: "Janela", description: "", rootPath: folder("beta"), workflowId: "implementacao", team: s.agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] });
  const made = await call("runs", { projectId: project.id, title: "Tela de entrada", objective: "Primeira linha do objetivo.\nSegunda linha.", criteria: "Entrar com senha", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true }); run = made.run?.id ?? made.id;
});
test.afterAll(async () => { await context.close(); await server.close(); });

for (const theme of ["light", "dark"]) test(`the texts of the screens are not selected, and the empty space never gets the line of the focus (${theme})`, async () => {
  await call("settings", { theme }); await open("configuracoes");
  const main = (await page.locator("main").boundingBox())!, title = (await page.locator("main h1").boundingBox())!;
  await drag([main.x + 12, title.y + 5], [main.x + main.width - 60, main.y + 600]); expect(await chosen()).toBe("");
  await page.keyboard.press("Shift"); await page.keyboard.press("Control+a"); expect(await chosen()).toBe("");
  // The green line beside the menu: a click in the content gave it the focus, and the next key drew the line.
  expect(await page.evaluate(() => [...document.querySelectorAll("*")].filter(e => e.matches(":focus-visible")).map(e => e.tagName))).toEqual([]);
  await photo(`arrastou-${theme}`);
  // The keys of the page still move it after a click.
  await open("ajuda"); await page.mouse.click(main.x + 12, main.y + 400); await page.keyboard.press("PageDown"); await expect.poll(() => page.locator("main").evaluate(m => m.scrollTop)).toBeGreaterThan(100);
});

test("who asks for the content with the keyboard sees where it is, whole, until the mouse is used", async () => {
  await open("painel"); await page.getByRole("link", { name: "Ir para o conteúdo" }).focus(); await page.keyboard.press("Enter");
  const main = page.locator("main"); await expect(main).toBeFocused();
  expect(await main.evaluate(m => { const s = getComputedStyle(m); return [s.outlineStyle, s.outlineWidth, parseFloat(s.outlineOffset) <= -2]; })).toEqual(["solid", "2px", true]); await photo("conteudo");
  await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement!.closest("main") && document.activeElement!.matches("main :focus-visible"))).toBe(true);
  await page.keyboard.press("Shift+Tab"); const box = (await main.boundingBox())!; await page.mouse.click(box.x + 8, box.y + 500); await page.keyboard.press("Shift"); await expect(main).not.toBeFocused();
});

test("what is worth copying is selected, and Ctrl+A chooses only that text", async () => {
  await open(`execucoes/${run}`); const id = page.locator("[data-copy]", { hasText: run }).first();
  const at = (await id.boundingBox())!; await drag([at.x + 1, at.y + at.height / 2], [at.x + at.width - 1, at.y + at.height / 2]); expect(run).toContain(await chosen()); expect((await chosen()).length).toBeGreaterThan(2);
  await page.mouse.click(700, 890); expect(await chosen()).toBe("");
  await id.click(); await page.keyboard.press("Control+a"); expect(await chosen()).toBe(run); await page.keyboard.press("Control+c"); expect(await copied()).toBe(run);
  // The keyboard goes somewhere else: that text is no longer the one.
  await page.keyboard.press("Tab"); await page.keyboard.press("Control+a"); expect(await chosen()).toBe("");
  // A document inside a box: only it, and neither the box nor the screen behind.
  await page.getByRole("tab", { name: "Registro" }).click(); await page.getByRole("button", { name: "Relatório" }).click(); const doc = page.getByRole("dialog").locator(".doc-body"); await expect(doc).toContainText("Primeira linha do objetivo."); await doc.click(); await page.keyboard.press("Control+a");
  const flat = (s: string) => s.replace(/\s+/g, " ").trim(); expect(flat(await chosen())).toBe(flat(await doc.innerText())); await photo("relatorio"); await page.keyboard.press("Control+c"); expect(await copied()).toContain("Segunda linha.");
});

test("Ctrl+A in a field chooses the field, and the menu cuts, copies and pastes there", async () => {
  await open("projetos"); const field = page.getByRole("combobox").or(page.getByRole("searchbox")).or(page.locator("input[type=search], main input")).first();
  await field.click(); await field.fill("um dois"); await page.keyboard.press("Control+a"); expect(await field.evaluate((f: HTMLInputElement) => f.value.slice(f.selectionStart!, f.selectionEnd!))).toBe("um dois");
  await field.click({ button: "right" }); expect(await choices()).toEqual(["Recortar", "Copiar", "Colar", "Selecionar tudo"]); await photo("campo");
  await menu().getByText("Recortar").click(); await expect(field).toHaveValue(""); await expect(field).toBeFocused(); expect(await copied()).toBe("um dois"); await expect(menu()).toHaveCount(0);
  await field.click({ button: "right" }); expect(await choices()).toEqual(["Colar"]); await page.keyboard.press("Enter"); await expect(field).toHaveValue("um dois"); await expect(field).toBeFocused();
  // As typed: it can be undone.
  await page.keyboard.press("Control+z"); await expect(field).toHaveValue("");
});

test("the menu of a text, of a link to outside, of the rest and of a screen with its own", async () => {
  await open(`execucoes/${run}`); await page.getByRole("tab", { name: "Etapas" }).click(); const id = page.locator("[data-copy]", { hasText: run }).first();
  await id.click({ button: "right" }); expect(await choices()).toEqual(["Copiar tudo", "Selecionar tudo"]); await photo("texto");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); expect(await copied()).toBe(run); expect(await chosen()).toBe(run);
  await id.click({ button: "right" }); expect(await choices()).toEqual(["Copiar", "Selecionar tudo"]); await page.keyboard.press("Escape"); await expect(menu()).toHaveCount(0);
  const native = () => page.evaluate(() => { (window as any).native = undefined; addEventListener("contextmenu", e => { (window as any).native = !e.defaultPrevented; }, { once: true }); });
  for (const place of ["main h2, main h3", "aside nav a", "main button"]) { await native(); await page.locator(place).first().click({ button: "right" }); await expect(menu()).toHaveCount(0); expect(await page.evaluate(() => (window as any).native), place).toBe(false); }
  await page.evaluate(() => { const a = document.createElement("a"); a.href = "https://exemplo.com/guia"; a.target = "_blank"; a.id = "fora"; a.textContent = "Guia"; document.querySelector("main")!.prepend(a); document.querySelector("main h1")!.addEventListener("contextmenu", e => e.preventDefault()); });
  await page.locator("#fora").focus(); await page.keyboard.press("Shift+F10"); expect(await choices()).toEqual(["Abrir no navegador", "Copiar o endereço"]);
  await menu().getByText("Copiar o endereço").click(); await expect(menu()).toHaveCount(0); expect(await copied()).toBe("https://exemplo.com/guia"); await expect(page.locator("#fora")).toBeFocused();
  await page.locator("main h1").click({ button: "right" }); await expect(menu()).toHaveCount(0);
});

test("over an open box, Esc closes the menu first, and the box after", async () => {
  await open("configuracoes"); await page.getByRole("button", { name: "Procurar", exact: true }).first().evaluate((b: HTMLElement) => { for (let d = b.closest("details"); d; d = d.parentElement!.closest("details")) d.open = true; }).catch(() => {});
  await page.evaluate(() => { location.hash = "#/projetos"; }); await page.getByRole("button", { name: /Novo projeto|Cadastrar|Adicionar/ }).first().click();
  const box = page.getByRole("dialog").first(), field = box.locator("input:not([type=radio], [type=checkbox])").first(); await field.fill("Pasta"); await field.click({ button: "right" });
  await expect(menu()).toBeVisible(); await photo("caixa"); await page.keyboard.press("Escape"); await expect(menu()).toHaveCount(0); await expect(box).toBeVisible(); await expect(field).toBeFocused();
  await page.keyboard.press("Escape"); await expect(box).toHaveCount(0);
});

test("the window of the program has no keys of a browser, and the browser keeps its own", async ({ browser }) => {
  await open("painel"); for (const key of ["Control+p", "Control+s", "Control+r", "F5"]) expect(await free(page, key), key).toBe(true);
  // Without permission to read what was copied, the menu says how to do it.
  const other = await browser.newContext(), inside = await other.newPage(); await inside.addInitScript(() => { (window as any).primorionJanela = { barra: true }; navigator.clipboard.readText = () => Promise.reject(new Error("não")); });
  await open("painel", inside); for (const key of ["Control+p", "Control+s", "Control+r", "F5", "F7"]) expect(await free(inside, key), key).toBe(false);
  for (const key of ["Control+c", "Control+f", "Control+Shift+R"]) expect(await free(inside, key), key).toBe(true);
  const dragged = await inside.locator("aside nav a").first().evaluate(a => !a.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true }))); expect(dragged).toBe(true);
  await inside.locator('aside nav a[href="#/projetos"]').click({ modifiers: ["Control"] }); await expect(inside).toHaveURL(/#\/projetos$/); expect(other.pages()).toHaveLength(1);
  await inside.keyboard.press("Control+k"); const field = inside.locator(".busca-field input"); await field.click({ button: "right" }); await menu(inside).getByText("Colar").click(); await expect(menu(inside)).toContainText("Use Ctrl+V"); await photo("sem-permissao", inside); await other.close();
});

test("the pages that the program shows before the server answers follow the same rule", async () => {
  const read = (f: string) => readFileSync(`programa/paginas/${f}`, "utf8");
  await page.route("http://programa.test/**", r => { const f = new URL(r.request().url()).pathname.slice(1); return r.fulfill({ contentType: f.endsWith("css") ? "text/css" : f.endsWith("js") ? "text/javascript" : "text/html", body: read(f) }); });
  await page.goto("http://programa.test/index.html#escuro&erro=A%20porta%20est%C3%A1%20ocupada"); expect(await free(page, "F5")).toBe(false); expect(await free(page, "Control+p")).toBe(false);
  await page.locator("#titulo").dblclick(); expect(await chosen()).toBe(""); await page.locator("#texto").dblclick(); expect(await chosen()).not.toBe("");
  await page.goto("http://programa.test/bandeja.html#escuro"); expect(await free(page, "Control+r")).toBe(false);
});
