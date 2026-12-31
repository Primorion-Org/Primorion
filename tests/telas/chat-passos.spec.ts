/** While the AI answers, what it does is told; after a click, the conversation goes on by itself and takes the person along. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-passos-")), errors: string[] = [], projects = path.join(dir, "projetos"), log = path.join(dir, "chamadas.txt");
let server: Awaited<ReturnType<typeof startServer>>, page: Page, loja = "", team: string[] = [];
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
/** The sizes of the owner and a narrow one, light and dark. */
const photos = async (name: string) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [w, h] of [[1366, 768], [1093, 614], [420, 800]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const field = () => page.getByLabel("Escreva para a IA"), feed = () => page.getByRole("log", { name: "Falas da conversa" }), button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }), told = () => page.getByRole("article", { name: "Primorion" }).last();
const start = async (text: string, ai: string, projectId = "") => { await page.evaluate(() => { location.hash = "#/conversas"; }); await expect(page.locator(".inicio-day")).toBeVisible(); await page.getByLabel("Quem responde").selectOption(ai); await page.locator(".talk2-write select").first().selectOption(projectId); await field().fill(text); await page.keyboard.press("Enter"); };
const answered = (n: number) => expect(page.getByRole("button", { name: "Copiar esta resposta" })).toHaveCount(n, { timeout: 25_000 });
const calls = () => readFileSync(log, "utf8").trim().split("\n").length;

const NONE = `{ tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" }`;
const SAYS = `const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(log)}, "x\\n");
const none = ${NONE}, said = (/<(?:mensagem|aviso_do_primorion)>\\n([\\s\\S]*)\\n<\\/(?:mensagem|aviso_do_primorion)>\\s*$/.exec(prompt) || [])[1] || "";
let a = { texto: "Entendi: " + said, perguntas: [], projeto: "", proposta: none };
const project = { ...none, tipo: "projeto", nome: "Teste da conexão", descricao: "Projeto de teste para verificar a conexão do Primorion.", pasta: "teste-da-conexao" };
if (/pedido de ensaio/.test(said)) a = { texto: "Você tem **1 projeto**, a Loja da Ana.\\n\\nMontei o projeto novo. O pedido da página inicial vem logo depois.", perguntas: [], projeto: "", proposta: { ...project, objetivo: "Criar uma página inicial que mostra o nome do projeto.", pronto: ["A página abre no navegador", "O nome “Teste da conexão” aparece no alto"], primeiro: "Página inicial" } };
if (/três nomes/.test(said)) a = { texto: "Vamos criar primeiro.", perguntas: [], projeto: "", proposta: { ...project, nome: "Padaria", pasta: "padaria", depois: "sugerir nomes para a padaria" } };
if (/só o projeto/.test(said)) a = { texto: "Aqui está.", perguntas: [], projeto: "", proposta: { ...project, nome: "Vazio", pasta: "vazio" } };
if (/tecnologias/.test(said)) a = { texto: "O programa usa poucas partes.\\n\\n## Tecnologias\\n\\n- **React** para as telas.\\n- **Node.js** por dentro.\\n\\n## Minha recomendação\\n\\nManter o padrão atual.", perguntas: [], projeto: "", sugestoes: ["Montar um pedido para as receitas", "Ver o que dá para melhorar nas telas", "Abrir a tela de projetos"], proposta: none };
if (/qual projeto/.test(said)) a = { texto: "", perguntas: [{ pergunta: "Qual projeto você quer analisar?", opcoes: ["Receitas, o principal", "Loja da Ana"] }], projeto: "", proposta: none };
if (/Receitas, o principal/.test(said)) a = { texto: "Olhei as **receitas**.", perguntas: [], projeto: "", proposta: none };
if (/recibo/.test(said)) a = { texto: "Montei o pedido.", perguntas: [], projeto: "", proposta: { ...none, tipo: "pedido", nome: "Recibo", objetivo: "Criar um recibo para cada venda. ".repeat(24), pronto: ["O recibo abre", "Mostra o total"] } };
if (/passo seguinte/.test(said)) a = { texto: "Pão da Vila, Trigo Bom ou Massa Mãe.", perguntas: [], projeto: "", proposta: none };`;
const CLAUDE = `#!${process.execPath}
${SAYS}
if (/conta caiu/.test(said)) { console.log(JSON.stringify({ type: "result", subtype: "error", is_error: true, result: "Please sign in" })); process.exit(1); }
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 10000, output_tokens: 1238 }, modelUsage: {}, permission_denials: [], structured_output: a })), /devagar/.test(said) ? 30000 : 900);
`;
const CODEX = `#!${process.execPath}
${SAYS}
const event = e => console.log(JSON.stringify(e)), did = command => event({ type: "item.started", item: { type: "command_execution", command } }), end = () => { event({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify(a) } }); event({ type: "turn.completed", usage: { input_tokens: 7, output_tokens: 3 } }); };
event({ type: "thread.started" }); did("bash -lc 'ls'"); setTimeout(() => did("bash -lc 'cat loja/README.md'"), 2000); setTimeout(() => did("bash -lc 'rg -n \\"estoque\\" loja'"), 5000); setTimeout(end, /devagar/.test(said) ? 30000 : 8000);
`;

test.beforeAll(async ({ browser }) => {
  const claude = path.join(dir, "claude"), codex = path.join(dir, "codex"), evidencePath = path.join(dir, "prova.json"); mkdirSync(path.join(dir, "loja")); mkdirSync(projects); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja da Ana\n"); writeFileSync(log, "");
  for (const [file, text] of [[claude, CLAUDE], [codex, CODEX]] as const) { writeFileSync(file, text); chmodSync(file, 0o755); }
  const proof = (kind: "claude" | "codex", supervisor: string, program: string, claudeVersion: string) => JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor, claudeVersion, program: programIdentity(program), cases: PROOFS[kind].map(name => ({ name, passed: true, detail: "" })) });
  writeFileSync(evidencePath, proof("claude", supervisorDigest(), claude, "teste")); writeFileSync(path.join(dir, "verificacao-codex.json"), proof("codex", codexDigest(), codex, "codex-cli 0.172.0"));
  server = await startServer({ wholeState: true, port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }) });
  const { version, agents } = await send("state"); team = agents.map((a: any) => a.id); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "on", theme: "light", projectsRoot: projects });
  loja = (await send("projects", { name: "Loja da Ana", description: "Loja de roupas", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${server.url}/#/conversas`); await field().waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("quem conta os passos: cada um aparece na hora, os de antes ficam recolhidos, e a resposta os guarda", async () => {
  await start("tem estoque? veja nos arquivos", "codex", loja); const wait = page.locator(".talk2-wait"); await expect(wait).toContainText("Lendo README.md", { timeout: 15_000 }); await expect(wait).toContainText("Procurando “estoque” no projeto"); await expect(wait).not.toContainText("não conta os passos");
  await expect(wait.getByText("Lendo README.md")).toBeHidden(); await wait.getByText("Ver detalhes").click(); await expect(wait.getByText("Lendo README.md")).toBeVisible(); await expect(wait.getByText("Preparando uma cópia da pasta do projeto")).toBeVisible();
  await answered(1); await expect(feed()).not.toContainText("token"); await button("Ver detalhes").click(); await expect(page.locator(".talk2-more")).toContainText("Procurando “estoque” no projeto"); await expect(page.locator(".talk2-more")).toContainText("10 tokens"); await photos("detalhes");
  await start("responda devagar", "codex", loja); await expect(wait).toContainText("Procurando “estoque”", { timeout: 15_000 }); await expect(wait).toContainText("Da última vez, levou"); await wait.getByText("Ver detalhes").click(); await photos("passos"); await button("Parar").click(); await expect(feed()).toContainText("Você parou a resposta.");
});

test("o Claude Code agora também conta, e o tempo que costuma levar é dito", async () => {
  await start("oi", "claude-code"); await expect(page.locator(".talk2-wait")).toContainText("Claude Code está pensando na resposta"); await expect(page.locator(".talk2-wait")).not.toContainText("não conta os passos"); await answered(1);
  await start("de novo, devagar", "claude-code"); await expect(page.locator(".talk2-wait")).toContainText("Da última vez, levou poucos segundos."); await expect(page.locator(".talk2-wait")).toContainText(/[2-9] s/); await expect(page.locator(".talk2-steps")).toHaveCount(0); await photos("sem-passos"); await button("Parar").click(); await expect(feed()).toContainText("Você parou a resposta.");
});

test("projeto e pedido na mesma fala: um clique cria o projeto e o cartão do pedido já vem, sem gastar outra mensagem", async () => {
  await start("Liste os meus projetos. Depois crie um projeto chamado Teste da conexão, e nele um pedido de ensaio: página inicial com o nome do projeto.", "claude-code"); await answered(1); const before = calls(), card = page.getByRole("region", { name: /Projeto novo/ }); await expect(card).toContainText("Depois de criar, já mostro o pedido “Página inicial”"); await photos("projeto-com-pedido");
  await feed().evaluate(e => { e.scrollTop = 0; }); await card.getByRole("button", { name: "Criar projeto" }).click(); await expect(told()).toContainText("Projeto “Teste da conexão” criado"); await expect(told()).toBeFocused(); await expect(told().getByRole("heading").first()).toBeInViewport();
  const next = page.getByRole("region", { name: "Pedido: Página inicial" }); await expect(next).toContainText("as IAs escolhem a linguagem no plano"); await expect(next).toContainText("aparece no alto"); await expect(feed().locator(".primary")).toHaveCount(1); await expect(page.locator(".talk2-kept")).toHaveCount(1); await photos("projeto-criado"); await page.waitForTimeout(800); expect(calls()).toBe(before); expect((await send("state")).runs).toHaveLength(0);
  for (const [name, does] of [["Começar agora", /já começam/], ["Salvar sem começar", /Fica em Pedidos/], ["Mudar o pedido", /Edite o texto/]] as const) { await expect(next.getByRole("button", { name })).toHaveAccessibleDescription(does); await expect(next.getByText(does)).toBeVisible(); }
  await next.getByRole("button", { name: "Salvar sem começar" }).click(); await expect(told()).toContainText("Pedido R-001 criado"); await expect(told()).toContainText("Ele está guardado."); expect((await send("state")).runs).toHaveLength(1); await photos("pedido-salvo");
});

test("o que não cabe no cartão continua sozinho uma vez, à vista, e dá para parar", async () => {
  await start("crie a padaria e depois sugira três nomes", "claude-code"); await answered(1); await expect(page.getByRole("region", { name: /Projeto novo/ })).toContainText("a IA continua sozinha com o que você já pediu: “sugerir nomes para a padaria”"); const before = calls(); await button("Criar projeto").click();
  await expect(told()).toContainText("Agora continuo com o que você já tinha pedido"); await expect(button("Parar")).toBeVisible(); await answered(2); await expect(feed()).toContainText("Trigo Bom"); await page.waitForTimeout(1500); expect(calls()).toBe(before + 1); await photos("continuou");
});

test("sem passo seguinte: uma ação principal só, e a tela vai até ela", async () => {
  await start("quero só o projeto", "claude-code"); await answered(1); const before = calls(); await button("Criar projeto").click(); await expect(told()).toContainText("Projeto “Vazio” criado"); await expect(feed().locator(".primary")).toHaveCount(1); await expect(button("Montar o primeiro pedido")).toBeInViewport(); expect(calls()).toBe(before); await photos("projeto-sozinho");
});

test("conta fora: entra por um botão ou responde com outra IA, sem falar em terminal", async () => {
  await start("a conta caiu", "claude-code"); const box = feed().getByRole("alert"); await expect(box).toContainText("A sua conta do Claude Code não está conectada", { timeout: 15_000 }); await expect(box).not.toContainText("terminal"); await expect(box.getByRole("button", { name: "Responder com Codex" })).toBeVisible(); await photos("conta");
  let state = "running", at = 0; const asked: any[] = [];
  await page.route("**/api/diagnostics/install", async r => { asked.push(r.request().postDataJSON()); at = Date.now(); await r.fulfill({ json: {} }); });
  await page.route("**/api/state", async r => { const real = await r.fetch(), v = await real.json() as any; await r.fulfill({ response: real, json: at ? { ...v, installing: { tool: "claude", key: "claude", name: "Claude Code", kind: "login", state, step: 1, total: 1, restart: false, detail: "", at, queue: [], needs: null } } : v }); });
  await button("Entrar na conta").click(); await expect(box).toContainText("Entre na conta pelo navegador que abriu"); expect(asked).toEqual([{ tool: "claude", kind: "login", show: false }]); await photos("conta-entrando"); state = "done"; await expect(box).toContainText("Conta conectada.", { timeout: 15_000 }); await photos("conta-pronta");
  await page.unroute("**/api/diagnostics/install"); await page.unroute("**/api/state"); await button("Responder com Codex").click(); await answered(1);
});

test("outro projeto é só pedir: a conversa muda, já olhando, com desfazer; sem permissão, permite ali mesmo", async () => {
  mkdirSync(path.join(dir, "receitas")); writeFileSync(path.join(dir, "receitas", "README.md"), "# Receitas\n"); await send("projects", { name: "Receitas", description: "", rootPath: path.join(dir, "receitas"), workflowId: "implementacao", team, allowAgents: false, checks: [], mainKind: "completo", parts: [] });
  await start("me diga qual projeto", "claude-code", loja); await button("Receitas, o principal").click(); const box = page.locator(".talk2-problem"); await expect(box).toContainText("ainda não têm a sua permissão para abrir “Receitas”"); await expect(feed()).toContainText("Agora a conversa é sobre Receitas."); await photos("sem-permissao");
  await button("Permitir e responder").click(); await expect(feed()).toContainText("Olhei as receitas."); await expect(page.locator(".talk2-write select").first()).toHaveValue(/p-/); await expect(field()).toHaveAttribute("placeholder", "Continue a conversa sobre Receitas"); await photos("mudou-de-projeto"); await button("Desfazer").click(); await expect(feed()).toContainText("Desfeito: a conversa voltou para Loja da Ana."); await expect(page.locator(".talk2-write select").first()).toHaveValue(loja);
});

test("a resposta termina com próximos passos de clicar, só na última", async () => {
  await start("quais tecnologias?", "claude-code", loja); await answered(1); const next = page.getByRole("group", { name: "Continuar a conversa" }); await expect(next.getByRole("button")).toHaveCount(3); await photos("sugestoes"); const before = calls(); await next.getByRole("button", { name: "Abrir a tela de projetos" }).click(); await expect(page).toHaveURL(/#\/projetos$/); expect(calls(), "abrir uma tela não gasta mensagem").toBe(before); await page.goBack(); await next.getByRole("button", { name: "Montar um pedido para as receitas" }).click(); await answered(2); await expect(feed()).toContainText("Entendi: Montar um pedido para as receitas"); await expect(next).toHaveCount(1); await expect(next.getByRole("button", { name: "Montar um pedido para Loja da Ana" }).or(next.getByRole("button").first()).first()).toBeVisible(); await expect(next).not.toContainText("Ver o que dá para melhorar nas telas");
});

test("a caixa de escrever fica inteira à vista, e só as falas rolam", async () => {
  // The notice of the corner is measured in canto.spec.ts.
  for (const [w, h] of [[1366, 768], [1093, 614], [1093, 735], [420, 800]] as const) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
    const m = await page.evaluate(() => { const main = document.querySelector("main")!, box = document.querySelector(".talk2-write")!.getBoundingClientRect(); return { rolls: main.scrollHeight - main.clientHeight, left: innerHeight - box.bottom, feed: document.querySelector(".talk2-feed")!.clientHeight }; });
    expect(m.rolls, `${w}x${h}`).toBeLessThan(2); expect(m.left).toBeGreaterThanOrEqual(0); expect(m.feed).toBeGreaterThan(100);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
});

test("o cartão diz como vai testar antes do clique, só pergunta com dúvida real, e o texto longo fica em 4 linhas", async () => {
  const make = async (name: string, files: Record<string, string>) => { mkdirSync(path.join(dir, name)); for (const [f, body] of Object.entries(files)) writeFileSync(path.join(dir, name, f), body); return (await send("projects", { name, description: "", rootPath: path.join(dir, name), workflowId: "implementacao", team, allowAgents: true, checks: [], mainKind: "completo", parts: [] })).id as string; }, js = JSON.stringify({ scripts: { testar: "node t.js" } });
  const one = await make("Caixa", { "package.json": js, "package-lock.json": "{}" }), two = await make("Balcao", { "package.json": js, "Cargo.toml": "" }), card = page.getByRole("region", { name: "Pedido: Recibo" });
  await start("quero um recibo", "claude-code", one); await expect(card).toContainText("Como vou testar: JavaScript, com npm ci e npm run testar"); await expect(card.getByRole("listitem")).toHaveCount(2); await expect(card.getByRole("button", { name: "Ver tudo" })).toBeVisible(); await photos("como-testar"); const small = (await card.locator(".talk2-clamp").boundingBox())!.height; await card.getByRole("button", { name: "Ver tudo" }).click(); expect((await card.locator(".talk2-short p").boundingBox())!.height).toBeGreaterThan(small); await card.getByRole("button", { name: "Ver menos" }).click();
  await card.getByRole("button", { name: "Mudar", exact: true }).click(); await card.getByLabel("Linguagem").selectOption("Go"); await expect(card).toContainText("Go, com go vet"); await card.getByRole("button", { name: "Mudar", exact: true }).click(); await card.getByLabel("Linguagem").selectOption("JavaScript"); await card.getByRole("button", { name: "Começar agora" }).click(); await expect(told()).toContainText("criado"); expect((await send("state")).runs[0].title).toBe("Recibo"); expect((await send("state")).projects.find((p: any) => p.id === one).checks).toEqual(["npm ci", "npm run testar"]);
  await start("quero um recibo aqui", "claude-code", two); await expect(card).toContainText("Com qual devo testar?"); await expect(card.getByRole("button", { name: "Começar agora" })).toBeDisabled(); await photos("duvida-testar"); await card.getByRole("button", { name: "JavaScript e Rust" }).click(); await expect(card).toContainText("cargo test"); await card.getByRole("button", { name: "Salvar sem começar" }).click(); await expect(told()).toContainText("Ele está guardado.");
});

test("nada passa da borda, de 420 a 1100 px, com passos, cartões e detalhes abertos", async () => {
  const all = (await send("chats")).chats as { id: string; title: string }[];
  for (const c of all) { await page.evaluate(id => { location.hash = `#/conversas/${id}`; }, c.id); await expect(page.locator(".talk2-top h2")).toHaveText(c.title); await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>(".talk2 details").forEach(d => { d.open = true; }));
    if (await page.locator(".talk2").getByRole("button", { name: "Ver detalhes" }).count()) await page.locator(".talk2").getByRole("button", { name: "Ver detalhes" }).first().click();
    for (const width of [420, 620, 900, 1100]) { await page.evaluate(w => { document.querySelector<HTMLElement>(".talk2")!.style.width = `${w}px`; }, width); await page.waitForTimeout(80); const over = await page.locator(".talk2").evaluate(root => [...root.querySelectorAll<HTMLElement>("*")].filter(e => e.checkVisibility() && !e.matches("h2, .talk2-list *, select, textarea") && e.scrollWidth > e.clientWidth + 1 && !(e.clientWidth > 120 && getComputedStyle(e).textOverflow === "ellipsis" && !!(e.closest("[title]") ?? e.querySelector("[title]"))) && getComputedStyle(e).display !== "inline").map(e => `${e.className || e.tagName} ${e.scrollWidth}>${e.clientWidth}`)); expect(over, `${c.title} em ${width}`).toEqual([]); } }
});
