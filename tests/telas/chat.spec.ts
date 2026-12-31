/** The conversation with the AI, with the hand and with the keyboard: it answers here, it proposes, and only a click makes something. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-chat-")), errors: string[] = [], projects = path.join(dir, "projetos"), log = path.join(dir, "chamadas.jsonl");
let server: Awaited<ReturnType<typeof startServer>>, page: Page, loja = "", evidencePath = "";
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const go = async (route: string) => { await page.evaluate(r => { location.hash = `#/${r}`; }, route); await page.locator("main h1").first().waitFor(); };
const photo = async (name: string) => { if (process.env.HARNESS_FOTOS) { await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}.png` }); } };
/** As the owner sees it: two sizes of window, light and dark. */
const photos = async (name: string) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [w, h] of [[1366, 768], [1920, 1080]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await photo(`${name}-${w}-${theme === "light" ? "claro" : "escuro"}`); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const hit = async (target: Locator) => {
  await target.scrollIntoViewIfNeeded(); await expect(target).toBeEnabled(); let at = [0, 0];
  await expect.poll(async () => { const b = (await target.boundingBox())!; at = [b.x + b.width / 2, b.y + b.height / 2]; return target.evaluate((e, [x, y]) => e.contains(document.elementFromPoint(x!, y!)), at); }, { message: "nada por cima" }).toBe(true); await page.mouse.click(at[0]!, at[1]!);
};
const field = () => page.getByLabel("Escreva para a IA"), feed = () => page.getByRole("log", { name: "Falas da conversa" }), button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const say = async (text: string) => { await field().fill(text); await page.keyboard.press("Enter"); };
const answered = (n: number) => expect(page.getByRole("button", { name: "Copiar esta resposta" })).toHaveCount(n, { timeout: 25_000 });

const AI = `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), s = JSON.parse(args[args.indexOf("--json-schema") + 1]).properties;
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ prompt, files: fs.readdirSync(".") }) + "\\n");
const none = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" };
const said = (/<mensagem>\\n([\\s\\S]*)\\n<\\/mensagem>\\s*$/.exec(prompt) || [])[1] || "", id = (/id (p-[0-9a-f]+) \\| Loja da Ana/.exec(prompt) || [])[1] || "";
let a = { texto: "Entendi: " + said, perguntas: [], projeto: "", proposta: none };
if (/mercadinho/.test(said)) a = { texto: "Boa ideia. Um sistema de mercadinho costuma ter **estoque**, **vendas** e **fechamento do caixa**.\\n\\nAntes de montar o projeto, duas coisas:", perguntas: [{ pergunta: "Quem vai usar no dia a dia?", opcoes: ["Só eu", "Eu e o caixa", "Várias pessoas"] }, { pergunta: "Onde ele vai rodar?", opcoes: ["Só neste computador", "Na internet"] }], projeto: "", proposta: none };
if (/no dia a dia/.test(said)) a = { texto: "Certo. Montei o projeto com o que você contou. Confira e, se estiver bom, crie.", perguntas: [], projeto: "", proposta: { ...none, tipo: "projeto", nome: "Mercadinho Bom Preço", descricao: "Sistema para um mercadinho, usado pelo dono e pelo caixa neste computador.\\n\\nControla o estoque, registra as vendas e fecha o caixa no fim do dia.", pasta: "mercadinho-bom-preco" } };
if (/exportar/i.test(said)) a = { texto: "Isso é na **Loja da Ana**. Hoje ela já lista os pedidos, então falta só o botão e o arquivo:\\n\\n1. Um botão em cima da lista.\\n2. Um arquivo que abre no Excel.", perguntas: [], projeto: id, proposta: { ...none, tipo: "pedido", projeto: id, nome: "Exportar os pedidos", objetivo: "Na tela de pedidos, colocar um botão “Exportar” que salva a lista que está na tela em um arquivo que abre no Excel, com número, cliente, data e valor.", pronto: ["O botão aparece em cima da lista de pedidos", "O arquivo abre no Excel com uma linha por pedido", "Com um filtro ligado, só vai o que está na tela"] } };
if (/primeiro pedido/.test(said)) a = { texto: "Sugiro começar pelo estoque.", perguntas: [], projeto: "", proposta: none };
if (/o tema/.test(said)) a = { texto: "Você muda as cores em Aparência.", perguntas: [], projeto: "", proposta: { ...none, tipo: "tela", tela: "configuracoes/aparencia" } };
if (/longa/.test(said)) a = { texto: Array.from({ length: 40 }, (_, i) => "Parágrafo " + (i + 1) + ". " + "Texto de exemplo para rolar. ".repeat(6)).join("\\n\\n"), perguntas: [], projeto: "", proposta: none };
const once = ${JSON.stringify(path.join(dir, "falhou"))};
if (/limite/.test(said) && !fs.existsSync(once)) { fs.writeFileSync(once, ""); console.log(JSON.stringify({ type: "result", subtype: "error", is_error: true, result: "You've hit your usage limit" })); process.exit(1); }
if (s.passos) a = { resumo: "plano", passos: ["x"], riscos: [], pendencias: [], perguntas: [{ pergunta: "Qual formato?", motivo: "", opcoes: ["Excel", "Texto"] }] };
setTimeout(() => { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 2100, output_tokens: 340 }, modelUsage: {}, permission_denials: [], structured_output: a })); }, /devagar/.test(said) ? 60000 : 1500);
`;

test.beforeAll(async ({ browser }) => {
  const claude = path.join(dir, "claude"); evidencePath = path.join(dir, "prova.json"); mkdirSync(path.join(dir, "loja")); mkdirSync(projects); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja da Ana\n");
  writeFileSync(claude, AI); chmodSync(claude, 0o755);
  writeFileSync(`${evidencePath}.pronta`, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => null }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "on", theme: "light" });
  loja = (await send("projects", { name: "Loja da Ana", description: "Loja de roupas com pedidos pela internet", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ["clipboard-read", "clipboard-write"] })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${server.url}/#/conversas`); await field().waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); });

test("sem nenhuma IA, mostra o caminho para ativar a primeira e o texto não se perde", async () => {
  await expect(page.getByText("Para conversar, ative a sua primeira IA.")).toBeVisible(); await field().fill("Quero um sistema para o meu mercadinho"); await page.keyboard.press("Enter"); await photos("sem-ia");
  await hit(button("Ativar uma IA")); await expect(page).toHaveURL(/comecar\/ia/);
  writeFileSync(evidencePath, readFileSync(`${evidencePath}.pronta`)); await page.goto(`${server.url}/#/conversas`); await expect(field()).toHaveValue("Quero um sistema para o meu mercadinho"); await expect(page.getByText("ative a sua primeira IA")).toHaveCount(0);
});

test("uma ideia nova vira projeto: conversa, responde clicando e cria com um clique", async () => {
  await photos("vazia"); await hit(button("Enviar")); await expect(field()).toHaveValue(""); await expect(page.getByText("está pensando na resposta")).toBeVisible(); await expect(button("Parar")).toBeVisible(); await expect(page).toHaveURL(/inicio\/c-/); await photo("respondendo");
  await answered(1); await expect(page.locator(".talk2-text strong").first()).toHaveText("estoque"); await photos("perguntas");
  await hit(button("Eu e o caixa")); await expect(button("Eu e o caixa")).toHaveAttribute("aria-pressed", "true"); await hit(button("Só neste computador")); await hit(button("Responder")); await answered(2);
  const card = page.getByRole("region", { name: /Projeto novo/ }); await expect(card).toContainText("Escolha em qual pasta"); await expect(card.getByRole("button", { name: "Criar projeto" })).toBeDisabled(); await expect(card).toContainText("Falta: onde guardar"); expect(existsSync(path.join(projects, "mercadinho-bom-preco"))).toBe(false); await photos("projeto-novo");
  await hit(card.getByRole("button", { name: "Escolher a pasta" })); await hit(page.getByRole("button", { name: "Colar um caminho" })); await page.getByLabel("Caminho da pasta").fill(projects); await page.keyboard.press("Enter"); await expect(page.locator(".folder-pick footer b")).toHaveText("projetos"); await hit(button("Usar esta pasta"));
  await expect(card.locator("code")).toHaveText(path.join(projects, "mercadinho-bom-preco"));
  // A folder with things inside is never touched: the box to change its name opens.
  mkdirSync(path.join(projects, "mercadinho-bom-preco")); writeFileSync(path.join(projects, "mercadinho-bom-preco", "meu.txt"), "x"); await hit(card.getByRole("button", { name: "Criar projeto" })); await expect(card.getByRole("alert")).toContainText("tem coisas dentro"); await photos("pasta-ocupada");
  await card.getByLabel("Nome da pasta").fill("mercadinho"); await hit(card.getByRole("button", { name: "Criar projeto" })); await expect(page.getByRole("article", { name: "Primorion" })).toContainText("Projeto “Mercadinho Bom Preço” criado"); await expect(page.getByRole("region", { name: /Projeto novo/ })).toHaveCount(0); expect(readFileSync(path.join(projects, "mercadinho", "README.md"), "utf8")).toContain("# Mercadinho Bom Preço"); await photos("projeto-criado");
  await hit(button("Montar o primeiro pedido")); await answered(3); expect(JSON.parse(readFileSync(log, "utf8").trim().split("\n").at(-1)!).files, "sem abrir a pasta: basta o resumo do projeto").toEqual([]);
});

test("a IA descobre o projeto e o pedido começa com um clique", async () => {
  await hit(button("Nova conversa")); await expect(field()).toBeFocused(); await say("Quero exportar os pedidos para o Excel"); await answered(1);
  const card = page.getByRole("region", { name: "Pedido: Exportar os pedidos" }); await expect(card).toContainText("Loja da Ana"); await expect(card.getByRole("listitem")).toHaveCount(3); await expect(page.locator(".talk2-write select").first()).toHaveValue(loja); expect((await send("state")).runs).toHaveLength(0); await photos("pedido");
  await hit(card.getByRole("button", { name: "Mudar o pedido" })); await expect(page.getByRole("dialog").getByLabel("O que você quer")).toHaveValue(/botão “Exportar”/); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0);
  await hit(card.getByRole("button", { name: "Começar agora" })); await expect(page.getByRole("article", { name: "Primorion" })).toContainText("Pedido R-001 criado"); await expect(card).toHaveCount(0); await photos("pedido-criado"); const [run] = (await send("state")).runs; expect([run.projectId, run.mode, run.title]).toEqual([loja, "real", "Exportar os pedidos"]);
  await say("Quero exportar os pedidos de novo"); await answered(2); const next = page.getByRole("region", { name: "Pedido: Exportar os pedidos" }).last(); await hit(next.getByRole("button", { name: "Salvar sem começar" })); await expect(next.getByRole("alert")).toContainText("Já existe um pedido parecido aberto: R-001"); await photos("pedido-repetido");
  await hit(button("Abrir o pedido")); await expect(page).toHaveURL(/execucoes\/R-001/); await page.goBack(); await expect(feed()).toContainText("Pedido R-001 criado");
});

test("parar, limite da conta, tentar de novo, copiar e abrir uma tela", async () => {
  await go("conversas"); await say("responda devagar"); await expect(button("Parar")).toBeVisible(); await field().fill("rascunho da próxima"); await hit(button("Parar")); await expect(feed()).toContainText("Você parou a resposta."); await expect(field()).toHaveValue("rascunho da próxima");
  await say("fale do limite"); await expect(feed().getByRole("alert")).toContainText("limite de uso da sua conta", { timeout: 20_000 }); await photos("limite"); await hit(button("Tentar de novo")); await answered(1); await expect(feed().getByRole("alert")).toHaveCount(0);
  await hit(button("Copiar esta resposta")); expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Entendi: fale do limite");
  await say("minha senha: abcd1234efgh, e o tema?"); await expect(feed()).toContainText("Tirei daqui o que parecia uma senha"); await answered(2); await expect(feed()).not.toContainText("abcd1234efgh"); expect(readFileSync(log, "utf8")).not.toContain("abcd1234efgh"); await hit(button(/Abrir Aparência/)); await expect(page).toHaveURL(/aparencia/);
});

test("conversa longa: mostra o começo da resposta, deixa rever e volta com um botão", async () => {
  await go("conversas"); await say("me dê uma resposta longa"); await answered(1); const at = () => feed().evaluate(e => e.scrollHeight - e.scrollTop - e.clientHeight); await expect(feed().getByText("Parágrafo 1.", { exact: false }).first()).toBeInViewport(); await expect.poll(at).toBeGreaterThan(500); await hit(button("Ir para o fim")); await expect.poll(at).toBeLessThan(5);
  await feed().hover(); await page.mouse.wheel(0, -1500); await expect(button("Ir para o fim")).toBeVisible(); const top = await feed().evaluate(e => e.scrollTop); await page.waitForTimeout(1500); expect(await feed().evaluate(e => e.scrollTop)).toBe(top); await photos("longa"); await hit(button("Ir para o fim")); await expect.poll(at).toBeLessThan(5);
  // The page itself does not roll: only the conversation does.
  expect(await page.locator("main").evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThan(2);
});

test("a resposta continua em outra tela, e o canto avisa e traz de volta", async () => {
  // The request of before asks something in the corner by its own time: it is not what is looked at here.
  await send("runs/R-001/cancel", { reason: "teste" }).catch(() => {}); await expect(page.locator(".doing")).toHaveCount(0, { timeout: 15_000 });
  await go("conversas"); await say("continue sem mim"); await expect(button("Parar")).toBeVisible(); await go("loja"); const card = page.locator(".doing li").filter({ hasText: "continue sem mim" }); await expect(card).toContainText("A resposta chegou.", { timeout: 20_000 }); await hit(card.getByRole("button", { name: /^Ver/ })); await answered(1); await expect(page.locator(".doing")).toHaveCount(0);
  await page.reload(); await answered(1); await expect(feed()).toContainText("Entendi: continue sem mim");
});

test("só com o teclado: escrever com quebra de linha, responder, renomear, trocar de conversa e apagar", async () => {
  await go("conversas"); await field().focus(); await page.keyboard.type("linha um"); await page.keyboard.press("Shift+Enter"); await page.keyboard.type("mercadinho"); await expect(field()).toHaveValue("linha um\nmercadinho"); await page.keyboard.press("Enter"); await answered(1); await expect(field()).toBeFocused();
  await button("Só eu").focus(); await page.keyboard.press("Enter"); await button("Na internet").focus(); await page.keyboard.press("Space"); await button("Responder").focus(); await page.keyboard.press("Enter"); await answered(2); await expect(button("Só eu")).toBeDisabled();
  await button("Mudar o nome da conversa").focus(); await page.keyboard.press("Enter"); await page.getByLabel("Nome da conversa").fill("Meu mercadinho"); await page.keyboard.press("Enter"); await expect(page.locator(".talk2-top h2")).toHaveText("Meu mercadinho");
  const list = page.getByRole("navigation", { name: "Conversas recentes" }); await expect(list.getByRole("button").first()).toContainText("Meu mercadinho"); await page.getByLabel("Buscar nas conversas").fill("exportar"); await expect(list.getByRole("button")).toHaveCount(1); await list.getByRole("button").focus(); await page.keyboard.press("Enter"); await expect(page.locator(".talk2-top h2")).toContainText("Quero exportar os pedidos"); await page.getByLabel("Buscar nas conversas").fill("meu mercadinho"); await expect(list.getByRole("button").first()).toContainText("Meu mercadinho"); await list.getByRole("button").first().focus(); await page.keyboard.press("Enter"); await expect(page.locator(".talk2-top h2")).toHaveText("Meu mercadinho");
  await button("Apagar a conversa").focus(); await page.keyboard.press("Enter"); await expect(page.getByRole("dialog")).toContainText("não voltam"); await photo("apagar"); await page.getByRole("dialog").getByRole("button", { name: "Apagar", exact: true }).focus(); await page.keyboard.press("Enter"); await expect(page).toHaveURL(/#\/$/); expect((await send("chats")).chats.some((c: any) => c.title === "Meu mercadinho")).toBe(false);
});

test("cabe de 420 a 1100 px, sem rolar para o lado e sem nada em cima", async () => {
  const id = (await send("chats")).chats.find((c: any) => /exportar/.test(c.title)).id; await go(`conversas/${id}`); await feed().waitFor();
  for (const width of [420, 560, 760, 900, 1100]) {
    await page.evaluate(w => { const e = document.querySelector<HTMLElement>(".talk2")!; e.style.width = `${w}px`; }, width); await page.waitForTimeout(150);
    const over = await page.locator(".talk2").evaluate(root => [...root.querySelectorAll<HTMLElement>("*")].filter(e => e.checkVisibility() && !e.matches("h2, .talk2-list *") && e.scrollWidth > e.clientWidth + 1 && !(e.clientWidth > 120 && getComputedStyle(e).textOverflow === "ellipsis" && !!(e.closest("[title]") ?? e.querySelector("[title]"))) && getComputedStyle(e).display !== "inline" && !["SELECT", "TEXTAREA"].includes(e.tagName)).map(e => `${e.className || e.tagName} ${e.scrollWidth}>${e.clientWidth}`)); expect(over, `${width}px`).toEqual([]);
    const r = await page.locator(".talk2").boundingBox(), b = await button("Enviar").boundingBox(); expect(b!.x + b!.width).toBeLessThanOrEqual(r!.x + r!.width); await photo(`largura-${width}`);
  }
});

test("conversa com muitas falas vem em partes, e parada não pergunta nada ao servidor", async () => {
  const id = "c-00000000-0000", messages = Array.from({ length: 100 }, (_, i) => ({ author: i % 2 ? "ia" : "voce", text: `fala número ${i + 1}`, at: i + 1, ai: null, tokens: null }));
  await send("backup", { ...await send("backup"), chats: [{ id, title: "Cem falas", projectId: null, createdAt: 1, updatedAt: 1, tokens: 0, unknown: 0, messages }] }); await go(`conversas/${id}`); await expect(feed().getByRole("article")).toHaveCount(40);
  await feed().evaluate(e => { e.scrollTop = 0; }); const mark = feed().getByText("fala número 61", { exact: true }), y = async () => (await mark.boundingBox())!.y, was = await y(); await page.getByRole("button", { name: "Ver as falas anteriores (60)" }).click(); await expect(feed().getByRole("article")).toHaveCount(80); expect(Math.abs(await y() - was)).toBeLessThan(60); await page.getByRole("button", { name: "Ver as falas anteriores (20)" }).click(); await expect(feed().getByRole("article")).toHaveCount(100); await expect(page.getByRole("button", { name: /falas anteriores/ })).toHaveCount(0);
  const asked: string[] = [], hear = (r: { url: () => string }) => { if (r.url().includes("/api/chats")) asked.push(r.url()); }; page.on("request", hear); await page.waitForTimeout(6500); page.off("request", hear); expect(asked).toEqual([]);
  expect(JSON.stringify(await send("state"))).not.toContain("fala número");
});

test("texto que chega aos poucos aparece enquanto a IA escreve", async () => {
  await page.route(/\/pulse$/, async r => { const real = await r.fetch(), v = await real.json() as any; await r.fulfill({ response: real, json: v.answering ? { ...v, answering: { ...v.answering, partial: "Estou **montando** a resposta" } } : v }); });
  await go("conversas"); await say("responda devagar"); await expect(feed().locator(".talk2-text strong")).toHaveText("montando"); await expect(feed()).toContainText("Escrevendo a resposta"); await photo("aos-poucos"); await hit(button("Parar")); await expect(feed()).toContainText("Você parou a resposta."); await page.unroute(/\/pulse$/);
});

test("a peça só é carregada quando a tela dela abre", async () => {
  const got: string[] = [], hear = (r: { url: () => string }) => { got.push(new URL(r.url()).pathname); }; page.on("request", hear); await page.goto(`${server.url}/#/ajuda`); await page.reload(); await page.locator("main h1").first().waitFor(); const chat = () => got.filter(u => /parte-chat/.test(u)); expect(chat()).toEqual([]); await go("conversas"); await field().waitFor(); expect(chat()).toHaveLength(1); page.off("request", hear);
});

test("programa parado: diz por quê e não envia", async () => {
  await go("conversas"); await send("stop-all", {}); await field().fill("oi"); await expect(button("Enviar")).toBeDisabled({ timeout: 15_000 }); await expect(page.getByText("Volte a trabalhar para conversar")).toBeVisible(); await photo("parado"); await send("resume-all", {}); await expect(button("Enviar")).toBeEnabled({ timeout: 15_000 });
});
