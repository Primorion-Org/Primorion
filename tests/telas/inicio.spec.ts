/** The Início is the conversation: what waits is above the box, an answer comes in the same place, and nothing of before was lost. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 }); test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "primorion-inicio-")), errors: string[] = [], evidencePath = path.join(dir, "prova.json"), claude = path.join(dir, "claude");
let server: Awaited<ReturnType<typeof startServer>>, page: Page;
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const open = async (route = "") => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor({ state: "attached" }); await expect(page.locator(".opening")).toHaveCount(0); };
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/inicio-${name}.png` }); } };
/** The four windows, light; and the one of the owner, dark. Nothing leaves the window, and the box to write is always in sight. */
const photos = async (name: string) => {
  for (const [w, h, theme] of [[420, 800, "light"], [1093, 614, "light"], [1366, 768, "light"], [1920, 1080, "light"], [1366, 768, "dark"]] as const) {
    await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} em ${w}`).toBeLessThanOrEqual(w); expect(await page.locator("main *").evaluateAll(all => all.filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest("pre, svg"); }).map(e => e.className)), `${name} em ${w}`).toEqual([]);
    await expect(field()).toBeInViewport({ ratio: 1 }); await photo(`${name}-${w}${theme === "dark" ? "-escuro" : ""}`);
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const field = () => page.getByLabel("Escreva para a IA"), button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }), waits = () => page.getByRole("region", { name: "Precisa de você" }), side = () => page.getByRole("complementary", { name: "Conversas" });
const project = (name: string, more = {}) => { mkdirSync(path.join(dir, name)); return send("projects", { name, description: "", rootPath: path.join(dir, name), workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: true, checks: [], mainKind: "completo", parts: [], ...more }); };
const run = (projectId: string, title: string, more = {}) => send("runs", { projectId, title, objective: title, criteria: "Funciona", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true, ...more });
const AI = `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8");
const said = (/<mensagem>\\n([\\s\\S]*)\\n<\\/mensagem>\\s*$/.exec(prompt) || [])[1] || "";
const none = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" };
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 2100, output_tokens: 340 }, modelUsage: {}, permission_denials: [], structured_output: { texto: "Entendi: " + said, perguntas: [], projeto: "", proposta: none } })), 1200);
`;

test.beforeAll(async ({ browser }) => {
  writeFileSync(claude, AI); chmodSync(claude, 0o755);
  server = await startServer({ wholeState: true, port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => null }) });
  const { version } = await send("state"); await send("settings", { seen: version, read: version, setup: "depois", season: "off", motion: "off", theme: "light" });
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message));
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("sem nenhuma IA: três caminhos, o que a pessoa escreve fica, e dá para olhar o programa antes", async () => {
  await open(); await expect(page.getByRole("heading", { name: "Falta uma IA para trabalhar com você." })).toBeVisible(); await field().fill("Um sistema para o meu mercadinho"); await button("Enviar").click(); await expect(page.getByRole("alert")).toContainText("nenhuma está pronta agora"); await expect(field()).toHaveValue("Um sistema para o meu mercadinho"); expect((await send("chats")).chats).toEqual([]); await photos("sem-ia");
  await expect(page.getByText("Para conversar, ative a sua primeira IA.")).toBeHidden(); await expect(button("Ver o Ollama")).toBeVisible(); await expect(button("Usar uma chave")).toBeVisible();
  await button("Instalar o opencode").click(); await expect(page).toHaveURL(/comecar\/ia/); await expect(page.getByRole("radio", { name: /Nenhuma, ou não sei/ })).toBeChecked();
  await button("Pular este passo").click(); await expect(field()).toHaveValue("Um sistema para o meu mercadinho"); await button("Olhar o programa primeiro").click(); await expect(page.getByRole("heading", { name: "Conte o que você quer construir." })).toBeVisible(); await expect(page.getByText("Para conversar, ative a sua primeira IA.")).toBeVisible(); await photo("olhar");
});
test("primeira vez, com IA e sem projeto: três jeitos de começar", async () => {
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  await open(); await field().fill(""); await button("Contar a ideia").click(); await expect(field()).toBeFocused(); await expect(field()).toHaveValue("Tenho uma ideia nova: "); await expect(button("Enviar")).toBeEnabled(); await photos("primeiro");
  await expect(button("Escolher a pasta")).toBeVisible(); await field().fill("");
});
test("o dia: o que espera, com o motivo e o botão que resolve, e o começo que escreve sem enviar", async () => {
  const a = await project("Mercadinho"), b = await project("Clinica-Vida");
  const step = await run(a.id, "Tela de vendas", { pace: "etapa" }), ready = await run(b.id, "Agenda da semana"), idle = await run(a.id, "Etiqueta de preço");
  await send(`runs/${step.id}/advance`, {}); await send(`runs/${ready.id}/advance`, {}); await expect.poll(async () => (await send("state")).runs.map((r: any) => r.waits).sort().join()).toMatch(/resume/);
  await open(); await expect(waits().getByRole("heading")).toHaveText(/^(Bom dia|Boa tarde|Boa noite)\. Três coisas esperam você\.$/);
  // Between two steps nobody works, and it is said everywhere.
  const parked = waits().getByRole("listitem").filter({ hasText: "Tela de vendas" }); await expect(parked).toContainText("Parado, esperando você continuar. Continuar segue a simulação, sem gastar nada."); await expect(waits().getByRole("listitem").filter({ hasText: idle.title })).toContainText("Ainda não começou.");
  await expect(page.locator(".mold-recent").getByRole("link", { name: /Mercadinho/ })).toContainText("Parado, esperando você continuar"); await expect(page.locator(".doing")).toHaveCount(0); const at = (await side().boundingBox())!; expect(at.x).toBeLessThan(280); expect(at.x + at.width).toBeLessThanOrEqual((await field().boundingBox())!.x); await photos("dia");
  await open("loja"); const corner = page.getByRole("region", { name: "O que está rodando" }).getByRole("listitem").filter({ hasText: "Tela de vendas" }); await expect(corner).toContainText("Parado, esperando você continuar."); await expect(corner.getByRole("button", { name: "Continuar: Tela de vendas" })).toBeVisible(); await photo("canto");
  await corner.getByRole("button", { name: /^Fechar/ }).click(); await expect(corner).toHaveCount(0); await page.reload(); await page.locator("main h1").waitFor(); await page.waitForTimeout(900); await expect(corner).toHaveCount(0);
  await open(); const before = (await send("state")).runs.find((r: any) => r.id === step.id).version; await parked.getByRole("button", { name: "Continuar: Tela de vendas" }).click(); await expect.poll(async () => (await send("state")).runs.find((r: any) => r.id === step.id).version).toBeGreaterThan(before);
  await button("Mudar Mercadinho").click(); await expect(field()).toHaveValue("Quero mudar no projeto Mercadinho: "); await button("Corrigir um erro").click(); await expect(field()).toHaveValue("Está dando este erro: "); await field().fill("Trocar a cor do botão"); await button("Uma ideia nova").click(); await expect(field()).toHaveValue("Trocar a cor do botão\nTenho uma ideia nova: ");
});
test("pedido sem conversar: a caixa abre com o que já estava escrito", async () => {
  await open(); await field().fill("Criar a busca por etiqueta"); await button("Novo pedido").click(); const box = page.getByRole("dialog"); await expect(box.getByRole("heading", { name: "Novo pedido" })).toBeVisible(); await expect(box.getByLabel("O que você quer")).toHaveValue("Criar a busca por etiqueta"); await box.getByRole("button", { name: "Fechar" }).click(); await expect(field()).toHaveValue("Criar a busca por etiqueta");
});
test("a conversa acontece ali, fica no histórico, e Voltar traz o dia", async () => {
  await open(); const at = (await field().boundingBox())!; await field().fill("Quero anotar o fiado"); await page.keyboard.press("Enter"); await expect(page).toHaveURL(/#\/inicio\/c-/); await expect(page.getByRole("log")).toContainText("Quero anotar o fiado"); await expect(page.getByRole("log")).toContainText("Entendi: Quero anotar o fiado", { timeout: 20_000 }); expect(Math.abs((await field().boundingBox())!.x - at.x)).toBeLessThanOrEqual(12);
  await expect(field()).toHaveValue(""); await expect(side().getByRole("navigation").getByRole("button").first()).toContainText("Quero anotar o fiado"); await expect(page.locator(".mold-menu [aria-current=page]")).toHaveText("Início"); await photos("conversa");
  await side().getByRole("button", { name: /coisas esperam você/ }).click(); await expect(page).toHaveURL(/#\/$/); await expect(waits()).toBeVisible(); await side().getByRole("navigation").getByRole("button").first().click(); await expect(page.getByRole("log")).toContainText("Entendi: Quero anotar o fiado");
  await page.goBack(); await expect(waits()).toBeVisible(); const address = await page.evaluate(async () => { location.hash = "#/conversas"; return location.hash; }); expect(address).toBe("#/conversas"); await expect(waits()).toBeVisible(); await expect(page.getByRole("navigation", { name: "Conversas recentes" })).toContainText("Quero anotar o fiado"); await expect(page.locator(".mold-menu [aria-current=page]")).toHaveText("Início");
  await open(); await button("Esconder as conversas").click(); await expect(side()).toHaveCount(0); await page.reload(); await button(/^Conversas/).click(); await expect(side()).toBeVisible();
  // The old addresses open here, with the column in sight; there is only one, with one button to hide it.
  const { chats } = await send("chats"); await open("conversas"); await expect(side()).toHaveCount(1); await expect(button("Esconder as conversas")).toHaveCount(1); await open(`conversas/${chats[0].id}`); await expect(page.getByRole("log")).toContainText("Quero anotar o fiado"); await expect(button("Nova conversa")).toHaveCount(1);
  for (const [w, h] of [[1093, 614], [420, 800]] as const) {
    await page.setViewportSize({ width: w, height: h }); await expect(side()).toHaveCount(0); const box = (await field().boundingBox())!; await button(/^Conversas/).click(); await expect(side()).toBeVisible(); await expect(button("Esconder as conversas")).toBeFocused(); await page.waitForTimeout(300); expect((await side().boundingBox())!.width).toBeLessThanOrEqual(320); expect(await field().boundingBox()).toEqual(box); await photo(`coluna-${w}`);
    await page.keyboard.press("Escape"); await expect(side()).toHaveCount(0); await expect(button(/^Conversas/)).toBeFocused();
  }
  await page.setViewportSize({ width: 1366, height: 768 });
});
test("uma pergunta curta se responde ali, e o que está rodando aparece ao lado, com Acompanhar e Interromper", async () => {
  const sent: unknown[] = []; let asking = true;
  await page.route("**/api/state", async route => { try { const r = await route.fetch(), s = await r.json(), base = s.runs[0]; await route.fulfill({ response: r, json: { ...s, runs: [{ ...base, id: "R-901", title: "Etiqueta", mode: "real", state: "EXECUTING", waits: null, working: true, nodeName: "Programar", step: [2, 5], going: { name: "Programar", at: s.now - 360_000, queued: false, talking: false } }, ...asking ? [{ ...base, id: "R-902", title: "Desconto", mode: "real", state: "BLOCKED", waits: "questions", stopped: "pergunta", version: 3 }] : [], { ...base, id: "R-903", title: "Relatório de custos", mode: "real", state: "BLOCKED", waits: "attention", stopped: "falha", nodeName: "Testes", step: [3, 5], tests: { total: 9, passed: 7, failed: 2, pending: 0 } }, ...s.runs] } }); } catch { /* closed */ } });
  await page.route("**/api/runs/R-902", route => route.fulfill({ json: { questions: [{ pergunta: "Quem pode dar desconto na venda?", motivo: "", opcoes: ["Só o dono", "Qualquer caixa"], index: 0, round: "s-1" }] } }));
  await page.route("**/api/runs/R-902/answers", route => { sent.push(route.request().postDataJSON()); asking = false; return route.fulfill({ json: {} }); });
  await open(); const row = waits().getByRole("listitem").filter({ hasText: "Quem pode dar desconto na venda?" }); await expect(row).toContainText("Responder já faz a IA continuar, com a sua cota."); await expect(waits()).toContainText("Parou com problema na etapa Testes. 2 de 9 testes falharam."); await expect(waits().getByRole("listitem")).toHaveCount(4); await expect(waits().getByRole("button", { name: "Mostrar o outro" }).or(waits().getByRole("button", { name: /^Mostrar os outros/ }))).toBeVisible();
  await expect(side()).toContainText("Programar, etapa 2 de 5. 6 min"); await expect(page.locator(".doing")).toHaveCount(0); await photos("cheio"); await row.getByRole("button", { name: "Só o dono" }).click(); await expect(row).toHaveCount(0); expect(sent).toEqual([{ round: "s-1", answers: ["Só o dono"] }]);
  await side().getByRole("button", { name: "Interromper: Etiqueta" }).click(); await expect(page.getByRole("dialog")).toContainText("Interromper este pedido?"); await page.keyboard.press("Escape"); asking = true; await open(); await waits().getByRole("button", { name: "Ver em Pedidos" }).click(); await expect(page).toHaveURL(/execucoes\/esperando$/); await expect(button("Esperando você")).toHaveAttribute("aria-pressed", "true"); await expect(page.locator(".runs-table tbody tr")).toHaveCount(5); await page.unroute("**/api/state");
});
test("épocas e temas ficam em pé sobre a caixa de escrever, sem cobrir nada", async () => {
  await send("settings", { season: "on" }); await page.setViewportSize({ width: 1920, height: 1080 });
  for (const [name, date] of [["natal", "2026-12-25"], ["ano-novo", "2026-12-31"]] as const) {
    await page.route("**/api/state", async route => { try { const r = await route.fetch(), s = await r.json(); await route.fulfill({ response: r, json: { ...s, now: new Date(`${date}T12:00:00`).getTime() } }); } catch { /* closed */ } });
    await open(); const scene = page.locator(".season-first > .snowmen, .season-first > .party").first(); await expect(scene).toBeVisible(); const box = (await page.locator(".inicio-screen").getByRole("textbox").first().locator("xpath=..").boundingBox())!, who = await scene.locator(":scope > *:not(.ground)").evaluateAll(all => all.filter(x => getComputedStyle(x).visibility === "visible").map(x => x.getBoundingClientRect()).filter(r => r.width > 0).map(r => [r.left, r.top, r.right, r.bottom])); expect(who.length).toBeGreaterThan(1); await photo(`${name}-1920`); expect(who.filter(([l, t, r, b]) => l! < box.x + box.width && r! > box.x && t! < box.y + box.height && b! > box.y)).toEqual([]); await photo(`${name}-1920`); await page.unroute("**/api/state");
  }
  await send("settings", { season: "off" }); await page.setViewportSize({ width: 1366, height: 768 });
});
