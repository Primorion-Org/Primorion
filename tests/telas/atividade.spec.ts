/** What is going on, in the corner of every screen: it goes on when the person leaves, it tells the truth, and it covers no button. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-atividade-")), errors: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, page: Page, main = "", more: Record<string, unknown> = {};
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/atividade-${name}.png` }); } };
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const go = async (route: string) => { await page.evaluate(r => { location.hash = `#/${r}`; }, route); await page.locator("main h1").first().waitFor(); };
const box = () => page.getByRole("dialog"), stack = () => page.locator(".doing"), card = (text: string) => stack().locator("li").filter({ hasText: text });
/** As a hand does it: the middle of the button, with nothing over it. */
const hit = async (target: Locator) => {
  await target.scrollIntoViewIfNeeded(); await expect(target).toBeEnabled(); let at = [0, 0];
  await expect.poll(async () => { const b = (await target.boundingBox())!; at = [b.x + b.width / 2, b.y + b.height / 2]; return target.evaluate((e, [x, y]) => e.contains(document.elementFromPoint(x!, y!)), at); }, { message: "nada por cima" }).toBe(true); await page.mouse.click(at[0]!, at[1]!);
};
const showing = async (extra: Record<string, unknown>) => { more = extra; await page.reload(); await page.locator("main h1").first().waitFor(); };
const answers = async (route: RegExp, wait: () => number, json: () => unknown) => page.route(route, async r => { await new Promise(done => setTimeout(done, wait())); await r.fulfill({ json: json() }).catch(() => {}); });
const install = (patch: object) => ({ tool: "agy", key: "gemini", name: "Gemini", kind: "install", state: "running", step: 2, total: 3, restart: false, detail: "", at: Date.now() - 95_000, needs: null, queue: [], ...patch });
const proof = (patch: object) => ({ tool: "codex", running: true, ok: null, need: null, stage: "guards", at: Date.now() - 40_000, ended: null, again: false, failed: [], ...patch });

const many = () => ({ program: true, installing: install({ queue: ["opencode"] }), looking: { search: null, queue: [], proofs: [proof({}), proof({ tool: "opencode", running: false, ok: false, ended: Date.now(), failed: ["FALHA Conectado: O Google não respondeu"] })] }, update: { state: "downloading", installed: "0.1.0", latest: "99.0.0", notes: "", reason: "", checkedAt: 1, small: false, received: 12_400_000 }  });

test.beforeAll(async ({ browser }) => {
  const claude = path.join(dir, "claude"), evidencePath = path.join(dir, "prova.json"); mkdirSync(path.join(dir, "primorion"));
  writeFileSync(claude, `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), s = JSON.parse(args[args.indexOf("--json-schema") + 1]).properties;
const body = s.passos ? { resumo: "plano pronto", passos: ["Escrever"], riscos: [], pendencias: [], perguntas: [{ pergunta: "Quem abre?", motivo: "", opcoes: ["Equipe", "Todos"] }] } : { resumo: "feito", pendencias: [] };
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {}, permission_denials: [], structured_output: body })), prompt.includes("DEVAGAR") ? 60000 : 9000);
`); chmodSync(claude, 0o755);
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  server = await startServer({ wholeState: true, port: 0, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => null }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "on", theme: "light" });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.on("pageerror", e => errors.push(e.message));
  await page.goto(server.door()); await page.locator("aside").waitFor(); await page.evaluate(() => localStorage.setItem("harness-epoca", "x"));
  main = (await send("projects", { name: "Primorion", description: "", rootPath: path.join(dir, "primorion"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] })).id;
  await page.route("**/api/state", async r => { try { const real = await r.fetch(), v = await real.json() as any; await r.fulfill({ response: real, json: { ...v, looking: { search: null, proofs: [], queue: [] }, installing: null, ...more } }); } catch { /* the page went on */ } }); await page.reload(); await page.locator("main h1").first().waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("a ajuda da IA continua com a caixa fechada, em outra tela, e o aviso traz o pedido e as respostas de volta", async () => {
  let wait = 6000; const help = { questions: [{ question: "Quem pode exportar?", reason: "", options: ["Só o dono", "Todos"] }, { question: "Com quais colunas?", reason: "", options: [] }], criteria: ["O arquivo abre no Excel"], tokens: 1200 };
  await answers(/request-advice$/, () => wait, () => help); await go(""); await page.getByLabel("Escreva para a IA").fill("Exportar a agenda para o Excel"); await hit(page.getByRole("button", { name: "Novo pedido", exact: true }));
  await hit(box().getByRole("button", { name: "Sugerir com a IA" })); await expect(box().getByText("A IA está lendo o projeto")).toBeVisible(); await expect(stack()).toHaveCount(0);
  await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0); await go("loja"); await expect(card("Exportar a agenda")).toContainText("Lendo o projeto e o seu pedido"); await expect(card("Exportar a agenda").locator("time")).toHaveText(/\d+ s/); await photo("ajuda-andando");
  await go("projetos"); await expect(card("Exportar a agenda")).toContainText("As sugestões estão prontas", { timeout: 15_000 }); await photo("ajuda-pronta");
  await hit(card("Exportar a agenda").getByRole("button", { name: /Voltar ao pedido/ })); await expect(box().getByLabel("O que você quer")).toHaveValue("Exportar a agenda para o Excel"); await expect(box().getByLabel("O arquivo abre no Excel")).toBeChecked(); await expect(box().getByText("Quem pode exportar?")).toBeVisible(); await expect(stack()).toHaveCount(0);
  // Closed again, the answer already given is still there.
  await hit(box().getByRole("button", { name: "Só o dono", exact: true })); await box().getByLabel("O arquivo abre no Excel").uncheck(); await page.keyboard.press("Escape"); await expect(stack()).toHaveCount(0); await go(""); await hit(page.getByRole("button", { name: "Novo pedido", exact: true }));
  await expect(box().getByRole("button", { name: "Só o dono", exact: true })).toHaveAttribute("aria-pressed", "true"); await expect(box().getByLabel("O arquivo abre no Excel")).not.toBeChecked();
  // Cancelling from the corner stops it, and what was already answered stays.
  wait = 20_000; await hit(box().getByRole("button", { name: "Sugerir de novo" })); await page.keyboard.press("Escape"); await photo("ajuda-inicio"); await hit(stack().getByRole("button", { name: /^Sugestões da IA: Exportar.*Mostrar$/ })); await hit(card("Exportar a agenda").getByRole("button", { name: /^Cancelar/ })); await expect(stack()).toHaveCount(0);
  await hit(page.getByRole("button", { name: "Novo pedido", exact: true })); await expect(box().getByText("Quem pode exportar?")).toBeVisible();
  await hit(box().getByRole("button", { name: "Guardar para depois" })); await expect(page.getByRole("heading", { name: "Exportar a agenda para o Excel" })).toBeVisible(); await go(""); await expect(page.getByLabel("Escreva para a IA")).toHaveValue("");
});

test("muitas ao mesmo tempo: três abertas e “mais N”, com espaço igual, recolher, e o fim da página continua ao alcance", async () => {
  await go("projetos"); await showing(many()); await expect(stack().locator("li")).toHaveCount(3); await expect(stack().getByRole("button", { name: "mais 1" })).toBeVisible(); await expect(stack().locator("li").first()).toContainText("opencode ainda não foi ativado");
  const tops = await stack().locator("li").evaluateAll(all => all.map(e => e.getBoundingClientRect()).map(r => [r.top, r.bottom])); expect(tops.slice(1).map(([top], i) => Math.round(top! - tops[i]![1]!))).toEqual([10, 10]);
  for (const theme of ["light", "dark"]) { await send("settings", { theme }); for (const [width, height] of [[1366, 768], [1920, 1080]] as const) { await page.setViewportSize({ width, height }); await go(""); await expect(page.locator("html")).toHaveAttribute("data-theme", theme, { timeout: 8000 }); await photo(`muitas-${width}-${theme}`); } }
  await send("settings", { theme: "light" }); await page.setViewportSize({ width: 1366, height: 768 });
  // The main button of the screen is never under it, and whoever writes gets the corner back.
  await go(""); await expect(stack()).toBeVisible(); await page.waitForTimeout(900); const free = () => page.evaluate(() => { const s = document.querySelector(".doing")!.getBoundingClientRect(); return [...document.querySelectorAll("main .primary")].every(e => { const r = e.getBoundingClientRect(); return !r.width || r.bottom <= s.top || r.top >= s.bottom || r.right <= s.left; }); }); expect(await free()).toBe(true);
  await page.getByLabel("Escreva para a IA").fill("Um relatório"); await expect(stack().locator("li")).toHaveCount(0); await photo("escrevendo"); await hit(page.getByRole("button", { name: "Novo pedido", exact: true })); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0); await page.getByLabel("Escreva para a IA").fill("");
  // In the board it is one line, over the bar, and the steps stay free.
  await go("workflows/implementacao"); await expect(page.locator("main .fb")).toBeVisible(); await expect(stack().locator("li")).toHaveCount(0); expect(await page.evaluate(() => { const s = document.querySelector(".doing")!.getBoundingClientRect(); return document.querySelector("main .fb")!.getBoundingClientRect().bottom - s.bottom > 40; })).toBe(true); await photo("board");
  // What is under it can be rolled out from under it.
  for (const route of ["", "projetos", "configuracoes/aparencia", "ajuda", "agentes"]) {
    await go(route); await expect(stack()).toBeVisible();
    await page.evaluate(() => { const m = document.querySelector("main")!; m.scrollTo(0, m.scrollHeight); }); await page.waitForTimeout(1000); const covered = await page.evaluate(() => { const m = document.querySelector("main")!, s = document.querySelector(".doing")!.getBoundingClientRect(); return [...m.querySelectorAll("button, a, input, select")].filter(e => { const r = e.getBoundingClientRect(); return e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) && r.width && r.bottom > s.top && r.top < s.bottom && r.right > s.left && r.left < s.right && !e.closest(".fb"); }).map(e => e.textContent); }); expect(covered, route).toEqual([]);
  }
  await go("painel"); await go("agentes"); await page.waitForTimeout(1000);
  await hit(stack().getByRole("button", { name: "mais 1" })); await expect(stack().locator("li")).toHaveCount(4); await hit(stack().getByRole("button", { name: "Mostrar menos" }));
  // With the keyboard: folded, it stays folded in another screen, and it still says what asks for the person.
  await stack().getByRole("button", { name: /^Recolher/ }).first().focus(); await page.keyboard.press("Enter"); const pill = stack().getByRole("button", { name: "1 precisa de você, 3 em andamento. Mostrar" }); await expect(pill).toBeFocused(); await go("projetos"); await expect(stack().locator("li")).toHaveCount(0); await photo("recolhida");
  await pill.focus(); await page.keyboard.press("Enter"); await expect(stack().locator("li")).toHaveCount(3);
  // Closed is closed, also after opening the screen again.
  await hit(card("opencode ainda não").getByRole("button", { name: /^Fechar/ })); await expect(card("opencode ainda não")).toHaveCount(0); await page.reload(); await expect(stack().locator("li")).toHaveCount(3); await expect(card("opencode ainda não")).toHaveCount(0);
});

test("com uma caixa aberta, nada cobre os botões dela, e o aviso do canto fica por cima, sem se misturar", async () => {
  await showing(many()); await expect(stack()).toBeVisible(); // It comes when the opening of the program leaves.
  await expect(page.locator(".season-pop")).toBeHidden(); // The invitation of the theme waits for a free corner.
  for (const [width, height] of [[1366, 768], [1920, 1080], [900, 700]] as const) {
    await page.setViewportSize({ width, height }); await go(`projetos/${main}`); await hit(page.locator(".page-head").getByRole("button", { name: "Novo pedido" })); await expect(box()).toBeVisible(); await photo(`caixa-${width}`);
    const apart = await page.evaluate(() => { const d = document.querySelector(".modal-layer > dialog")!.getBoundingClientRect(), s = document.querySelector(".doing")!.getBoundingClientRect(); return !s.width || s.left >= d.right; }); expect(apart, `${width}`).toBe(true);
    await hit(box().getByRole("button", { name: "Voltar", exact: true })); await expect(box()).toHaveCount(0);
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await go("configuracoes/animacoes");
  await page.evaluate(() => { const e = document.createElement("div"); e.className = "toast"; e.id = "falso"; e.textContent = "Escolha salva."; document.querySelector("#root")!.append(e); });
  await page.waitForTimeout(400); expect(await page.evaluate(() => document.querySelector("#falso")!.getBoundingClientRect().bottom < document.querySelector(".doing")!.getBoundingClientRect().top)).toBe(true); await photo("com-aviso"); await page.evaluate(() => document.querySelector("#falso")!.remove());
});

test("como termina: o que deu certo some sozinho, o que falta fica, e o leitor de tela ouve uma vez", async () => {
  await go("projetos"); await showing({ looking: { search: null, queue: [], proofs: [proof({})] } }); const heard = page.locator("p.sr[role=status]"); await expect(heard).toHaveText("Ativar o Codex. Em andamento");
  await page.evaluate(() => { (window as any).said = 0; new MutationObserver(() => { (window as any).said++; }).observe(document.querySelector("p.sr[role=status]")!, { childList: true, characterData: true, subtree: true }); });
  const first = await card("Codex").locator("time").textContent(); await page.waitForTimeout(3500); expect(await card("Codex").locator("time").textContent()).not.toBe(first); expect(await page.evaluate(() => (window as any).said)).toBe(0);
  more = { looking: { search: null, queue: [], proofs: [proof({ running: false, ok: true, at: 5, ended: Date.now() })] } }; await expect(card("Codex ativado")).toBeVisible({ timeout: 8000 }); await expect(heard).toContainText("Codex ativado");
  await card("Codex ativado").hover(); await page.waitForTimeout(9500); await expect(card("Codex ativado")).toBeVisible(); await page.mouse.move(5, 5); await expect(stack()).toHaveCount(0, { timeout: 12_000 });
  // No movement: nothing turns, and it still says what is going on.
  await send("settings", { motion: "off" }); await showing({ looking: { search: { place: "linux", tool: "", at: Date.now() - 5000 }, queue: [], proofs: [] } }); await expect(card("Procurar programas")).toContainText("Olhando o Linux"); await expect(page.locator("html")).toHaveAttribute("data-still", "");
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && ((a.effect as KeyframeEffect).target as Element)?.closest(".doing")).map(a => (a as CSSAnimation).animationName))).toEqual([]); await photo("sem-movimento"); more = {}; await expect(stack()).toHaveCount(0, { timeout: 8000 });
});

test("pedido: só aparece com uma IA trabalhando de verdade, chama a pessoa no fim, e interromper pergunta antes", async () => {
  const run = async (objective: string) => (await send("runs", { projectId: main, title: objective, objective, criteria: "x", scenario: "success", requireApproval: true, mode: "real", deliver: "documentos", budgetUsd: 0, again: true })).id as string;
  await go("loja"); const first = await run("Guia da agenda"); await showing({}); await expect(stack()).toHaveCount(0);
  // The state of the run says that it goes, and nobody works: nothing is said.
  const { runs } = await send("state"); await showing({ runs: runs.map((r: any) => r.id === first ? { ...r, state: "EXECUTING", working: false } : r) }); await expect(stack()).toHaveCount(0); await showing({});
  await send(`runs/${first}/advance`, {}); await expect(card("Guia da agenda")).toContainText(/Planejamento, etapa 1 de \d/, { timeout: 8000 }); await photo("execucao");
  await hit(card("Guia da agenda").getByRole("button", { name: /^Abrir/ })); await expect(page).toHaveURL(new RegExp(`${first}$`)); await expect(stack()).toHaveCount(0); await go("loja"); await expect(card("Guia da agenda")).toContainText("Precisa de você: responder pergunta", { timeout: 25_000 }); await photo("execucao-espera");
  await hit(card("Guia da agenda").getByRole("button", { name: /^Responder/ })); await expect(page.getByRole("heading", { name: "A IA precisa de uma resposta para continuar" })).toBeVisible(); await go("loja"); await expect(stack()).toHaveCount(0);
  const slow = await run("Manual DEVAGAR"); await send(`runs/${slow}/advance`, {}); await hit(card("Manual DEVAGAR").getByRole("button", { name: /^Interromper/ })); await expect(box()).toContainText("é desfeita"); await hit(box().getByRole("button", { name: "Interromper" })); await expect(stack()).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(async () => (await send("state")).runs.find((r: any) => r.id === slow).working, { timeout: 15_000 }).toBe(false);
});

test("o que demora em qualquer tela: a procura e o backup continuam no canto, e dizem como terminaram", async () => {
  await answers(/api\/backup$/, () => 5000, () => ({ added: 2, updated: 1, skipped: [] })); await go("configuracoes/backup"); await page.getByLabel("Arquivo de backup").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await hit(box().getByRole("button", { name: "Restaurar" })); await go("projetos"); await expect(card("Restaurar o backup")).toContainText("Lendo e conferindo"); await expect(card("Restaurar o backup")).toContainText("Pronto: 2 itens novos e 1 atualizado.", { timeout: 9000 }); await photo("backup");
  await hit(card("Restaurar o backup").getByRole("button", { name: /^Fechar/ })); await expect(stack()).toHaveCount(0);
});
