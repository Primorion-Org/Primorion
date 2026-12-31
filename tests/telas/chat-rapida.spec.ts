/** The conversation answers soon: what the Primorion knows comes at once and without an AI, as in the test 6 of the owner (a request that stopped because the account left). */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-rapida-")), errors: string[] = [], log = path.join(dir, "chamadas.txt");
let server: Awaited<ReturnType<typeof startServer>>, page: Page, loja = "", run = "";
const CODEX = `#!${process.execPath}
const fs = require("fs"); fs.readFileSync(0, "utf8"); const e = x => console.log(JSON.stringify(x));
e({ type: "thread.started" }); e({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ texto: "Resposta do Codex.", perguntas: [], projeto: "", sugestoes: [], proposta: { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" } }) } }); e({ type: "turn.completed", usage: { input_tokens: 5, output_tokens: 5 } });
`;
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photo = async (name: string) => { if (!process.env.HARNESS_FOTOS) return; for (const theme of ["light", "dark"]) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${theme === "light" ? "claro" : "escuro"}.png` }); } await page.evaluate(() => { document.documentElement.dataset.theme = "light"; }); };
const field = () => page.getByLabel("Escreva para a IA"), feed = () => page.getByRole("log", { name: "Falas da conversa" }), quick = () => page.locator(".talk2-quick").last();
const fresh = async () => { await page.evaluate(() => { location.hash = "#/conversas"; }); await page.getByRole("button", { name: "Nova conversa" }).first().click().catch(() => {}); await expect(page.locator(".inicio-day")).toBeVisible(); };
const say = async (text: string) => { await field().fill(text); await page.keyboard.press("Enter"); };
const calls = () => readFileSync(log, "utf8").split("\n").filter(Boolean).length;
// A request stops because the account left; a conversation is answered, slowly, and tells that it was asked to think little.
const CLAUDE = `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
if (!schema.properties.texto) { console.log(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: "Not logged in · Please run /login" })); process.exit(1); }
fs.appendFileSync(${JSON.stringify(log)}, (args.includes("--effort") ? "leve" : "normal") + "\\n");
const a = { texto: args.includes("--effort") ? "Resposta rápida da IA." : "Resposta da IA, pensando mais.", perguntas: [], projeto: "", sugestoes: [], proposta: { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" } };
console.log(JSON.stringify({ type: "system", subtype: "init" }));
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 900, output_tokens: 80 }, modelUsage: {}, permission_denials: [], structured_output: a })), /devagar/.test(prompt) ? 6000 : 1200);
`;

test.beforeAll(async ({ browser }) => {
  const claude = path.join(dir, "claude"), codex = path.join(dir, "codex"), evidencePath = path.join(dir, "prova.json"); writeFileSync(codex, CODEX); chmodSync(codex, 0o755); mkdirSync(path.join(dir, "loja")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja da Ana\n"); writeFileSync(log, ""); writeFileSync(claude, CLAUDE); chmodSync(claude, 0o755);
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  writeFileSync(path.join(dir, "verificacao-codex.json"), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: codexDigest(), claudeVersion: "codex-cli 0.180.0", program: programIdentity(codex), cases: PROOFS.codex.map(name => ({ name, passed: true, detail: "" })) }));
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "on", theme: "light" });
  loja = (await send("projects", { name: "Loja da Ana", description: "Loja de roupas", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: [], mainKind: "completo", parts: [] })).id;
  run = (await send("runs", { projectId: loja, title: "Central de dependências inteligente", objective: "Criar a central", criteria: "x", scenario: "success", requireApproval: true, mode: "real", deliver: "documentos", budgetUsd: 0 })).id;
  await send(`runs/${run}/advance`, {}).catch(() => {});
  for (let i = 0; i < 200; i++) { const r = (await send("state")).runs.find((x: any) => x.id === run); if (r?.state === "BLOCKED") break; await new Promise(r => setTimeout(r, 100)); }
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${server.url}/#/conversas`); await field().waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("“Aconteceu algum problema?” é respondido na hora, sem IA, com a causa e os botões que resolvem", async () => {
  const before = Date.now(); await say("Aconteceu algum problema, vi um alerta");
  await expect(quick()).toContainText("Um pedido parou com problema"); expect(Date.now() - before).toBeLessThan(5000); expect(calls()).toBe(0);
  await expect(quick()).toContainText(run); await expect(quick()).toContainText("Central de dependências inteligente"); await expect(quick()).toContainText("Falta entrar na conta do Claude Code"); await expect(quick()).toContainText("Não usou nenhuma IA");
  await expect(quick().getByText(`Abrir o pedido ${run}`)).toBeVisible(); await expect(quick().getByText("Abrir Configurações, IAs")).toBeVisible(); await photo("rapida-problema");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
test("“Perguntar à IA mesmo assim” chama a IA para a mesma pergunta, e o que já se sabe fica à vista enquanto ela pensa", async () => {
  await quick().getByRole("button", { name: "Perguntar à IA mesmo assim" }).click(); await expect(feed()).toContainText("Resposta rápida da IA.", { timeout: 20_000 }); await expect(page.locator(".talk2-quick")).toHaveCount(0); expect(calls()).toBe(1);
  await fresh(); await say("Por que parou e como eu corrijo isso no código? responda devagar"); await expect(page.locator(".talk2-known")).toContainText("Enquanto a IA pensa, isto o Primorion já sabe"); await expect(page.locator(".talk2-known")).toContainText(run); await photo("rapida-enquanto-pensa");
  await expect(feed()).toContainText("Resposta rápida da IA.", { timeout: 25_000 }); await expect(page.locator(".talk2-known")).toHaveCount(0);
});
test("“Ver detalhes” diz onde o tempo foi, e “Pensar mais” pergunta de novo sem o raciocínio leve", async () => {
  await page.getByRole("button", { name: "Ver detalhes" }).last().click(); await expect(page.locator(".talk2-times")).toContainText("Onde o tempo foi: preparar"); await expect(page.locator(".talk2-times")).toContainText("abrir o programa da IA"); await photo("rapida-tempos");
  await page.getByRole("button", { name: "Pensar mais" }).click(); await expect(feed()).toContainText("Resposta da IA, pensando mais.", { timeout: 25_000 }); await expect(page.getByRole("button", { name: "Pensar mais" })).toHaveCount(0);
  expect(readFileSync(log, "utf8").trim().split("\n")).toEqual(["leve", "leve", "normal"]);
});
test("outras perguntas do que o Primorion sabe: situação, o que espera, conta e limite", async () => {
  await fresh(); const n = calls();
  await say("como estão os pedidos?"); await expect(quick()).toContainText("Com problema (1)");
  await say("o que está esperando por mim agora?"); await expect(quick()).toContainText("1 pedido espera você");
  await say("minha conta está conectada?"); await expect(quick()).toContainText("Claude Code");
  await say("cheguei no limite?"); await expect(quick()).toContainText("Nenhum pedido parou por limite"); await photo("rapida-varias"); expect(calls()).toBe(n);
});
test("a dica da IA mais rápida: com os tempos daqui, sem trocar sozinha; e a das IAs por chave aparece uma vez só", async () => {
  let ais: (own: any) => object[] = own => [{ ...own, usual: { ms: 31_000, of: 5 } }, { ...own, id: "codex", name: "Codex", usual: { ms: 6_000, of: 4 } }];
  await page.route(/\/api\/chats$/, async route => { if (route.request().method() !== "GET") return route.fallback(); const r = await route.fetch(), j = await r.json(); await route.fulfill({ response: r, json: { ...j, ais: ais(j.ais.find((a: any) => a.id === "claude-code")) } }).catch(() => { /* the page was opened again before this answer */ }); });
  const tip = page.locator(".talk2-faster"), who = page.getByLabel("Quem responde"); await page.reload(); await fresh(); await who.selectOption("claude-code"); await say("explique a loja em poucas linhas"); await expect(feed()).toContainText("Resposta rápida da IA.", { timeout: 20_000 });
  await expect(tip).toContainText("Codex costuma responder em cerca de 6 s, e Claude Code, em 30 s. Para trocar, escolha em “Quem responde”."); await expect(who).toHaveValue("claude-code"); await photo("rapida-dica");
  // Few answers, or a small difference, prove nothing.
  ais = own => [{ ...own, usual: { ms: 31_000, of: 5 } }, { ...own, id: "codex", name: "Codex", usual: { ms: 6_000, of: 2 } }]; await page.reload(); await expect(tip).toContainText("Para conversar, uma IA por chave"); await expect(tip).toContainText("Ela não abre a pasta"); await photo("rapida-dica-chave");
  await tip.getByRole("button", { name: "Agora não" }).click(); await expect(tip).toHaveCount(0); await page.reload(); await expect(feed()).toContainText("Resposta rápida da IA."); await expect(tip).toHaveCount(0); await page.unroute(/\/api\/chats$/);
});

test("a IA da conversa não é trocada sozinha: sem ela, a tela diz o motivo e espera a pessoa escolher, avisando para onde a conversa vai", async () => {
  await fresh(); await page.getByLabel("Quem responde").selectOption("claude-code"); await say("vamos conversar sobre a loja"); await expect(feed()).toContainText("Resposta rápida da IA.", { timeout: 20_000 }); const before = calls();
  // The Claude Code stops being ready (here, it is switched off). The Codex is ready, and must not be chosen for the person.
  await send("preferences", { ai: "claude-code", off: true }); await page.reload(); await field().waitFor();
  const swap = page.locator(".talk2-swap"); await expect(swap).toContainText("Claude Code, que responde nesta conversa, não pode responder agora"); await expect(swap).toContainText("O Primorion não troca de IA sozinho"); await expect(swap).toContainText("Resolver em Configurações, IAs");
  await expect(page.getByLabel("Quem responde")).toHaveValue(""); await field().fill("continue"); await expect(page.getByRole("button", { name: "Enviar" })).toBeDisabled(); await photo("rapida-sem-troca");
  const told = page.locator(".aik-ask"); await page.getByLabel("Quem responde").selectOption("codex"); await expect(told).toContainText("Agora quem responde é Codex"); await expect(told).toContainText("OpenAI"); await photo("rapida-escolheu-outra");
  await page.keyboard.press("Enter"); await expect(feed()).toContainText("Resposta do Codex.", { timeout: 20_000 }); await expect(swap).toHaveCount(0); expect(calls()).toBe(before);
});
