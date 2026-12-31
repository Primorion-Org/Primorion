/** Asking for a function, as a person does it: finding the place, writing once, never losing what was written, and no folder that nobody asked for. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.describe.configure({ mode: "serial" }); test.use({ actionTimeout: 10_000 });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-uso-")), repos = path.join(dir, "Repos"), errors: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, page: Page, main = "";
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/uso-${name}.png` }); } };
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").first().waitFor(); };
const box = () => page.getByRole("dialog"), wish = () => page.getByLabel("Escreva para a IA"), talk = () => page.getByLabel("Escreva para a IA"), folderOf = (name: string) => { const at = path.join(repos, name); mkdirSync(at, { recursive: true }); return at; };
const project = async (name: string, more: object = {}) => { const s = await send("state"); return send("projects", { name, description: "", rootPath: folderOf(name.toLowerCase()), workflowId: "implementacao", team: s.agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [], ...more }); };
/** The answer of the program, changed only in what this test is about. */
const answers = async (route: RegExp, answer: (body: any) => { status?: number; json: unknown; wait?: number }) => page.route(route, async r => { const a = answer(r.request().postDataJSON()); if (a.wait) await new Promise(done => setTimeout(done, a.wait)); await r.fulfill({ status: a.status ?? 200, json: a.json }).catch(() => {}); });

test.beforeAll(async ({ browser }) => {
  mkdirSync(repos); const claude = path.join(dir, "claude"), evidencePath = path.join(dir, "prova.json");
  writeFileSync(claude, `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), s = JSON.parse(args[args.indexOf("--json-schema") + 1]).properties;
const body = s.opcao ? { opcao: "misto", motivo: "O servidor pode ficar à parte.", riscos: [] } : s.passos ? { resumo: "plano pronto", passos: ["Escrever"], riscos: [], pendencias: [], perguntas: prompt.includes("PERGUNTE") ? [{ pergunta: "Quem abre?", motivo: "", opcoes: ["Equipe", "Todos"] }] : [] } : s.decisao ? { decisao: "aprovado", resumo: "ok", achados: [] } : { resumo: "feito", pendencias: [] };
if (s.pendencias && !s.passos) fs.writeFileSync("GUIA.md", "# Guia\\n");
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {}, permission_denials: [], structured_output: body })), prompt.includes("DEVAGAR") ? 25000 : 200);
`); chmodSync(claude, 0o755);
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  server = await startServer({ wholeState: true, port: 0, databasePath: path.join(dir, "u.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => null }) });
  const { version } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "on", motion: "off" });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.on("pageerror", e => errors.push(e.message)); 
  // It enters as the person does: with an address that opens once, and from then on with the key kept in the browser.
  await page.goto(server.door()); await page.locator("aside").waitFor(); await page.evaluate(() => { localStorage.setItem("harness-epoca", "x"); });
  main = (await project("Primorion")).id;
});
test.afterEach(async () => { expect(errors.splice(0)).toEqual([]); await page.unrouteAll({ behavior: "ignoreErrors" }); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("achar em segundos: no alto do projeto, no Início, na busca e na Ajuda, com as palavras de quem usa", async () => {
  await open(`projetos/${main}`);
  for (const tab of ["Resumo", "Pedidos", "Documentos", "Configurar"]) { await page.getByRole("tab", { name: tab }).click(); await expect(page.locator(".page-head").getByRole("button", { name: "Novo pedido" })).toBeInViewport(); expect(await page.locator("main").innerText()).not.toMatch(/módulo/i); }
  await open(""); await page.getByRole("button", { name: "Uma ideia nova" }).click(); await expect(talk()).toBeFocused(); await expect(talk()).toHaveValue(/ideia nova/); await talk().fill("");
  for (const word of ["feature", "funcionalidade", "módulo", "nova execução"]) { await page.keyboard.press("Control+k"); await page.getByLabel("Buscar no Primorion").fill(word); await expect(page.locator(".busca-list").getByRole("option").first(), word).toContainText("Novo pedido"); await page.keyboard.press("Escape"); }
  await page.keyboard.press("Control+k"); await page.getByLabel("Buscar no Primorion").fill("feature"); await page.locator(".busca-list").getByRole("option").first().click(); await expect(box().getByRole("heading", { name: "Novo pedido" })).toBeVisible(); await page.keyboard.press("Escape"); await expect(page).toHaveURL(/#\/execucoes$/);
  await open("ajuda"); for (const word of ["feature", "funcionalidade", "módulo", "criar tema"]) { await page.getByLabel("Buscar na Ajuda").fill(word); await expect(page.getByText("Nada encontrado"), word).toHaveCount(0); }
});

test("escrever uma vez: os critérios saem do pedido, nada se perde ao fechar, e o de outro pedido não entra", async () => {
  await open(""); await talk().fill("Sistema de tickets dentro do programa.\n\nCritérios de aceite:\n- Dá para abrir um ticket\n- O ticket aparece na lista"); await page.getByRole("button", { name: "Novo pedido", exact: true }).click();
  await expect(box().getByLabel("O que você quer")).toHaveValue("Sistema de tickets dentro do programa."); await expect(box().getByLabel("Pronto quando")).toHaveValue("Dá para abrir um ticket\nO ticket aparece na lista"); await expect(box().getByLabel("Nome curto")).toHaveValue("Sistema de tickets dentro do programa"); await photo("caixa");
  await box().getByLabel("Pronto quando").fill("Só o que eu quis"); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0);
  await page.getByRole("link", { name: "Painel", exact: true }).click(); await page.getByRole("link", { name: "Início", exact: true }).click(); await expect(talk()).toHaveValue(/Sistema de tickets/);
  await page.getByRole("button", { name: "Novo pedido", exact: true }).click(); await expect(box().getByLabel("Pronto quando")).toHaveValue("Só o que eu quis"); await box().getByRole("button", { name: "Começar de novo" }).click(); await expect(box().getByLabel("Pronto quando")).toHaveValue(/Dá para abrir/);
  await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(page.getByRole("heading", { name: "Sistema de tickets dentro do programa" })).toBeVisible();
  const [run] = (await send("state")).runs; expect([run.objective, run.criteria, run.deliver]).toEqual(["Sistema de tickets dentro do programa.", "Dá para abrir um ticket\nO ticket aparece na lista", "completo"]); expect(readdirSync(repos)).toEqual(["primorion"]);
  await open(""); await expect(talk()).toHaveValue("");
  await open(`projetos/${main}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); for (const field of ["O que você quer", "Pronto quando", "Nome curto"]) await expect(box().getByLabel(field)).toHaveValue(""); await expect(box().getByText("Falta: dizer o que você quer.")).toBeVisible(); await page.keyboard.press("Escape");
});

test("pedido parecido: mostra o que já existe antes de gastar duas vezes, e a pessoa decide", async () => {
  const ask = async () => { await open(`projetos/${main}`); await wish().fill("Sistema de tickets dentro do programa"); await page.getByRole("button", { name: "Fazer um pedido", exact: true }).click(); await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(box().getByRole("alert")).toContainText("Já existe um pedido parecido"); };
  const count = async () => (await send("state")).runs.length, before = await count();
  await ask(); await photo("parecido"); await box().getByRole("button", { name: /^Abrir R-/ }).click(); await expect(page).toHaveURL(/execucoes\/R-001$/); expect(await count()).toBe(before);
  await ask(); await box().getByRole("button", { name: "Criar mesmo assim" }).click(); await expect(page).toHaveURL(/execucoes\/R-002$/); expect(await count()).toBe(before + 1);
  await open(`projetos/${main}`); await page.getByRole("tab", { name: /^Pedidos\s*1$/ }).click(); await expect(page.locator(".ped-feature")).toHaveCount(1); await page.getByRole("button", { name: /^Tentativas de/ }).click(); await expect(page.locator(".ped-tries li")).toHaveCount(2); await photo("funcionalidades");
});

test("a recomendação da IA nunca muda a escolha, e pasta nova só existe para quem pediu", async () => {
  await open(`projetos/${main}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); await box().getByLabel("O que você quer").fill("Relatório de vendas por mês"); await expect(box().locator(".feature-where")).toContainText("Dentro de Primorion");
  await box().getByRole("button", { name: "Mudar" }).click(); await box().getByRole("button", { name: "Perguntar à IA onde fica melhor" }).click(); await expect(box().getByText("A IA sugere uma pasta separada.")).toBeVisible({ timeout: 30_000 });
  await expect(box().getByLabel(/Dentro do projeto/)).toBeChecked(); await expect(box().locator(".feature-where")).toContainText("Dentro de Primorion"); expect(readdirSync(repos)).toEqual(["primorion"]); await photo("onde-fica");
  await box().getByRole("button", { name: "Usar esta sugestão" }).click(); await expect(box().getByLabel("Caminho da pasta separada")).toHaveValue(path.join(repos, "primorion-relatorio-de-vendas-por-mes"));
  // Going back to inside the project makes nothing, and leaves nothing behind.
  await box().getByLabel(/Dentro do projeto/).check(); await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(page.getByRole("heading", { name: "Relatório de vendas por mês" })).toBeVisible(); expect(readdirSync(repos)).toEqual(["primorion"]);
});

test("ajuda da IA: pergunta, sugere já marcado, a pessoa desmarca e acrescenta; cancelar para, e nada começa sozinho", async () => {
  const asked: any[] = [], before = (await send("state")).runs.length; let wait = 0;
  await answers(/request-advice$/, body => { asked.push(body); return { wait, json: { questions: body.answers ? [] : [{ question: "Quem pode exportar?", reason: "O pedido não diz.", options: ["Só o dono", "Todos"] }], criteria: body.answers ? ["Só o dono exporta", "O arquivo abre no Excel"] : ["O arquivo abre no Excel", "Exporta em 5 segundos"], tokens: 1200, costUsd: null } }; });
  await open(`projetos/${main}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); const help = box().getByRole("button", { name: "Sugerir com a IA" }); await expect(help).toBeDisabled();
  await box().getByLabel("O que você quer").fill("Exportar a agenda"); await box().getByLabel("Pronto quando").fill("Tem um botão na agenda"); expect(asked).toHaveLength(0);
  wait = 5000; await help.click(); await expect(box().getByText("A IA está lendo o projeto e o seu pedido")).toBeVisible(); await box().getByRole("button", { name: "Parar" }).click(); await expect(help).toBeEnabled(); await expect(box().getByRole("checkbox")).toHaveCount(0); wait = 0;
  await help.click(); await expect(box().getByLabel("Exporta em 5 segundos")).toBeChecked(); await photo("sugestao"); await box().getByLabel("Exporta em 5 segundos").uncheck(); await box().getByRole("button", { name: "Só o dono", exact: true }).click();
  await expect(box().getByLabel("Só o dono exporta")).toBeChecked(); await expect(box().getByLabel("O que você quer")).toHaveValue("Exportar a agenda\n\nDecidido:\n- Quem pode exportar? Só o dono"); expect(asked.at(-1).answers).toEqual([{ question: "Quem pode exportar?", answer: "Só o dono" }]);
  await box().getByLabel("O arquivo abre no Excel").uncheck(); expect((await send("state")).runs).toHaveLength(before);
  await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(page.getByRole("heading", { name: "Exportar a agenda" })).toBeVisible(); expect((await send("state")).runs[0].criteria).toBe("Só o dono exporta\nTem um botão na agenda");
});

test("projeto que volta: a pasta de um projeto removido oferece o histórico, e nome igual é avisado", async () => {
  await answers(/\/api\/projects$/, body => body.fresh ? { json: { id: main } } : { status: 409, json: { error: "x", removed: { id: "p-1", name: "Padaria", runs: 3 } } }); await answers(/projects\/p-1\/restore$/, () => ({ json: { id: main } }));
  mkdirSync(path.join(repos, "primorion", "src"), { recursive: true }); await open("projetos/pasta"); await box().getByRole("button", { name: "Colar um caminho" }).click(); await box().getByLabel("Caminho da pasta").fill(path.join(repos, "primorion", "src")); await box().getByRole("button", { name: "Ir", exact: true }).click(); await box().getByRole("button", { name: "Usar esta pasta" }).click(); await box().getByLabel("Nome", { exact: true }).fill("primorion"); await expect(box().getByText("Já existe um projeto chamado")).toBeVisible(); await expect(box().getByText("fica dentro do projeto “Primorion”")).toBeVisible();
  await box().getByRole("button", { name: "Adicionar projeto" }).click(); await expect(box().getByRole("alert")).toContainText("3 pedidos"); await photo("volta"); await box().getByRole("button", { name: "Trazer de volta" }).click(); await expect(page).toHaveURL(new RegExp(`projetos/${main}$`));
});

const make = (title: string, objective: string, more: object = {}) => send("runs", { projectId: main, title, objective, criteria: "Explica", scenario: "success", requireApproval: true, mode: "real", deliver: "documentos", budgetUsd: 0, again: true, ...more });
test("do pedido ao projeto: editar antes de começar, responder, aprovar e trazer em um botão", async () => {
  const { id } = await make("Guia", "x"); await open(`execucoes/${id}`); await page.getByRole("button", { name: "Editar o pedido" }).click(); await box().getByLabel("O que você quer").fill("PERGUNTE antes de escrever o guia"); await box().getByRole("button", { name: "Salvar pedido" }).click();
  await page.getByRole("button", { name: "Iniciar pedido" }).click(); await expect(page.getByRole("heading", { name: "A IA precisa de uma resposta para continuar" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "O que falta de você" })).toContainText("A IA fez uma pergunta"); await expect(page.locator("main")).not.toContainText("Bloqueado");
  await page.getByRole("button", { name: "Todos", exact: true }).click(); await page.getByRole("button", { name: "Responder e continuar" }).click(); await expect(page.getByRole("heading", { name: "Aprovar o resultado?" })).toBeVisible({ timeout: 30_000 });
  // Nothing of a program was tested, and it does not say so.
  await expect(page.getByRole("region", { name: /^Etapa/ })).toContainText("nenhum teste de programa rodou"); await expect(page.locator("main")).not.toContainText("Os testes passaram"); await photo("aprovar");
  await page.getByRole("button", { name: "Só aprovar" }).click(); await expect(box().getByRole("button", { name: "Aprovar", exact: true })).toBeEnabled(); await box().getByRole("button", { name: "Aprovar", exact: true }).click(); await expect(page.getByText("Falta trazer o resultado para o projeto")).toBeVisible();
  expect(readdirSync(path.join(repos, "primorion"))).not.toContain("GUIA.md");
  // Approved and not brought: every place says it.
  await open(""); await expect(page.getByRole("region", { name: "Precisa de você" }).getByRole("listitem").filter({ hasText: "Guia" })).toContainText("Falta trazer para a pasta do projeto."); await open(`execucoes/${id}`); await page.getByRole("button", { name: "Trazer para o projeto" }).click(); await box().getByRole("button", { name: "Trazer", exact: true }).click(); await expect.poll(() => readdirSync(path.join(repos, "primorion"))).toContain("GUIA.md");
  await expect(page.getByRole("button", { name: "Trazer para o projeto" })).toHaveCount(0); await open("painel"); await expect(page.locator(".painel-projects > li").first()).toContainText("Sem testes");
});
test("aprovar e trazer de uma vez, e um arquivo mudado no projeto nunca é apagado", async () => {
  const other = await project("Manual"), start = async (title: string) => { const { id } = await make(title, "x", { projectId: other.id }); await send(`runs/${id}/advance`, {}); await open(`execucoes/${id}`); await expect(page.getByRole("heading", { name: "Aprovar o resultado?" })).toBeVisible({ timeout: 30_000 }); return id; };
  await start("Primeiro"); await page.getByRole("button", { name: "Aprovar e trazer para o projeto" }).click(); await box().getByRole("button", { name: "Aprovar e trazer" }).click(); await expect(page.locator(".page-head")).toContainText("Concluído"); expect(readdirSync(path.join(repos, "manual"))).toContain("GUIA.md");
  const mine = path.join(folderOf("conflito"), "GUIA.md"), third = await project("Conflito"); const { id } = await make("Outro", "x", { projectId: third.id }); await send(`runs/${id}/advance`, {}); await open(`execucoes/${id}`); await expect(page.getByRole("heading", { name: "Aprovar o resultado?" })).toBeVisible({ timeout: 30_000 }); writeFileSync(mine, "o meu"); await page.reload();
  await expect(page.getByText("Um arquivo mudou no projeto depois que este pedido começou.")).toBeVisible(); await expect(page.getByRole("button", { name: "Aprovar e trazer para o projeto" })).toHaveCount(0); await expect(page.getByRole("button", { name: "Pedir para a IA juntar os dois" })).toBeVisible(); await photo("conflito");
});
test("interromper responde na hora, não chama de falha, e dá para fazer de novo com ajustes", async () => {
  const { id } = await make("Lento", "DEVAGAR"); await open(`execucoes/${id}`); await page.getByRole("button", { name: "Iniciar pedido" }).click(); await expect(page.getByRole("region", { name: "O que falta de você" })).toContainText("Claude Code está em"); await expect(page.locator(".going-now")).toContainText(/nesta etapa · (a IA só informa o gasto no fim|\d+ tokens)/); await expect(page.getByText("A IA está trabalhando. A resposta aparece aqui")).toBeVisible(); await photo("andando");
  await page.getByRole("button", { name: "Interromper agora" }).click(); await expect(page.locator(".page-head")).toContainText("Você interrompeu", { timeout: 20_000 }); await expect(page.locator("main")).not.toContainText(/Falhou|Bloqueado|Não dá para seguir/); await photo("interrompida");
  await page.getByRole("button", { name: "Fazer de novo, com ajustes" }).click(); await expect(box().getByLabel("O que você quer")).toHaveValue("DEVAGAR"); await box().getByLabel("O que você quer").fill("Mais rápido"); await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(page).not.toHaveURL(new RegExp(`${id}$`));
  await open(`projetos/${main}`); await page.getByRole("tab", { name: /^Pedidos/ }).click(); await expect(page.getByRole("button", { name: "Tentativas de Lento" })).toBeVisible();
});
test("a pasta de uma funcionalidade que sumiu sai do projeto com um clique, e não trava os outros pedidos", async () => {
  const { rmdirSync } = await import("node:fs"), p = await project("Loja"); await send(`projects/${p.id}/modules`, { name: "Entregas", description: "x", targets: [{ kind: "back", path: path.join(repos, "loja-entregas"), checks: [] }] }); rmdirSync(path.join(repos, "loja-entregas"));
  await make("Vitrine", "x", { projectId: p.id }); await open(`projetos/${p.id}`); await expect(page.getByText("esta pasta não foi encontrada")).toBeVisible(); await page.getByRole("button", { name: "Tirar do projeto" }).click(); await expect(page.getByText("esta pasta não foi encontrada")).toHaveCount(0); expect((await send("state")).projects.find((x: any) => x.id === p.id).parts).toEqual([]);
});
test("criar tema: à vista na Loja, em Aparência e na busca", async () => {
  await open("loja/temas"); await expect(page.locator(".toolbar").getByRole("button", { name: "Criar tema" })).toBeInViewport(); await open("loja/agentes"); await expect(page.locator(".toolbar").getByRole("button", { name: "Criar tema" })).toHaveCount(0);
  await open("configuracoes/aparencia"); await expect(page.getByRole("button", { name: "Criar tema" })).toBeInViewport(); await page.keyboard.press("Control+k"); await page.getByLabel("Buscar no Primorion").fill("criar tema"); await page.locator(".busca-list").getByRole("option").first().click(); await expect(page.getByRole("heading", { name: "Criar tema" })).toBeVisible();
});
test("menu: a versão aparece inteira no pé, também a de teste", async () => {
  await page.setViewportSize({ width: 1366, height: 768 }); await open("projetos"); await page.locator(".mold-foot > button").click(); const label = page.locator(".mold-foot small"); await expect(label).toHaveText(/^Versão /);
  expect(await label.evaluate(e => { e.textContent = "Versão 0.34.0, teste 12"; const b = e.getBoundingClientRect(), foot = e.closest(".mold-foot")!.getBoundingClientRect(); return e.scrollWidth <= e.clientWidth && b.right <= foot.right && b.bottom <= foot.bottom; })).toBe(true); await photo("versao");
});
test("regras: escrever e usar em um passo, desligar, mudar onde vale, e saber quando o erro voltou", async () => {
  const { id } = await send("incidents", { title: "Botão sem ação", detail: "O botão novo não fazia nada.", projectId: main, severity: "medium" }); await open(`erros/${id}`); await expect(page.getByText("Falta: dizer o que fazer diferente.")).toBeVisible();
  await page.getByLabel("O que as IAs devem fazer diferente").fill("Todo botão novo precisa de um teste que clica nele."); await page.getByRole("button", { name: "Usar esta regra" }).click(); const rule = page.locator(".rule"); await expect(rule).toContainText("Ligada"); await photo("regra");
  await page.getByRole("button", { name: /^Regras/ }).click(); await rule.getByRole("combobox").selectOption("todos"); await expect(page.getByText("A regra vale para todos os projetos.")).toBeVisible(); await rule.getByRole("button", { name: /^Desligar/ }).click(); await expect(rule).toContainText("Desligada");
  expect((await send("state")).rules.map((r: any) => [r.on, r.scope])).toEqual([[false, "todos"]]); await rule.getByRole("button", { name: /^Ligar/ }).click(); await expect(rule).toContainText("Ligada"); expect((await send("runs", { projectId: main, title: "Leva a regra", objective: "x", criteria: "x", scenario: "success", requireApproval: true, mode: "simulation", again: true })).snapshot.rules).toHaveLength(1);
  await page.route("**/api/state", async r => { const got = await r.fetch(), v = await got.json(); await r.fulfill({ response: got, json: { ...v, rules: v.rules.map((x: any) => ({ ...x, returned: 2, lastReturnAt: Date.now() })) } }); }); await open("erros"); await expect(page.getByText("Um erro voltou mesmo com a regra.")).toBeVisible(); await page.getByRole("button", { name: "Ver as regras" }).click(); await expect(rule).toContainText("O erro voltou 2 vezes"); await photo("regras");
});
test("projetos: diz como cada projeto se saiu, só com o que aconteceu", async () => {
  await open("projetos"); const cards = page.locator(".projetos-card"), state = await send("state"); expect(await cards.count()).toBeGreaterThan(0);
  for (const card of await cards.all()) { const name = await card.locator(".projetos-name").innerText(), p = state.projects.find((x: any) => x.name === name), done = state.runs.filter((r: any) => r.projectId === p.id && r.state === "COMPLETED").length; if (done) await expect(card).toContainText(new RegExp(`${done} (pronto|prontos)`)); else await expect(card).not.toContainText(/\d pronto/); }
  await photo("inicio");
});
test("a caixa usa a largura da tela: sem rolagem em 1366, os botões em uma linha só, e o teste que o projeto tem já vem escolhido", async () => {
  const at = folderOf("bagunça"); writeFileSync(path.join(at, "package.json"), '{"scripts":{"start":"x","testar":"node t.mjs"}}'); mkdirSync(path.join(at, "programa")); writeFileSync(path.join(at, "programa", "Cargo.toml"), ""); const p = await project("Bagunça", { rootPath: at, checks: [] });
  for (const [width, height] of [[1366, 768], [1682, 993], [1920, 1080]] as const) for (const theme of ["light", "dark"]) {
    await send("settings", { theme }); await page.setViewportSize({ width, height }); await open(`projetos/${p.id}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); await box().getByLabel("O que você quer").fill("Painel de vendas");
    await expect(box().getByLabel("Linguagem do projeto")).toHaveValue("JavaScript"); await expect(box().locator(".feature-test")).toContainText("Encontrei na pasta. Vai rodar: npm install e npm run testar"); await expect(box().getByRole("button", { name: "Criar e começar" })).toBeEnabled(); if (theme === "light" || width === 1682) await photo(`larga-${width}-${theme}`);
    const seen = () => box().evaluate(d => { const tops = [...d.querySelectorAll("footer > button")].map(b => Math.round(b.getBoundingClientRect().bottom)), foot = d.querySelector("footer")!.getBoundingClientRect(); return { rolls: d.scrollHeight - d.clientHeight, rows: Math.max(...tops) - Math.min(...tops) < 6 ? 1 : 2, foot: foot.bottom <= innerHeight, wide: d.scrollWidth <= d.clientWidth }; });
    expect(await seen(), `${width}`).toEqual({ rolls: 0, rows: 1, foot: true, wide: true }); await box().getByText("Quem trabalha, limites e modo", { exact: true }).click(); await expect(box().getByLabel("Como fazer")).toBeVisible(); expect(await seen()).toMatchObject({ rows: 1, foot: true, wide: true }); if (theme === "light") await photo(`larga-aberta-${width}`); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0);
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await send("settings", { theme: "light" }); await open(`projetos/${p.id}`); await page.locator(".page-head").getByRole("button", { name: "Novo pedido" }).click(); await box().getByRole("button", { name: "Guardar para depois" }).click(); await expect(box()).toHaveCount(0);
  expect((await send("state")).projects.find((x: any) => x.id === p.id).checks).toEqual(["npm install", "npm run testar"]); await open(`projetos/${p.id}`); await page.getByRole("tab", { name: "Configurar" }).click(); await expect(page.getByLabel("Comandos")).toHaveValue("npm install\nnpm run testar"); await photo("larga-projeto");
});
test("parada no meio do caminho: nenhuma tela diz que está rodando, e Continuar continua", async () => {
  const p = await project("Meio"), { id } = await send("runs", { projectId: p.id, title: "Pela metade", objective: "x", criteria: "x", scenario: "success", requireApproval: true, mode: "simulation", pace: "etapa" }); await send(`runs/${id}/advance`, { untilDecision: false });
  const run = (await send("state")).runs.find((r: any) => r.id === id); expect([run.working, run.waits]).toEqual([false, "resume"]);
  for (const route of ["", `projetos/${p.id}`, "painel", `execucoes/${id}`]) { await open(route); await expect(page.locator("main"), route).not.toContainText("Agora rodando"); if (route !== "painel") await expect(page.locator("main"), route).toContainText(/Parado, esperando você|Terminou uma etapa/); }
  await photo("parada"); await open("execucoes"); await page.getByRole("button", { name: "Continuar: Pela metade" }).click(); await expect.poll(async () => (await send("state")).runs.find((r: any) => r.id === id).step[0]).toBeGreaterThan(run.step[0]);
});
