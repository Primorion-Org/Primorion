/** One conversation in every place: the same names, the wait with its time and Parar, and the error with its button. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-igual-")), errors: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, page: Page, loja = "", asks = "", asksOne = "";
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); };
const photos = async (name: string) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [w, h] of [[1366, 768], [2560, 1080]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/igual-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const button = (name: string | RegExp, at: Page | Locator = page) => at.getByRole("button", { name, exact: typeof name === "string" }), field = () => page.getByLabel("Escreva para a IA"), feed = () => page.getByRole("log", { name: "Falas da conversa" }), who = () => page.getByLabel("Quem responde");
const say = async (text: string) => { await field().fill(text); await field().press("Enter"); };
/** The same in the Início, in the project and in the request. */
const same = async (place: string) => {
  await expect(field()).toHaveCount(1); await expect(who()).toHaveValue("claude-code"); await expect(page.getByText("Cada mensagem usa a cota da sua IA.")).toBeVisible();
  await field().fill("linha 1"); await field().press("Shift+Enter"); await expect(field()).toHaveValue("linha 1\n");
  await say("espere aí"); await expect(field()).toHaveValue(""); await expect(page.locator(".talk2-me").last()).toHaveText("espere aí"); const wait = page.locator(".talk2-wait"); await expect(wait).toContainText(/Claude Code/); await expect(wait.locator("time")).toHaveText(/^[1-9]\d* s$/); await photos(`${place}-espera`);
  await button("Parar").click(); await expect(button("Tentar de novo")).toBeVisible({ timeout: 20_000 }); await expect(button("Enviar")).toBeVisible();
  await say(`limite ${place}`); await expect(page.getByRole("alert").filter({ has: button("Tentar de novo") })).toContainText(/limite/i, { timeout: 20_000 }); await expect(button("Responder com Codex")).toBeVisible(); await photos(`${place}-erro`);
  const said = await page.locator(".talk2-me").count(); await button("Tentar de novo").click(); await expect(feed()).toContainText(`Resposta para limite ${place}.`, { timeout: 20_000 }); await expect(page.locator(".talk2-me")).toHaveCount(said); await expect(button("Tentar de novo")).toHaveCount(0); await expect(who()).toHaveValue("claude-code");
  await expect(page.getByText(/^Claude Code, em \d+ s/).last()).toBeVisible(); await expect(button("Copiar esta resposta").last()).toBeVisible(); await photos(`${place}-resposta`);
};

test.beforeAll(async ({ browser }) => {
  mkdirSync(path.join(dir, "loja")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja\n");
  const ai = (name: string, body: string) => { const file = path.join(dir, name); writeFileSync(file, `#!${process.execPath}\n${body}`); chmodSync(file, 0o755); return file; };
  const claude = ai("claude", `const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), p = JSON.parse(args[args.indexOf("--json-schema") + 1]).properties;
const last = [...prompt.matchAll(/espere aí|limite (inicio|projeto|pedido)|perguntas?|código de barras/g)].at(-1)?.[0] ?? "", talk = !!(p.resposta || p.proposta), once = ${JSON.stringify(dir)} + "/vez-" + last.replace(/ /g, "-");
if (talk && /limite/.test(last) && !fs.existsSync(once)) { fs.writeFileSync(once, ""); console.log(JSON.stringify({ type: "result", subtype: "error", is_error: true, result: "You've hit your usage limit" })); process.exit(1); }
const none = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" }, text = "Resposta para " + last + ".";
const two = [{ pergunta: "Quem vai usar?", motivo: "Muda a tela.", opcoes: ["Só eu", "Todos"] }, { pergunta: "Onde vai rodar?", motivo: "", opcoes: ["Aqui", "Na internet"] }];
const body = p.resposta ? { resposta: text } : p.proposta ? { texto: text, perguntas: last === "perguntas" ? two.map(({ pergunta, opcoes }) => ({ pergunta, opcoes })) : [], projeto: "", proposta: none } : p.passos ? { resumo: "O plano está pronto.", passos: ["x"], riscos: [], pendencias: [], perguntas: prompt.includes("DUAS") ? two : [] } : p.decisao ? { decisao: "aprovado", resumo: "ok", achados: [] } : { resumo: "feito", pendencias: [] };
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 9, output_tokens: 9 }, modelUsage: {}, permission_denials: [], structured_output: body })), talk && last === "espere aí" ? 90000 : 1100);`);
  const codex = ai("codex", `const a = process.argv.slice(2); if (a[0] === "--version") console.log("0.172.0"); process.exit(0);`), evidencePath = path.join(dir, "prova.json");
  const proof = (file: string, program: string, supervisor: string, cases: readonly string[]) => writeFileSync(path.join(dir, file), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor, claudeVersion: "1.0.0", program: programIdentity(program), cases: cases.map(name => ({ name, passed: true, detail: "" })) }));
  proof("prova.json", claude, supervisorDigest(), PROOFS.claude); proof("verificacao-codex.json", codex, codexDigest(), [...PROOFS.processes, ...PROOFS.codex]);
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  loja = (await send("projects", { name: "Loja", description: "Loja de roupas", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: [], mainKind: "completo", parts: [] })).id;
  const make = async (title: string, objective: string) => { const r = await send("runs", { projectId: loja, title, objective, criteria: "x", scenario: "success", requireApproval: true, mode: "real", deliver: "documentos", budgetUsd: 0, pace: "etapa" }), id = r.id ?? r.run.id; await send(`runs/${id}/advance`, {}); await expect.poll(async () => { const d = await send(`runs/${id}`); return !d.working && d.outputs.length > 0; }, { timeout: 30_000 }).toBe(true); return id; };
  asksOne = await make("Etiqueta", "x"); asks = await make("Fiado", "DUAS");
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of [45]\d\d/.test(m.text())) errors.push(m.text()); });
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("Início: nomes, espera com tempo, Parar, erro com botão, e as perguntas com “Responder”", async () => {
  test.setTimeout(120_000); await open("conversas"); await same("inicio");
  await say("me faça perguntas"); await expect(button("Só eu")).toBeVisible({ timeout: 20_000 }); await button("Só eu").click(); await expect(button("Responder")).toBeEnabled(); await photos("inicio-perguntas"); await button("Responder").click(); await expect(page.locator(".talk2-me").last()).toHaveText("Quem vai usar? Só eu");
});
test("Resumo do projeto: “Só conversar” envia no primeiro clique e a conversa abre já respondendo; a aba é igual ao Início", async () => {
  test.setTimeout(120_000); await open(`projetos/${loja}`); await expect(field()).toBeVisible(); await expect(button("Só conversar")).toBeDisabled(); await field().fill("espere aí"); await photos("resumo");
  let sent = 0; page.on("request", r => { if (r.method() === "POST" && /\/api\/chats$/.test(r.url())) sent++; });
  await button("Só conversar").click(); await expect(page.getByRole("tab", { name: "Conversa" })).toHaveAttribute("aria-selected", "true"); await expect(page.locator(".talk2-me")).toHaveText("espere aí"); await expect(button("Parar")).toBeVisible(); await expect(field()).toHaveValue(""); expect(sent).toBe(1);
  await button("Parar").click(); await expect(button("Tentar de novo")).toBeVisible({ timeout: 20_000 }); await same("projeto");
  // Enter does the same, and the field is empty when the person comes back. The request keeps its own button.
  await page.getByRole("tab", { name: "Resumo" }).click(); await expect(field()).toHaveValue(""); await say("código de barras"); await expect(feed()).toContainText("Resposta para código de barras.", { timeout: 20_000 }); await expect(page.locator(".talk2-me")).toHaveCount(1);
  await page.getByRole("tab", { name: "Resumo" }).click(); await field().fill("Exportar a lista"); await button("Fazer um pedido").click(); await expect(page.getByRole("dialog").getByLabel("O que você quer")).toHaveValue("Exportar a lista"); await page.keyboard.press("Escape");
});
test("Resumo, com tudo parado: nada se perde, e o motivo fica em uma linha acima do campo", async () => {
  await send("stop-all", {}); await open(`projetos/${loja}`); await field().fill("Uma ideia"); await button("Só conversar").click();
  await expect(field()).toHaveValue("Uma ideia"); const why = page.locator(".cnv-why"); await expect(why).toHaveText("Tudo está parado. Volte a trabalhar para conversar."); expect((await why.boundingBox())!.y).toBeLessThan((await field().boundingBox())!.y); await expect(button("Enviar")).toBeDisabled(); await photos("parado");
  await open(`execucoes/${asksOne}`); await page.getByRole("tab", { name: "Conversa" }).click(); await expect(why).toHaveText("Tudo está parado. Volte a trabalhar para conversar.");
  await send("resume-all", {});
});
test("pedido: a mesma conversa, com tempo, Parar e pedir de novo sem repetir a mensagem", async () => {
  test.setTimeout(120_000); await open(`execucoes/${asksOne}`); await page.getByRole("tab", { name: "Conversa" }).click(); await expect(feed()).toContainText("O plano está pronto."); await same("pedido");
  expect((await send(`runs/${asksOne}`)).messages.filter((m: any) => m.body === "limite pedido")).toHaveLength(1);
  // What was written stays, and another AI is only chosen by the person, who is told where it goes.
  await field().fill("ainda não enviei"); await who().selectOption("codex"); await expect(page.getByText("Você escolheu outra IA.")).toContainText("Codex"); await photos("pedido-outra-ia"); await open("painel"); await open(`execucoes/${asksOne}`); await page.getByRole("tab", { name: "Conversa" }).click(); await expect(field()).toHaveValue("ainda não enviei"); await expect(who()).toHaveValue("claude-code"); await field().fill("");
  for (const width of [420, 760]) { await page.setViewportSize({ width, height: 800 }); await page.waitForTimeout(100); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); } await page.setViewportSize({ width: 1366, height: 768 });
});
test("perguntas do pedido: os mesmos botões", async () => {
  await open(`execucoes/${asks}`); const ask = page.locator("#ped-perguntas"); await button("Só eu", ask).or(button(/^Só eu/, ask)).first().click(); await expect(page.getByLabel("Resposta: Quem vai usar?")).toHaveValue("Só eu"); await expect(ask.locator(".talk2-pick").first()).toBeVisible(); await photos("pedido-perguntas");
});
test("Sugerir com a IA: espera com tempo, Parar, erro com botão, e responde do mesmo jeito", async () => {
  let wait = 0, fail = false; const asked: any[] = [];
  await page.route(/request-advice$/, async route => { const body = route.request().postDataJSON(); asked.push(body); await new Promise(r => setTimeout(r, wait)); await (fail ? route.fulfill({ status: 409, json: { error: "O limite do Claude Code acabou por agora." } }) : route.fulfill({ json: { questions: body.answers ? [] : [{ question: "Quem vai usar?", reason: "Muda a tela.", options: ["Só eu", "Todos"] }, { question: "Onde vai rodar?", reason: "", options: ["Aqui"] }], criteria: ["Abre no Excel"], tokens: 900, costUsd: null } })).catch(() => {}); });
  // The answer that was chosen is not sent yet: the Primorion itself asks before leaving.
  await page.evaluate(id => { location.hash = `#/projetos/${id}`; }, loja); const leave = page.getByRole("dialog", { name: "Sair sem salvar?" }); await leave.getByRole("button", { name: "Continuar aqui" }).click(); await expect(page.getByLabel("Resposta: Quem vai usar?")).toHaveValue("Só eu"); await page.evaluate(id => { location.hash = `#/projetos/${id}`; }, loja); await leave.getByRole("button", { name: "Sair sem salvar" }).click(); await expect(page.locator("main h1")).toContainText("Loja");
  await open(`projetos/${loja}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); const box = page.getByRole("dialog"), help = button("Sugerir com a IA", box); await box.getByLabel("O que você quer").fill("Exportar a lista");
  wait = 9000; await help.click(); await expect(box.locator(".talk2-wait")).toContainText("A IA está lendo o projeto e o seu pedido"); await expect(box.locator(".talk2-wait time")).toHaveText(/^[1-9]\d* s$/); await photos("sugerir-espera"); await button("Parar", box).click(); await expect(help).toBeEnabled();
  wait = 0; fail = true; await help.click(); await expect(box.getByRole("alert").filter({ hasText: "O limite do Claude Code acabou" })).toBeVisible(); await photos("sugerir-erro"); fail = false; await button("Tentar de novo", box).click();
  await expect(button("Responder", box)).toBeDisabled(); await button("Só eu", box).click(); await expect(button("Só eu", box)).toHaveAttribute("aria-pressed", "true"); await button("Responder", box).scrollIntoViewIfNeeded(); await photos("sugerir-perguntas"); await button("Responder", box).click();
  await expect.poll(() => asked.at(-1).answers).toEqual([{ question: "Quem vai usar?", answer: "Só eu" }]); await expect(box.getByLabel("O que você quer")).toHaveValue(/Quem vai usar\? Só eu/);
});
test("trocar de conversa ou de IA não mexe no lugar de escrever, e o aviso da troca explica e sai sozinho", async () => {
  for (const [w, h] of [[2560, 1080], [1366, 768]] as const) {
    await page.setViewportSize({ width: w, height: h }); await open(""); const list = page.getByRole("complementary", { name: "Conversas" }).locator("nav a, nav button"); await list.first().waitFor(); const seen = new Set<string>(), y = async () => { const b = (await field().boundingBox())!; return `${Math.round(b.y)} ${Math.round(b.height)}`; };
    for (let n = 0; n < await list.count(); n++) { await list.nth(n).click(); await page.waitForTimeout(500); if (await field().count() && await page.locator(".talk2-me").count()) seen.add(await y()); } expect(await page.locator(".talk2-write").evaluate(f => [...f.children].every(c => c.getBoundingClientRect().right <= f.getBoundingClientRect().right))).toBe(true);
    expect([...seen], `${w}`).toHaveLength(1); const now = await y(), other = await who().locator("option").evaluateAll((all, at) => all.map(o => (o as HTMLOptionElement).value).find(v => v && v !== at)!, await who().inputValue());
    await who().selectOption(other); await expect(page.locator(".aik-passing")).toContainText("ela recebe o que já foi dito"); expect(await y(), "com o aviso").toBe(now); if (w === 2560) { await photos("troca-de-ia"); await page.setViewportSize({ width: w, height: h }); await expect(page.locator(".aik-passing")).toHaveCount(0, { timeout: 25_000 }); expect(await y()).toBe(now); }
  }
});
