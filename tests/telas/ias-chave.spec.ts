/** The AIs that only converse, as a person uses them: a key, a talk, the yes of a project, the limits, and the Ollama. Every service is imitated on this computer. */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { fakeAi, json, pieces, seal } from "../../src/chat/fake-ai.ts";
import { AiKeys } from "../../src/integrations/keys.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 }); test.describe.configure({ mode: "serial" });
const dir = mkdtempSync(path.join(tmpdir(), "harness-ias-")), errors: string[] = [], KEY = "gsk_ChaveDeTeste1234567890abcdef", GB = 1024 ** 3;
let server: Awaited<ReturnType<typeof startServer>>, fake: Awaited<ReturnType<typeof fakeAi>>, page: Page, loja = "", limited = 0, pulled = 0, removed = false, release = () => {};
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const go = async (route: string) => { await page.evaluate(r => { location.hash = `#/${r}`; }, route); await page.locator("main h1").first().waitFor(); };
const photos = async (name: string) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [w, h] of [[1366, 768], [2560, 1300]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
const row = (name: string) => page.getByRole("region", { name: "Para conversar" }).getByRole("listitem", { name }), box = () => page.getByRole("dialog"), field = () => page.getByLabel("Escreva para a IA");
const say = async (text: string) => { await field().fill(text); await page.keyboard.press("Enter"); }, answered = (n: number) => expect(page.getByRole("button", { name: "Copiar esta resposta" })).toHaveCount(n, { timeout: 25_000 });
const good = (texto: string) => JSON.stringify({ texto, perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } });

const start = async () => { server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath: path.join(dir, "nada.json"), workspacesPath: path.join(dir, "trabalho"), claude: () => null, codex: () => null }), ais: { seal, list: fake.list, ollama: fake.url, memory: () => ({ total: 16 * GB, free: 7 * GB }) } }); };
test.beforeAll(async ({ browser }) => {
  mkdirSync(path.join(dir, "loja")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja da Ana\nVende roupas pela internet.\n");
  let day = 40;
  fake = await fakeAi(async (a, res) => {
    if (a.path === "/api/version") return json(res, 200, { version: "0.20.1" });
    if (a.path === "/api/tags") return json(res, 200, { models: [...(removed ? [] : [{ name: "qwen3:8b", size: 5.2e9 }]), { name: "qwen3:1.7b", size: 1.4e9 }, { name: "llama-grande:70b", size: 40e9 }, { name: "gemma4:cloud", size: 1 }] });
    if (a.path === "/api/show") return json(res, 200, { model_info: {}, capabilities: ["completion"] });
    if (a.path === "/api/delete") { removed = true; res.writeHead(200); return void res.end(); }
    if (a.path === "/api/ps") return json(res, 200, { models: [] });
    if (a.path === "/api/pull") { res.writeHead(200); res.write(`${JSON.stringify({ status: "x", digest: "a", total: 2.5e9, completed: 9e8 })}\n`); pulled++; release = () => { res.end(`${JSON.stringify({ status: "x", digest: "a", total: 2.5e9, completed: 2.5e9 })}\n${JSON.stringify({ status: "success" })}\n`); }; return; }
    if (a.path === "/api/chat") { await new Promise(r => setTimeout(r, 1500)); res.writeHead(200); res.write(`${JSON.stringify({ message: { content: good("Respondi daqui do seu computador.") } })}\n`); return void res.end(`${JSON.stringify({ done: true, done_reason: "stop", prompt_eval_count: 900, eval_count: 50 })}\n`); }
    if (a.path.endsWith("/models")) return a.key.includes("Errada") ? json(res, 401, { error: { message: `bad ${a.key}` } }) : json(res, 200, { data: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "whisper-large", "zeta-velho", "gemini-3.5-flash"].map(id => ({ id })) });
    if (a.body.model === "zeta-velho") return json(res, 404, { error: { message: "Function not found for account" } });
    const said = String((a.body.messages.at(-1).content as string).split("\n\n").at(-2)), headers = a.path.startsWith("/groq") ? { "x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": String(day--), "x-ratelimit-reset-requests": "1h2m" } : {};
    if (/muita pressa/.test(said) && !limited++) return json(res, 429, { error: { message: "tokens per minute (TPM)" } }, { "retry-after": "6" });
    if (/fora do ar/.test(said)) return json(res, 503, "{}");
    return pieces(res, a.body.messages.length === 1 ? "pronto" : good(/devagar/.test(said) ? "Aos poucos, uma palavra de cada vez, a resposta chega até aqui. ".repeat(60) : "Boa ideia. Para um mercadinho, eu começaria pelo **estoque**.\n\nDepois viriam as vendas e o fechamento do caixa."), { headers, size: 12, every: /devagar/.test(said) ? 90 : 2, tokens: 1850 });
  });
  await start();
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" });
  loja = (await send("projects", { name: "Loja da Ana", description: "Loja de roupas", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: ["npm test"], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${server.url}/#/conversas`); await field().waitFor(); await page.locator(".season-pop button").last().click({ timeout: 4000 }).catch(() => {});
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); await fake?.close(); });

test("sem nenhuma IA, a conversa leva ao grupo “Para conversar”, que diz com clareza o que elas não fazem", async () => {
  await photos("1-conversa-sem-ia"); await page.getByRole("button", { name: "Usar uma chave ou o Ollama" }).or(page.getByRole("link", { name: "Usar uma chave ou o Ollama" })).click();
  const group = page.getByRole("region", { name: "Para conversar" }); await expect(group).toContainText("Ainda não programam"); await expect(group.getByRole("listitem")).toHaveCount(4); await expect(group).not.toContainText("OpenRouter"); await expect(row("Ollama")).toContainText("Não recomendo neste computador"); await group.scrollIntoViewIfNeeded(); await page.evaluate(() => { document.querySelector(".aik-group")!.scrollIntoView({ block: "start" }); }); await photos("2-grupo-vazio");
});
test("a chave: errada não fica, certa conecta e nunca volta para a tela", async () => {
  await row("Groq").getByRole("button").click(); await expect(box()).toContainText("Como conseguir a chave"); await photos("3-chave"); await box().getByText("Regras e limites, com a fonte").click(); await expect(box()).toContainText("Não informado na página oficial"); await box().getByText("Endereço usado").scrollIntoViewIfNeeded(); await photos("4-regras");
  await box().getByLabel("Chave", { exact: true }).fill("gsk_ChaveErrada1234567890abc"); await box().getByRole("button", { name: "Conectar e testar" }).click(); await expect(box().getByRole("alert")).toContainText("não foi aceita"); expect((await send("ais/keyed")).services[0].saved).toBe(false);
  await box().getByLabel("Chave", { exact: true }).fill(KEY); await box().getByRole("button", { name: "Conectar e testar" }).click(); await expect(box()).toContainText("Pronta para conversar"); await expect(box().getByRole("combobox")).toHaveValue("openai/gpt-oss-120b"); await expect(box()).toContainText("só grava se o modelo responder"); await photos("5-conectada");
  await box().getByRole("combobox").selectOption("zeta-velho"); await expect(box().getByRole("alert")).toContainText("zeta-velho não respondeu"); await expect(box().getByRole("combobox")).toHaveValue("openai/gpt-oss-120b"); await expect(box().getByRole("button", { name: "Tentar openai/gpt-oss-20b" })).toBeVisible(); await box().getByText("Não responderam (1)").click(); await photos("5b-nao-respondeu");
  expect(await page.content()).not.toContain(KEY); expect(JSON.stringify(await send("ais/keyed"))).not.toContain(KEY);
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()); for (const f of files) expect(readFileSync(path.join(f.parentPath, f.name)).includes(KEY), f.name).toBe(false);
  await box().getByRole("link", { name: "Conversar" }).or(box().getByRole("button", { name: "Conversar", exact: true })).click();
});
test("a conversa: o texto chega aos poucos, dá para parar, e o uso de hoje está à vista", async () => {
  await say("Quero um sistema para o meu mercadinho"); await answered(1); await expect(page.locator(".aik-chip")).toContainText("de 100 pedidos"); await say("responda devagar"); await expect(page.locator(".talk2-ai").last()).toContainText("Aos poucos", { timeout: 9000 }); await expect(page.locator(".talk2-ai").last()).not.toContainText("texto\""); await photos("6-chegando");
  await page.getByRole("button", { name: "Parar", exact: true }).click(); await expect(page.locator(".talk2-problem")).toContainText("Você parou"); await page.locator(".aik-chip button").first().click(); await expect(page.locator(".aik-panel")).toContainText("Só conversa"); await photos("7-uso"); await page.keyboard.press("Escape"); await expect(page.locator(".aik-panel")).toHaveCount(0);
});
test("limite por minuto: espera sozinho com a contagem. Serviço fora do ar: diz, sem trocar de IA", async () => {
  await say("estou com muita pressa"); await expect(page.locator(".talk2-wait")).toContainText(/Limite por minuto: Groq continua sozinha em \d+ s/); await photos("8-espera"); await answered(2); await say("isso está fora do ar"); await expect(page.locator(".talk2-problem").last()).toContainText("com problema agora"); expect((await send("chats")).chats[0].last).toBeTruthy();
});
test("o resumo do projeto só vai depois do sim, e dá para tirar", async () => {
  await page.locator(".talk2-write label", { hasText: "Projeto" }).locator("select").selectOption(loja); await say("fale da loja"); await answered(3); expect(JSON.stringify(fake.asked.at(-1)!.body)).not.toContain("Vende roupas"); await expect(page.locator(".aik-chip")).toContainText("Groq, hoje"); await expect(page.locator(".aik-ask")).toContainText("só sabe o nome de “Loja da Ana”"); await photos("9-permissao");
  await page.getByRole("button", { name: "Ver o que vai" }).click(); await expect(box()).toContainText("à Groq"); await box().getByText("Ver o texto dos documentos").click(); await expect(box().locator(".aik-preview")).toContainText("Vende roupas pela internet"); await photos("10-o-que-vai"); await box().getByRole("button", { name: "Permitir neste projeto" }).click(); await expect(page.locator(".aik-ask")).toHaveCount(0);
  await say("e agora?"); await answered(4); expect(JSON.stringify(fake.asked.filter(a => a.body?.stream).at(-1)!.body)).toContain("Vende roupas");
  await go("configuracoes/ias"); await row("Groq").getByRole("button").click(); await box().getByRole("button", { name: "Parar de enviar" }).click(); await expect(box()).toContainText("Nenhum. Ela só sabe os nomes"); await page.keyboard.press("Escape");
});
test("o Ollama: diz o que serve, não impede, baixa com andamento e mostra quando abre o modelo", async () => {
  await row("Ollama").getByRole("button").click(); await expect(box().getByRole("listitem").filter({ hasText: "llama-grande:70b" })).toContainText("Não recomendo"); await expect(box()).toContainText("gemma4:cloud: roda na nuvem"); await box().getByText("Baixar outro modelo").click(); await photos("11-ollama");
  await box().getByRole("button", { name: /Baixar, até 2,5 GB/ }).click(); await expect(box()).toContainText("O que esperar"); expect(pulled).toBe(0); await box().getByRole("button", { name: "Baixar mesmo assim" }).scrollIntoViewIfNeeded(); await photos("11b-o-que-esperar"); await box().getByRole("button", { name: "Baixar mesmo assim" }).click(); await expect(box().locator(".aik-pull")).toContainText("36%", { timeout: 9000 }); expect(pulled).toBe(1); await box().locator(".aik-pull").scrollIntoViewIfNeeded(); await photos("12-baixando"); release(); await expect(box()).toContainText("está instalado. Clique em “Usar”", { timeout: 9000 });
  await box().getByRole("listitem").filter({ hasText: "qwen3:1.7b" }).getByRole("button", { name: "Usar" }).click(); await expect(box()).toContainText("Conversando com qwen3:1.7b"); const old = box().getByRole("listitem").filter({ hasText: "qwen3:8b" }); await old.getByRole("button", { name: "Remover do computador" }).click(); await expect(old).toContainText("libera cerca de 5,2 GB"); expect(removed).toBe(false); await old.scrollIntoViewIfNeeded(); await photos("12b-remover"); await old.getByRole("button", { name: "Remover", exact: true }).click(); await expect(old.getByRole("button", { name: "Remover do computador" })).toHaveCount(0); expect(removed).toBe(true); await box().getByText("Remover o programa Ollama").click(); await box().getByText("Remover o programa Ollama").scrollIntoViewIfNeeded(); await photos("12c-desinstalar"); await page.keyboard.press("Escape");
  const quota = page.getByRole("region", { name: "Cota de hoje" }); await expect(quota.getByRole("listitem", { name: "Cota: Groq" })).toContainText("de 100 pedidos"); await quota.scrollIntoViewIfNeeded(); await photos("13-grupo-pronto");
});
test("trocar de IA no meio avisa para onde vão as falas anteriores", async () => {
  await send("ais/keyed/nvidia", { key: "nvapi-0123456789abcdef0123456789" }); await go("conversas"); await field().waitFor(); await page.getByRole("button", { name: /mercadinho/ }).first().click(); await answered(4);
  await page.getByLabel("Quem responde").selectOption("nvidia"); await expect(page.locator(".aik-ask")).toContainText("Isso vai também à NVIDIA"); await photos("14-trocou");
  await page.getByLabel("Quem responde").selectOption("ollama"); await expect(page.locator(".aik-ask")).toContainText("Tudo fica neste computador"); await say("oi daí"); await expect(page.locator(".talk2-wait")).toContainText("Abrindo o modelo neste computador"); await answered(5); await expect(page.locator(".aik-ask")).toHaveCount(0);
});
test("quem tinha chave do serviço que saiu: a chave é apagada ao abrir, e o aviso aparece até “Entendi”", async () => {
  await new AiKeys(path.join(dir, "chaves-ia"), seal).keep("openrouter", "chave-antiga-1234567890"); await server.close(); await start(); await page.goto(`${server.url}/#/configuracoes/ias`);
  const notice = page.locator(".aik-left").first(); await expect(notice).toContainText("O OpenRouter saiu do Primorion"); expect(readdirSync(path.join(dir, "chaves-ia")).filter(f => /openrouter/.test(f))).toEqual([]); await notice.scrollIntoViewIfNeeded(); await photos("15-saiu");
  await notice.getByRole("button", { name: "Entendi" }).click(); await page.reload(); await page.getByRole("region", { name: "Cota de hoje" }).waitFor(); await expect(page.locator(".aik-left")).toHaveCount(0);
});
test("desconectar pergunta antes, tira a chave e as permissões", async () => {
  await go("configuracoes/ias"); await row("Groq").getByRole("button").click(); await box().getByRole("button", { name: "Desconectar" }).click(); await expect(box()).toContainText("A chave sai deste computador"); await box().getByRole("button", { name: "Desconectar" }).click(); await expect(row("Groq")).toContainText("Sem chave"); expect(readdirSync(path.join(dir, "chaves-ia")).filter(f => /groq/.test(f))).toEqual([]);
});
test("cabe em telas estreitas, sem rolar para o lado", async () => { for (const width of [1240, 900, 640]) { await page.setViewportSize({ width, height: 768 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0); } });
