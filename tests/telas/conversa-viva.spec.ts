/** The request lives in the conversation: it tells what happens, calls the person, and everything is solved there, with the same rules of its screen. */
import { expect as usual, test, type Page } from "@playwright/test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";
import { fakeFigcraft } from "../../src/integrations/figcraft/fake.ts";
import type { Terminal } from "../../src/diagnostics/installer.ts";

/** The computer that runs this may be busy: it waits longer, and asks the same. */
const expect = usual.configure({ timeout: 20_000 });
test.use({ actionTimeout: 20_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-viva-")), account = path.join(dir, "conta"), slow = path.join(dir, "devagar"), heard = path.join(dir, "ouvido"), errors: string[] = [], PATH = process.env.PATH;
let caixa = "", server: Awaited<ReturnType<typeof startServer>>, page: Page, finish = () => {}, loja = "", old = "";
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photos = async (name: string, sizes: readonly (readonly [number, number])[] = [[1366, 768]]) => {
  for (const [w, h] of sizes) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350); expect(await page.evaluate(() => document.querySelector(".talk2-feed")!.scrollWidth - document.querySelector(".talk2-feed")!.clientWidth), `${name} ${w}`).toBeLessThanOrEqual(1); if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/viva-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const feed = () => page.getByRole("log", { name: "Falas da conversa" }), card = () => page.locator(".viv-card"), block = () => page.locator(".viv-block").last(), box = () => page.getByRole("dialog"), button = (name: string) => page.getByRole("button", { name, exact: true });
const state = async (id: string) => { const d = await send(`runs/${id}`); return d.working ? "trabalhando" : d.run.state; };
const ask = async (text: string, ai: string, project = loja) => { await page.evaluate(() => { location.hash = "#/conversas"; }); await page.locator(".inicio-day").waitFor(); await page.getByLabel("Quem responde").selectOption(ai); await page.locator(".talk2-write select").first().selectOption(project); await page.getByLabel("Escreva para a IA").fill(text); await page.keyboard.press("Enter"); await expect(button("Começar agora")).toBeVisible({ timeout: 30_000 }); };

test.beforeAll(async ({ browser }) => {
  mkdirSync(path.join(dir, "loja")); mkdirSync(path.join(dir, "bin")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja\n"); writeFileSync(account, "x");
  const ai = (name: string, body: string) => { const file = path.join(dir, "bin", name); writeFileSync(file, `#!${process.execPath}\n${body}`); chmodSync(file, 0o755); return file; };
  const SAYS = `const fs = require("fs"), a = process.argv.slice(2), none = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" };
const answer = (p, prompt) => { if (!p.texto && prompt.includes("PIX")) fs.writeFileSync(${JSON.stringify(heard)}, "x");
  if (p.texto) { const said = (/<mensagem>\\n([\\s\\S]*)\\n<\\/mensagem>\\s*$/.exec(prompt) || [])[1] || ""; return /quero/.test(said) ? { texto: "Montei o pedido.", perguntas: [], projeto: "", proposta: { ...none, tipo: "pedido", nome: /telas/.test(said) ? "Telas do caixa" : /recibo/.test(said) ? "Recibo de venda" : "Central de pendências inteligente", objetivo: said + " na loja.", pronto: ["Abre", "Mostra o total"] } } : { texto: "Entendi: " + said, perguntas: [], projeto: "", proposta: none }; }
  if (p.passos) { const more = prompt.includes("PIX"); if (/recibo/.test(prompt) && !more) return { resumo: "O recibo sai logo depois da venda. O resto fica igual.", passos: ["Escrever"], riscos: [], pendencias: [], perguntas: [{ pergunta: "Qual forma de pagamento aparece?", motivo: "Muda o recibo.", opcoes: ["Dinheiro", "Cartão"] }, { pergunta: "Mostra o desconto?", motivo: "", opcoes: ["Sim", "Não"] }] }; return { resumo: "O recibo sai logo depois da venda. O resto fica igual.", passos: ["Escrever"], riscos: [], pendencias: [], perguntas: [] }; }
  if (p.decisao) return { decisao: "aprovado", resumo: "Conferido.", achados: [] };
  if (/você só desenha/.test(prompt)) { fs.mkdirSync("design", { recursive: true }); fs.writeFileSync("design/telas.json", JSON.stringify([{ type: "frame", name: "Caixa", width: 1440, height: 900, props: { fill: "#fff" }, children: [{ type: "text", text: "Vender" }] }])); fs.writeFileSync("design/especificacao.md", "# Telas\\n\\nO caixa em uma tela só.\\n"); return { resumo: "Desenhei o caixa em uma tela só.", pendencias: [], perguntas: [] }; }
  fs.writeFileSync("RECIBO.md", "# Recibo\\n\\nTotal da venda.\\n\\nVez " + Date.now() + "\\n"); fs.writeFileSync("prova.test.js", "require('node:test')('ok', () => {});\\n"); return { resumo: "Criei o recibo, com o total da venda.", pendencias: [], perguntas: [] };
}, /* It answers only when the test lets it, and not after a time: a slow computer shows the same. */ later = done => { if (fs.existsSync(${JSON.stringify(slow)})) setTimeout(later, 100, done); else setTimeout(done, 300); };`;
  const claude = ai("claude", `${SAYS} const has = fs.existsSync(${JSON.stringify(account)});
if (a[0] === "--version") { console.log("2.1.332"); process.exit(0); } if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: has })); process.exit(has ? 0 : 1); }
const prompt = fs.readFileSync(0, "utf8"); if (!has) { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" })); process.exit(1); }
const b = answer(JSON.parse(a[a.indexOf("--json-schema") + 1]).properties, prompt); later(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {}, permission_denials: [], structured_output: b })));`);
  const codex = ai("codex", `${SAYS} if (a[0] === "login") process.exit(0); if (a[0] === "--version") { console.log("0.172.0"); process.exit(0); }
const prompt = fs.readFileSync(0, "utf8"), b = answer(JSON.parse(fs.readFileSync(a[a.indexOf("--output-schema") + 1], "utf8")).properties, prompt); later(() => { for (const e of [{ type: "thread.started", thread_id: "x" }, { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(b) } }, { type: "turn.completed", usage: { input_tokens: 7, output_tokens: 3 } }]) console.log(JSON.stringify(e)); });`);
  const evidencePath = path.join(dir, "prova.json"), proof = (file: string, program: string, supervisor: string, cases: readonly string[], version: string) => writeFileSync(path.join(dir, file), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor, claudeVersion: version, program: programIdentity(program), cases: cases.map(name => ({ name, passed: true, detail: "" })) }));
  proof("prova.json", claude, supervisorDigest(), PROOFS.claude, "2.1.332"); proof("verificacao-codex.json", codex, codexDigest(), [...PROOFS.processes, ...PROOFS.codex], "0.172.0"); process.env.PATH = `${path.join(dir, "bin")}${path.delimiter}${PATH}`;
  const terminal: Terminal = async (script, how) => { await new Promise<void>(done => { finish = done; how!.signal.addEventListener("abort", () => done()); }); if (how!.signal.aborted) return; writeFileSync(account, "x"); writeFileSync(/\$situacao = '([^']+)'/.exec(script)![1]!, "fim 1"); };
  const figcraft = fakeFigcraft(dir); server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), environment: { terminal, platform: "linux" }, real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex, figcraft: () => figcraft }) });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  loja = (await send("projects", { name: "Loja da Ana", description: "x", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["node --test"], mainKind: "completo", parts: [] })).id;
  mkdirSync(path.join(dir, "caixa")); writeFileSync(path.join(dir, "caixa", "README.md"), "# Caixa\n");
  caixa = (await send("projects", { name: "Caixa", description: "x", rootPath: path.join(dir, "caixa"), workflowId: "implementacao-com-design", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["node --test"], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); await page.goto(`${server.url}/#/conversas`); await page.locator(".inicio-day").waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { finish(); await page?.close(); await server?.close(); process.env.PATH = PATH; rmSync(dir, { recursive: true, force: true }); });

test("o bloco anda sozinho, as perguntas chegam na conversa, e escrever na caixa responde ao pedido", async () => {
  await ask("quero um recibo", "codex"); writeFileSync(slow, "x"); await button("Começar agora").click();
  await expect(block()).toContainText("Planejamento, etapa 1 de", { timeout: 15_000 }); await expect(block()).toContainText("montando o plano"); await expect(block().locator("time")).toHaveText(/\d+ s/, { timeout: 15_000 }); await expect(block().getByRole("button", { name: "Parar" })).toBeVisible(); await expect(page.locator(".doing")).toHaveCount(0); await photos("andando"); rmSync(slow);
  await expect(card()).toContainText("A IA precisa de 2 respostas", { timeout: 40_000 }); await expect(block(), "o cartão de baixo já diz").not.toContainText("Esperando a sua resposta"); await expect(block().locator(".viv-bar")).toBeVisible(); await expect(card()).toBeInViewport(); await photos("perguntas", [[1366, 768], [2304, 1057], [420, 800]]);
  const field = page.getByLabel("Escreva a resposta ao pedido"), chat = () => page.url().split("/").at(-1)!, before = (await send(`chats/${chat()}`)).messages.length; await expect(page.locator(".viv-to")).toContainText("Qual forma de pagamento aparece?"); await field.fill("Só PIX"); await page.keyboard.press("Enter");
  await expect(card()).toContainText("Sua resposta: “Só PIX”"); await expect(page.locator(".viv-to")).toContainText("Mostra o desconto?"); await expect(button("Responder e continuar")).toBeDisabled(); await photos("uma-respondida"); await card().getByRole("button", { name: "Sim", exact: true }).click(); await button("Responder e continuar").click();
  await expect(feed()).toContainText("Você respondeu ao pedido: “Só PIX”; “Sim”", { timeout: 20_000 }); expect((await send(`chats/${chat()}`)).messages).toHaveLength(before); await expect.poll(() => existsSync(heard), { timeout: 30_000 }).toBe(true); old = chat();
});

test("autorizar os testes e aprovar o resultado ali, com o que mudou à vista e a mesma confirmação", async () => {
  await expect(card()).toContainText("Posso rodar os testes?", { timeout: 60_000 }); await expect(card().locator(".viv-commands")).toHaveText("node --test"); await expect(card()).toContainText("RECIBO.md"); await expect(feed()).toContainText("Planejamento: pronto. O recibo sai logo depois da venda."); await photos("testes");
  await card().getByRole("button", { name: "Autorizar", exact: true }).click(); await expect(box()).toContainText("Vale só para esta versão do código"); expect((await send("runs/R-001")).decisions.filter((d: any) => d.kind === "checks")).toHaveLength(0); await box().getByRole("button", { name: "Autorizar" }).click();
  await expect(card()).toContainText("O resultado está pronto. Você aprova?", { timeout: 60_000 }); await expect(feed()).toContainText("Os testes passaram"); await expect(card()).toContainText("Criei o recibo, com o total da venda."); await expect(card()).toContainText("Nada mudou no seu projeto ainda"); await photos("resultado", [[1366, 768], [2304, 1057], [420, 800]]);
  await card().getByRole("button", { name: "Ver tudo o que mudou" }).click(); await expect(box().locator(".changes")).toBeVisible(); await expect(box()).toContainText("Total da venda."); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0);
  await card().getByRole("button", { name: "Aprovar e trazer" }).click(); await expect(box()).toContainText("arquivos mudam no seu projeto"); expect(existsSync(path.join(dir, "loja", "RECIBO.md"))).toBe(false); await box().getByRole("button", { name: "Aprovar e trazer" }).click();
  await expect(card()).toContainText("O pedido ficou pronto", { timeout: 20_000 }); await expect(card()).toContainText("O resultado já está no seu projeto."); expect(readFileSync(path.join(dir, "loja", "RECIBO.md"), "utf8")).toContain("Recibo"); await expect(feed()).toContainText("Você aprovou"); await photos("pronto");
});

test("a conta caiu: a conversa mostra o problema em vermelho, entra na conta ali e o pedido continua", async () => {
  rmSync(account); await ask("quero uma central de pendências", "codex"); await button("Começar agora").click();
  await expect(card()).toContainText("O pedido parou: falta entrar na conta do Claude Code", { timeout: 60_000 }); await expect(card()).toHaveClass(/is-bad/); await expect(block()).not.toContainText("Parou"); await expect(block()).not.toHaveClass(/is-bad/); await expect(page.getByText(/parou: falta entrar na conta/i).filter({ visible: true })).toHaveCount(1); await expect(feed()).not.toContainText("As IAs já começaram"); await expect(card()).toContainText("Passar para outra IA"); await photos("conta", [[1366, 768], [2304, 1057], [420, 800]]);
  // Who answers: the one without an account says so.
  await expect(page.getByLabel("Quem responde").getByRole("option", { name: "Claude Code (falta entrar na conta)" })).toBeAttached();
  // Talking about something else: the answer is read from its beginning, and the problem stays under it.
  await page.getByLabel("Escreva para a IA").fill("aconteceu algum problema?"); await page.keyboard.press("Enter"); await expect(page.locator(".talk2-quick")).toContainText("Falta entrar na conta do Claude Code"); await expect(page.locator(".talk2-quick")).toContainText("Não usou nenhuma IA"); await expect(block()).toContainText("Parou: falta entrar na conta do Claude Code"); await expect(card()).toBeVisible(); expect(await page.evaluate(() => { const all = [...document.querySelector(".talk2-feed > div")!.children]; return all.findIndex(e => e.matches(".viv-card")) > all.findLastIndex(e => e.matches(".talk2-ai")); })).toBe(true);
  await page.locator(".talk2-feed").evaluate(e => { e.scrollTop = 0; }); await expect(page.locator(".viv-call")).toContainText("O pedido parou"); await photos("fora-da-vista"); await page.locator(".viv-call").click(); await expect(card()).toBeFocused(); await expect(page.locator(".viv-call")).toHaveCount(0);
  // Closed and opened again, it is how it is now. In another screen, the corner says it.
  await page.reload(); await expect(card().getByRole("button", { name: "Entrar na conta" })).toBeVisible({ timeout: 15_000 });
  await card().getByRole("button", { name: "Entrar na conta" }).click(); await expect(card()).toContainText("Entre na conta pelo navegador que abriu"); finish(); await expect(card()).toContainText("Conta conectada.", { timeout: 20_000 }); await photos("conta-de-volta"); await card().getByRole("button", { name: "Continuar o pedido" }).click();
  await expect(card()).toContainText("Posso rodar os testes?", { timeout: 60_000 }); expect(await state("R-002")).toBe("AWAITING_APPROVAL");
  await card().getByRole("button", { name: "Não autorizar" }).click(); await box().getByLabel("Motivo da decisão").fill("Agora não"); await box().getByRole("button", { name: "Não autorizar" }).click(); await expect(card()).toContainText("Você negou", { timeout: 15_000 }); await expect(card()).not.toHaveClass(/is-bad/); await expect(feed()).toContainText("Você não autorizou os testes: Agora não");
});

test("sem conta, a IA não vem escolhida quando há outra pronta; e parar pergunta antes", async () => {
  rmSync(account); await page.evaluate(() => { location.hash = "#/conversas"; }); await page.locator(".inicio-day").waitFor(); const who = page.getByLabel("Quem responde"); await expect(who).toHaveValue("claude-code"); await send("chats", { text: "oi", ai: "claude-code" });
  await expect(who).toHaveValue("codex", { timeout: 20_000 }); writeFileSync(account, "x"); await who.selectOption("claude-code"); await expect(who).toHaveValue("claude-code");
  await page.evaluate(id => { location.hash = `#/conversas/${id}`; }, old); await expect(card()).toContainText("O pedido ficou pronto", { timeout: 15_000 });
  await ask("quero um recibo com PIX e troco", "codex"); writeFileSync(slow, "x"); await button("Começar agora").click(); await block().getByRole("button", { name: "Parar" }).click(); await expect(box()).toContainText("para agora"); await box().getByRole("button", { name: "Interromper" }).click(); await expect(card()).toContainText("Você interrompeu", { timeout: 30_000 }); await expect(card().getByRole("button", { name: "Continuar", exact: true })).toBeVisible(); await photos("parado"); rmSync(slow);
});

test("aprovar o design na conversa: as telas à vista, a mesma confirmação, e só então a IA programa", async () => {
  // A computer that is slow misses an answer: it is asked again, and the card comes.
  let missed = 0; await page.route(/\/api\/runs\/R-\d+$/, route => missed++ ? route.fallback() : route.abort());
  await ask("quero as telas do caixa", "codex", caixa); await button("Começar agora").click(); await expect(card()).toContainText("O design está pronto. Você aprova?", { timeout: 60_000 }); expect(missed).toBeGreaterThan(1); await page.unroute(/\/api\/runs\/R-\d+$/);
  const id = (await send("state")).runs[0].id as string, seen = async () => (await send(`runs/${id}`)).decisions.filter((d: any) => d.kind === "approval").map((d: any) => d.decision);
  await expect(block()).toContainText("Telas do caixa"); await expect(card()).toContainText("Desenhei o caixa em uma tela só."); await expect(card()).toContainText("especificacao.md"); const picture = card().getByRole("img", { name: /Caixa\.png/ }); await expect(picture).toBeVisible(); expect(await picture.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0); await photos("design", [[1366, 768], [2304, 1057], [420, 800]]);
  await picture.click(); await expect(box().locator(".changes")).toBeVisible(); await expect(box()).toContainText("Caixa.png"); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0);
  await card().getByRole("button", { name: "Aprovar", exact: true }).click(); await expect(box()).toContainText(`Aprovar ${id}?`); await expect(box()).toContainText("Vale só para o que está na tela."); await page.keyboard.press("Escape"); await expect(box()).toHaveCount(0); expect(await seen()).toEqual([]);
  await card().getByRole("button", { name: "Aprovar", exact: true }).click(); await box().getByRole("button", { name: "Aprovar", exact: true }).click(); await expect(feed()).toContainText("Você aprovou"); expect(await seen()).toEqual(["approved"]); await expect(card()).toContainText("Posso rodar os testes?", { timeout: 60_000 }); expect(existsSync(path.join(dir, "caixa", "design"))).toBe(false); await expect(card()).toContainText("RECIBO.md");
});
