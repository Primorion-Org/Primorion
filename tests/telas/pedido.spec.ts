/** How a request is, said the same everywhere, and the open request and the open project: what went wrong is the first thing, with the cause and the button that solves it. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { walk } from "./robo.ts";
import { startServer } from "../../src/api/server.ts";
import { programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-pedido-")), account = path.join(dir, "conta"), errors: string[] = [], asked: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, page: Page, main = "", calm = "";
const runs: Record<string, string> = {};
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); };
const photo = async (name: string, sizes: readonly (readonly [number, number])[] = [[1366, 768]], themes: readonly string[] = ["light", "dark"]) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [width, height] of sizes) for (const theme of themes) { await page.setViewportSize({ width, height }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${width}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 });
};
const ALL = [[420, 900], [1093, 614], [1366, 768], [1920, 1080]] as const;
/** Nothing goes out of the window to the side. */
const fits = async (what: string) => { for (const [width, height] of ALL) { await page.setViewportSize({ width, height }); await page.waitForTimeout(80); expect(await page.evaluate(() => { const m = document.querySelector("main")!; return Math.max(document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth); }), `${what} em ${width}`).toBeLessThanOrEqual(0); } await page.setViewportSize({ width: 1366, height: 768 }); };
const until = async (id: string, done: (run: any) => boolean) => { await expect.poll(async () => { const s = (await send("state")).runs.find((r: any) => r.id === id); return !s.working && done(s); }, { timeout: 40_000, intervals: [200] }).toBe(true); };
const make = async (title: string, objective: string, more: object = {}, go = true) => { const { id } = await send("runs", { projectId: main, title, objective, criteria: "Aparece na lista\nNão perde o que já existe", scenario: "success", requireApproval: true, mode: "real", budgetUsd: 0, again: true, pace: "decisao", ...more }); if (go) await send(`runs/${id}/advance`, {}); return id as string; };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(200_000);
  mkdirSync(path.join(dir, "mercadinho")); mkdirSync(path.join(dir, "calmo")); mkdirSync(path.join(dir, "mercadinho", "programa", "icones"), { recursive: true }); writeFileSync(path.join(dir, "mercadinho", "programa", "icones", "logo-loja.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f766e"/><circle cx="32" cy="32" r="15" fill="#fff"/></svg>'); writeFileSync(path.join(dir, "mercadinho", "README.md"), "# Mercadinho\n"); writeFileSync(path.join(dir, "calmo", "README.md"), "# Calmo\n"); writeFileSync(path.join(dir, "mercadinho", "t.mjs"), 'import { existsSync } from "node:fs"; if (existsSync("QUEBRA.md")) { console.log("fiado.test.ts\\n  recusa venda acima do limite\\n  11 passaram, 1 falhou"); process.exit(1); } console.log("12 passaram");\n'); writeFileSync(account, "x");
  const claude = path.join(dir, "claude"), evidencePath = path.join(dir, "prova.json");
  writeFileSync(claude, `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2);
if (prompt.includes("SEMCONTA") && !fs.existsSync(${JSON.stringify(path.join(dir, "voltou"))})) { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" })); process.exit(1); }
const s = JSON.parse(args[args.indexOf("--json-schema") + 1]).properties;
const body = s.passos ? { resumo: "O fiado nasce na própria venda e soma na conta do cliente. Uma tela nova mostra quem deve.", passos: ["Guardar a conta de cada cliente", "Pôr o botão Fiado no fim da venda", "Criar a tela com quem deve"], riscos: ["Clientes com o mesmo nome podem ser confundidos"], pendencias: [], perguntas: prompt.includes("PERGUNTE") ? [{ pergunta: "Até quanto um cliente pode dever?", motivo: "Muda a tela e o cálculo.", opcoes: ["R$ 200", "Sem limite"] }] : [] } : s.decisao ? { decisao: "aprovado", resumo: "O limite é conferido antes de gravar.", achados: [] } : { resumo: "Criei o botão Fiado, a conta de cada cliente e a tela com quem deve há mais tempo primeiro.", pendencias: ["Mandar a conta pelo WhatsApp"] };
if (s.pendencias && !s.passos) { fs.writeFileSync("fiado.ts", "export const limite = 200;\\n"); fs.writeFileSync("quem-deve.ts", "export const lista = [];\\n"); if (prompt.includes("QUEBRE")) fs.writeFileSync("QUEBRA.md", String(process.hrtime.bigint())); }
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0.1, usage: { input_tokens: 38000, output_tokens: 1200 }, modelUsage: {}, permission_denials: [], structured_output: body })), prompt.includes("DEVAGAR") ? 90000 : 60);
`); chmodSync(claude, 0o755);
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "p.sqlite"), environment: { terminal: async (script: string) => { asked.push(/claude auth login/.exec(script)?.[0] ?? "outro"); }, platform: "linux" }, real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => null }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  const project = async (name: string, folder: string) => (await send("projects", { name, description: "Estoque, vendas e fiado do mercado da esquina.", rootPath: path.join(dir, folder), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["node t.mjs"], mainKind: "completo", parts: [] })).id;
  main = await project("Mercadinho", "mercadinho"); calm = await project("Calmo", "calmo");
  runs.novo = await make("Entrada pelo celular", "x", {}, false);
  runs.etapa = await make("Relatório do dia", "x", { pace: "etapa" }); await until(runs.etapa, r => r.waits === "resume");
  runs.pergunta = await make("Fiado na venda", "PERGUNTE"); await until(runs.pergunta, r => r.waits === "questions");
  runs.pronto = await make("Cadastro de produtos", "x"); await until(runs.pronto, r => r.waits === "checks"); await send(`runs/${runs.pronto}/decide`, { decision: "approved", reason: "", fingerprint: (await send(`runs/${runs.pronto}`)).fingerprint }).then(() => send(`runs/${runs.pronto}/advance`, {}).catch(() => {})); await until(runs.pronto, r => r.waits === "result");
  runs.testes = await make("Aviso de estoque", "QUEBRE", { pace: "fim" });
  // Even “só no fim” asks once before the first tests: they run with the access of the person.
  await until(runs.testes, r => r.waits === "checks"); await send(`runs/${runs.testes}/decide`, { decision: "approved", reason: "", fingerprint: (await send(`runs/${runs.testes}`)).fingerprint }).then(() => send(`runs/${runs.testes}/advance`, {}).catch(() => {})); await until(runs.testes, r => r.waits === "attention");
  runs.conta = await make("Central de pendências", "SEMCONTA"); await until(runs.conta, r => r.waits === "attention");
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); rmSync(dir, { recursive: true, force: true }); });

test("projeto com problema: vermelho, em cima, com a causa e o botão que resolve, e a contagem é a das linhas", async () => {
  await open(`projetos/${main}`);
  const bad = page.getByRole("region", { name: /^Deu problema neste projeto/ }), wait = page.getByRole("region", { name: /^Esperando você neste projeto/ });
  await expect(bad.locator("article")).toHaveCount(2); await expect(bad).toContainText("Parou: falta entrar na conta do Claude Code"); await expect(bad.locator(".sit-count")).toHaveText("2"); await expect(page.locator("main")).not.toContainText(/Resolver um problema|erro aberto/);
  await page.getByRole("button", { name: "Agora não" }).click().catch(() => {});
  await photo("situacao-projeto", ALL);
  const lines = wait.locator("article"), number = Number(await wait.locator(".sit-count").innerText()); if (await lines.count() < number) await wait.getByRole("button", { name: /^Mostrar/ }).click(); await expect(lines).toHaveCount(number);
  expect(await bad.evaluate(e => { const other = document.querySelector(".sit-block.sit-espera")!; return e.getBoundingClientRect().bottom < other.getBoundingClientRect().top && e.getBoundingClientRect().bottom < innerHeight; })).toBe(true); await fits("projeto");
  await bad.getByRole("button", { name: "Entrar na conta: Central de pendências" }).click(); await expect(page).toHaveURL(/configuracoes\/ias$/); await expect.poll(() => asked).toEqual(["claude auth login"]);
});
test("pedidos: o que quebrou vem primeiro, com a mesma cor, o mesmo símbolo e a mesma causa", async () => {
  await open("execucoes"); await expect(page.locator("tbody tr").first()).toContainText("Deu problema"); await expect(page.locator("tbody tr").first()).toContainText("Falta entrar na conta do Claude Code"); await photo("situacao-pedidos", ALL);
  await page.getByRole("button", { name: /^Com problema/ }).click(); await expect(page.locator("tbody tr")).toHaveCount(2); await fits("pedidos");
  await open(`execucoes/${runs.conta}`); await expect(page.getByRole("alert")).toContainText("Parou: falta entrar na conta do Claude Code"); await photo("situacao-pedido");
  await open("erros"); await expect(page.locator(".picker button").first()).toContainText("Deu problema"); await photo("situacao-erros");
});

test("quantos esperam: o Início, o menu e o Painel dizem o número de linhas da lista de Pedidos", async () => {
  await open("execucoes/esperando"); const lines = await page.locator("tbody tr").count(); expect(lines).toBe((await send("state")).runs.filter((r: any) => r.waits).length);
  await expect(page.locator(".mold-list").getByRole("link", { name: /^Pedidos/ })).toContainText(String(lines)); await page.getByRole("button", { name: /^Com problema/ }).click(); expect(await page.locator("tbody tr").count()).toBeLessThan(lines);
  await open("painel"); await expect(page.locator("main").locator("a, button").filter({ hasText: "Esperam você" }).first()).toContainText(String(lines));
  await open(""); const day = page.getByRole("region", { name: "Precisa de você" }); await day.getByRole("button", { name: /^Mostrar o/ }).click(); await expect(day.getByRole("listitem")).toHaveCount(lines);
});
const foot = () => page.getByRole("region", { name: "O que falta de você" });
test("pedido aberto: o que falta da pessoa está sempre no pé, em todas as situações", async () => {
  const cases = { novo: ["Guardado. Ainda não começou", "Iniciar pedido"], etapa: ["Parado, esperando você", "Avançar uma etapa"], pergunta: ["A IA fez uma pergunta", "Responder e continuar"], pronto: ["Aprovar o resultado?", "Aprovar e trazer para o projeto"], testes: ["O que fazer com este erro?", "Tentar corrigir de novo"], conta: ["O que fazer com este erro?", "Entrar na conta"] } as const;
  for (const [key, [title, button]] of Object.entries(cases)) {
    await open(`execucoes/${runs[key]}`); await expect(foot()).toContainText(title); await expect(foot().getByRole("button", { name: button, exact: true })).toBeInViewport(); await photo(`pedido-${key}`, ALL); await fits(`pedido ${key}`);
    for (const tab of await page.getByRole("tab").all()) { await tab.click(); await expect(foot()).toBeInViewport(); }
  }
  await open(`execucoes/${runs.testes}`); await expect(page.getByRole("alert")).toContainText("Parou: ainda não passou depois de 2 correções"); await page.getByRole("tab", { name: "Registro" }).click(); await expect(foot()).toContainText("Parou: ainda não passou");
  await open(`execucoes/${runs.pronto}`); await page.getByRole("tab", { name: "Conversa" }).click(); await photo("aba-conversa", ALL); await page.getByRole("tab", { name: /^O que mudou/ }).click(); await page.locator(".leaf").first().waitFor(); await photo("aba-mudou"); await page.getByRole("tab", { name: "Registro" }).click(); await photo("aba-registro", ALL); await fits("registro");
  await page.getByRole("button", { name: "Ver o fluxo inteiro" }).click(); await expect(page.getByRole("dialog")).toContainText("Se não passar, vai para “Implementar”, até 2 vezes"); await photo("fluxo-inteiro"); await page.keyboard.press("Escape");
});
test("limites: três escolhas com o número à vista, os mesmos números para ajustar, e abrir fica lembrado", async () => {
  await open(`execucoes/${runs.etapa}`); await page.getByRole("tab", { name: "Pedido e limites" }).click(); const box = page.getByRole("group", { name: "Até onde as IAs podem ir" });
  await expect(box).toContainText("Sem limite por enquanto. Ainda não sei"); await box.getByLabel(/^Equilibrado/).check(); await page.getByRole("button", { name: "Salvar" }).click(); await expect.poll(async () => { const { run } = await send(`runs/${runs.etapa}`); return [run.maxMinutes, run.maxTokens]; }).toEqual([90, 5_000_000]);
  await box.getByRole("button", { name: "Ajustar" }).click(); await box.getByLabel("Vezes que pode corrigir").fill("5"); await box.getByLabel("Tokens (mil)").fill("10"); await expect(box).toContainText("Seu ajuste"); await expect(box).toContainText("Este pedido já gastou"); await photo("aba-limites", ALL); await fits("limites");
  await box.getByLabel("Tokens (mil)").fill(""); await page.getByRole("button", { name: "Salvar" }).click(); await expect.poll(async () => { const { run } = await send(`runs/${runs.etapa}`); return [run.maxTokens, run.counters.extra.retry]; }).toEqual([null, 3]);
  await page.reload(); await page.getByRole("tab", { name: "Pedido e limites" }).click(); await expect(box.getByLabel("Vezes que pode corrigir")).toHaveValue("5");
  await open(`projetos/${main}`); await page.getByRole("button", { name: "Novo pedido" }).first().click(); await page.getByRole("dialog").getByText("Quem trabalha, limites e modo", { exact: true }).click(); await expect(page.getByRole("dialog").getByLabel(/^Econômico/)).toBeVisible(); await photo("novo-pedido-limites"); await page.keyboard.press("Escape");
});
test("pedir mudança: o que a pessoa escreve vai para a IA em um clique, e ela trabalha de novo", async () => {
  await open(`execucoes/${runs.pronto}`); await foot().getByRole("button", { name: "Pedir mudança" }).click(); await page.getByLabel("O que mudar", { exact: true }).fill("Falta a data"); await page.getByRole("button", { name: "Enviar para a IA" }).click();
  await expect.poll(async () => (await send(`runs/${runs.pronto}`)).stages.filter((s: any) => s.nodeId === "implementar").length, { timeout: 30_000 }).toBeGreaterThan(1);
});

test("projeto aberto: quatro jeitos de abrir, a última entrega, o campo no pé, e configurar tudo ali mesmo", async () => {
  await open(`projetos/${calm}`); await expect(page.getByText("Nenhuma IA trabalha neste projeto")).toBeVisible(); await photo("projeto-calmo");
  await page.getByRole("tab", { name: "Configurar" }).click(); await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Calmo"); await photo("projeto-configurar", ALL); await fits("configurar");
  await page.getByLabel("O que é").fill("Um lugar calmo"); await page.getByLabel("Na equipe: Design").click(); await page.getByLabel("Comandos").fill("node t.mjs\nnpm run build"); const bar = page.getByRole("region", { name: "Mudanças não salvas" }); await expect(bar).toContainText("Mudanças em 3 partes"); await photo("projeto-salvar", ALL);
  await bar.getByRole("button", { name: "Desfazer" }).click(); await expect(bar).toHaveCount(0); await expect(page.getByLabel("O que é")).toHaveValue(/^Estoque/);
  await page.getByLabel("O que é").fill("Um lugar calmo"); await page.getByLabel("Permitir que as IAs trabalhem neste projeto").click(); await bar.getByRole("button", { name: "Salvar" }).click(); await expect(bar).toHaveCount(0);
  const saved = (await send("state")).projects.find((p: any) => p.id === calm); expect([saved.description, saved.allowAgents, saved.checks, saved.name]).toEqual(["Um lugar calmo", false, ["node t.mjs"], "Calmo"]);
  await page.evaluate(() => document.querySelector("main")!.scrollTo(0, 99999)); await photo("projeto-risco");
});
test("projeto com trabalho: funcionalidades agem pela linha, e o que se escreve vai para o pedido ou para a conversa", async () => {
  runs.lento = await make("Etiqueta de preço", "DEVAGAR"); await expect.poll(async () => (await send("state")).runs.find((r: any) => r.id === runs.lento).going?.name).toBe("Planejamento");
  await open(`projetos/${main}`); await expect(page.getByRole("button", { name: "Interromper: Etiqueta de preço" })).toBeVisible(); await photo("projeto-resumo", ALL); await page.evaluate(() => document.querySelector("main")!.scrollTo(0, 500)); await photo("projeto-resumo-baixo");
  await open(`execucoes/${runs.lento}`); await photo("pedido-andando", ALL); await open(`projetos/${main}`);
  await page.getByRole("tab", { name: /^Pedidos/ }).click(); await expect(page.locator(".ped-feature").first()).toContainText("Deu problema"); await page.getByRole("button", { name: "Tentativas de Aviso de estoque" }).click(); await photo("projeto-funcionalidades", ALL); await fits("funcionalidades");
  await page.getByRole("button", { name: "Fazer de novo: Aviso de estoque" }).click(); await expect(page.getByRole("dialog")).toContainText("Fazer de novo, com ajustes"); await page.keyboard.press("Escape");
  await page.getByLabel("Escreva para a IA").fill("Dá para ler código de barras?"); await page.getByRole("button", { name: "Só conversar" }).click(); await expect(page.locator(".talk2-me")).toHaveText("Dá para ler código de barras?"); await expect(page.getByLabel("Escreva para a IA")).toHaveValue(""); await photo("projeto-conversa", ALL);
  await page.getByRole("tab", { name: "Documentos" }).click(); await page.getByText("README.md").first().waitFor(); await photo("projeto-documentos"); await page.locator(".page-head").getByText("Abrir em").click(); await expect(page.locator(".page-head").getByRole("button", { name: "Terminal", exact: true })).toBeVisible(); await photo("projeto-abrir-em"); await page.keyboard.press("Escape");
});
test("etapas: com a barra arrastada até o fim, clicar em uma etapa não leva a barra de volta ao começo", async () => {
  await page.setViewportSize({ width: 820, height: 768 }); await open(`execucoes/${runs.testes}`); const bar = page.locator(".ped-way");
  expect(await bar.evaluate(b => b.scrollWidth - b.clientWidth)).toBeGreaterThan(60);
  for (const name of [/^Sua aprovação/, /^Planejamento/]) {
    const step = bar.getByRole("button", { name }); await step.scrollIntoViewIfNeeded(); if (name.source.includes("Sua")) await bar.evaluate(b => { b.scrollLeft = b.scrollWidth; }); const before = await bar.evaluate(b => b.scrollLeft);
    await step.click(); await expect(step).toHaveAttribute("aria-pressed", "true"); await page.waitForTimeout(300);
    expect(Math.abs(await bar.evaluate(b => b.scrollLeft) - before)).toBeLessThan(20); const [b, o] = [(await bar.boundingBox())!, (await step.boundingBox())!]; expect(o.x).toBeGreaterThanOrEqual(b.x - 1); expect(o.x + o.width).toBeLessThanOrEqual(b.x + b.width + 1);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
});
test("configurar: a imagem achada na pasta é oferecida, e só entra se a pessoa quiser; os botões da pasta ficam na linha do campo", async () => {
  await send(`projects/${main}`, { ...(await send("state")).projects.find((p: any) => p.id === main), mainKind: "back" });
  await open(`projetos/${main}`); await page.getByRole("tab", { name: "Configurar" }).click(); await expect(page.getByText("Achei esta imagem na pasta do projeto")).toBeVisible(); await expect(page.getByText("programa/icones/logo-loja.svg")).toBeVisible();
  const swap = page.getByRole("button", { name: "Trocar a pasta: Principal" }), kind = page.locator(".ped-folder .field").first(); const [a, b] = [(await swap.boundingBox())!, (await kind.locator("select, button, [role=combobox]").first().boundingBox())!];
  expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThanOrEqual(1); await photo("pastas", [[1366, 768], [2560, 1080]]);
  expect((await send("state")).settings.projectImages ?? "{}").not.toContain(main); await page.getByRole("button", { name: "Usar esta imagem" }).click(); await expect(page.getByText("Achei esta imagem na pasta do projeto")).toHaveCount(0); expect((await send("state")).settings.projectImages).toContain(main);
});
test("o robô clica em tudo que só mostra, e nada some, pula, cobre ou perde o teclado", async () => {
  test.setTimeout(900_000); const wrong: string[] = [];
  const routes = ["", "painel", "projetos", `projetos/${main}`, "execucoes", ...["testes", "pergunta", "pronto", "conta"].map(k => `execucoes/${runs[k]}`), "erros", "fluxos", "agentes", "skills", "mcps", "loja", "configuracoes", "configuracoes/ias", "configuracoes/aparencia", "configuracoes/conexoes", "ajuda"];
  for (const width of [820, 1366]) { await page.setViewportSize({ width, height: 768 }); for (const route of routes) for (const w of await walk(page, route, open)) wrong.push(`${width} px, ${w}`); }
  await page.setViewportSize({ width: 1366, height: 768 }); if (wrong.length) console.log(`ROBO ${wrong.length}\n${wrong.join("\n")}`); expect(wrong).toEqual([]);
});
