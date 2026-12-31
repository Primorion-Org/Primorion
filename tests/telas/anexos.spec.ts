/** Attaching to a conversation, as a person does it: the button, a pasted picture, a dropped file, and what the AI really finds in its folder. */
import { expect, test, type Page } from "@playwright/test";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { fakeAi, json, pieces, seal } from "../../src/chat/fake-ai.ts";
import { codexDigest, programIdentity, PROOFS, RealExecutor, supervisorDigest } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 });
test.describe.configure({ mode: "serial" });
test.skip(process.platform === "win32", "O substituto da IA é um script, que o Windows não abre como programa.");
const dir = mkdtempSync(path.join(tmpdir(), "harness-anexos-")), errors: string[] = [], log = path.join(dir, "chamadas.txt");
let server: Awaited<ReturnType<typeof startServer>>, fake: Awaited<ReturnType<typeof fakeAi>>, page: Page, loja = "";
const CODEX = `#!${process.execPath}
const fs = require("fs"); fs.readFileSync(0, "utf8"); const e = x => console.log(JSON.stringify(x));
e({ type: "thread.started" }); e({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ texto: "Resposta do Codex.", perguntas: [], projeto: "", sugestoes: [], proposta: { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" } }) } }); e({ type: "turn.completed", usage: { input_tokens: 5, output_tokens: 5 } });
`;
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photo = async (name: string) => { if (!process.env.HARNESS_FOTOS) return; for (const theme of ["light", "dark"]) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${theme === "light" ? "claro" : "escuro"}.png` }); } await page.evaluate(() => { document.documentElement.dataset.theme = "light"; }); };
const field = () => page.getByLabel("Escreva para a IA"), feed = () => page.getByRole("log", { name: "Falas da conversa" }), box = () => page.locator(".talk2-box");
const fresh = async () => { await page.evaluate(() => { location.hash = "#/conversas"; }); await page.getByRole("button", { name: "Nova conversa" }).first().click().catch(() => {}); await expect(page.locator(".inicio-day")).toBeVisible(); };
const say = async (text: string) => { await field().fill(text); await page.keyboard.press("Enter"); };
// A request stops because the account left; a conversation is answered, slowly, and tells that it was asked to think little.
const CLAUDE = `#!${process.execPath}
const fs = require("fs"), prompt = fs.readFileSync(0, "utf8"), args = process.argv.slice(2), schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
if (!schema.properties.texto) { console.log(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: "Not logged in · Please run /login" })); process.exit(1); }
fs.appendFileSync(${JSON.stringify(log)}, (args.includes("--effort") ? "leve" : "normal") + "\\n");
const seen = fs.existsSync("_anexos") ? fs.readdirSync("_anexos").map(n => n + " " + fs.statSync("_anexos/" + n).size) : [];
const a = { texto: "Vi " + seen.length + " imagem. " + (/preço 42/.test(prompt) ? "Li o preço 42." : ""), perguntas: [], projeto: "", sugestoes: [], proposta: { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "", primeiro: "", depois: "" } };
console.log(JSON.stringify({ type: "system", subtype: "init" }));
setTimeout(() => console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0, usage: { input_tokens: 900, output_tokens: 80 }, modelUsage: {}, permission_denials: [], structured_output: a })), /devagar/.test(prompt) ? 6000 : 1200);
`;

test.beforeAll(async ({ browser }) => {
  const claude = path.join(dir, "claude"), codex = path.join(dir, "codex"), evidencePath = path.join(dir, "prova.json"); writeFileSync(codex, CODEX); chmodSync(codex, 0o755); mkdirSync(path.join(dir, "loja")); writeFileSync(path.join(dir, "loja", "README.md"), "# Loja da Ana\n"); writeFileSync(log, ""); writeFileSync(claude, CLAUDE); chmodSync(claude, 0o755);
  writeFileSync(evidencePath, JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: supervisorDigest(), claudeVersion: "teste", program: programIdentity(claude), cases: PROOFS.claude.map(name => ({ name, passed: true, detail: "" })) }));
  writeFileSync(path.join(dir, "verificacao-codex.json"), JSON.stringify({ schema: 1, host: hostname(), platform: process.platform, checkedAt: Date.now(), supervisor: codexDigest(), claudeVersion: "codex-cli 0.180.0", program: programIdentity(codex), cases: PROOFS.codex.map(name => ({ name, passed: true, detail: "" })) }));
  // The services by key, imitated: they say how many pictures came, of which type and size.
  fake = await fakeAi((a, res) => { if (a.path.endsWith("/models")) return json(res, 200, { data: [{ id: a.path.startsWith("/groq") ? "openai/gpt-oss-120b" : "gemini-3.5-flash" }] }); const c = a.body.messages.at(-1).content, pics = Array.isArray(c) ? c.filter((x: any) => x.type === "image_url") : []; return pieces(res, a.body.messages.length === 1 ? "pronto" : JSON.stringify({ texto: `Recebi ${pics.length} imagem. ${pics.map((p: any) => p.image_url.url.slice(5, 15)).join()}`, perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } })); });
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath, workspacesPath: path.join(dir, "trabalho"), claude: () => claude, codex: () => codex }), ais: { seal, list: fake.list, ollama: "http://127.0.0.1:1" } });
  for (const [id, key] of [["groq", "gsk_ChaveDeTeste1234567890abcdef"], ["google-ai", "chave-de-teste-1234567890"]]) await send(`ais/keyed/${id}`, { key });
  const { version, agents } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "on", theme: "light" });
  loja = (await send("projects", { name: "Loja da Ana", description: "Loja de roupas", rootPath: path.join(dir, "loja"), workflowId: "implementacao", team: agents.map((a: any) => a.id), allowAgents: true, checks: [], mainKind: "completo", parts: [] })).id;
  page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${server.url}/#/conversas`); await field().waitFor();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await server?.close(); await fake?.close(); });

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M9QDwADggGAyZ7mWQAAAABJRU5ErkJggg==", "base64"), file = (name: string, mimeType: string, buffer: Buffer) => ({ name, mimeType, buffer });
const send_ = () => box().getByRole("button", { name: "Enviar", exact: true });
test("anexar: imagem e texto aparecem na caixa, saem com um clique, vão com a mensagem e a IA encontra", async () => {
  await fresh(); await expect(send_()).toBeDisabled(); await photo("anexos-vazio");
  const shot = await page.screenshot(); await page.getByLabel("Escolher anexos").setInputFiles([file("tela do erro.png", "image/png", shot), file("nota.txt", "text/plain", Buffer.from("preço 42")), file("errada.png", "image/png", PNG)]);
  await expect(box().locator(".cnv-file")).toHaveCount(3); await photo("anexos-na-caixa"); await box().getByRole("button", { name: "Tirar errada.png" }).click(); await expect(box().locator(".cnv-file")).toHaveCount(2);
  await field().fill("o que é isto?"); await send_().click(); await expect(feed()).toContainText("Vi 1 imagem. Li o preço 42.", { timeout: 20_000 }); await expect(box().locator(".cnv-file")).toHaveCount(0);
  const mine = feed().getByRole("article", { name: "Você" }); await expect(mine.locator(".cnv-file")).toHaveCount(2); await expect(mine.locator("img")).toBeVisible(); await photo("anexos-enviados");
  await mine.getByRole("button", { name: "Ver tela do erro.png" }).click(); await expect(page.getByRole("dialog").locator("img")).toBeVisible(); await page.keyboard.press("Escape"); await mine.getByRole("button", { name: "Ver nota.txt" }).click(); await expect(page.getByRole("dialog")).toContainText("preço 42"); await page.keyboard.press("Escape");
});
test("anexar: o que não dá para ler diz por quê, colar uma imagem funciona, e só o anexo já basta para enviar", async () => {
  await fresh(); await page.getByLabel("Escolher anexos").setInputFiles([file("conta.xlsx", "application/vnd.ms-excel", Buffer.from([0x50, 0x4b, 3, 4, 0, 0]))]); await expect(box().getByRole("alert")).toContainText("salve como PDF"); await expect(send_()).toBeDisabled();
  await page.evaluate(b => { const t = new DataTransfer(); t.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], "image.png", { type: "image/png" })); document.querySelector(".talk2-box textarea")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: t, bubbles: true, cancelable: true })); }, PNG.toString("base64"));
  await expect(box().locator(".cnv-pic")).toHaveCount(1); await send_().click(); await expect(feed()).toContainText("Veja este anexo.", { timeout: 20_000 }); await expect(feed()).toContainText("Vi 1 imagem.", { timeout: 20_000 });
  });
test("anexar: a IA que não lê imagem é dita antes, e um clique envia com uma que lê", async () => {
  await fresh(); const who = page.getByLabel("Quem responde"), blind = box().locator(".cnv-blind"), option = (id: string) => who.locator(`option[value="${id}"]`);
  await expect(option("google-ai")).toHaveText("Google AI Studio · lê imagem"); await expect(option("groq")).toHaveText("Groq"); await expect(option("google-ai")).toHaveAttribute("title", "Google AI Studio lê imagem que você anexar");
  await who.selectOption("groq"); await page.getByLabel("Escolher anexos").setInputFiles([file("a.png", "image/png", await page.screenshot())]); await field().fill("veja");
  await expect(blind).toContainText("O modelo openai/gpt-oss-120b (Groq) não lê imagem."); await expect(send_()).toBeDisabled(); await expect(blind.getByRole("button", { name: "Enviar com o Claude Code" })).toBeVisible(); await expect(blind.getByRole("button", { name: /Groq/ })).toHaveCount(0); await photo("anexos-nao-le");
  await page.keyboard.press("Enter"); await expect(field()).toHaveValue("veja"); await expect(who).toHaveValue("groq"); await who.selectOption("google-ai"); await expect(blind).toHaveCount(0); await expect(box().locator(".cnv-goes")).toHaveText("O anexo vai ao Google, com a mensagem."); await photo("anexos-para-quem"); await who.selectOption("groq");
  await blind.getByRole("button", { name: "Enviar com o Google AI Studio" }).click(); await expect(feed()).toContainText("Recebi 1 imagem. image/png;", { timeout: 20_000 }); await expect(who).toHaveValue("google-ai");
  await who.selectOption("claude-code"); await expect(page.locator(".aik-ask")).toContainText("As imagens e os PDFs de antes não vão"); await photo("anexos-trocou"); await field().fill("e aí?"); await send_().click(); await expect(feed()).toContainText("Vi 0 imagem.", { timeout: 20_000 });
});
test("anexar: um PDF só tem as que leem PDF, e a imagem grande vai diminuída sem mudar a original", async () => {
  await fresh(); const who = page.getByLabel("Quem responde"), blind = box().locator(".cnv-blind"); await who.selectOption("google-ai"); await page.getByLabel("Escolher anexos").setInputFiles([file("nota.pdf", "application/pdf", Buffer.from("%PDF-1.7 x"))]);
  await expect(blind).toContainText("O modelo gemini-3.5-flash (Google AI Studio) não lê PDF."); await expect(blind.getByRole("button")).toHaveText(["Enviar com o Claude Code"]); await box().getByRole("button", { name: "Tirar nota.pdf" }).click();
  // Noise does not compress: a picture of some MB.
  const big = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 2400; c.height = 1200; const x = c.getContext("2d")!, d = x.createImageData(2400, 1200); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; x.putImageData(d, 0, 0); return c.toDataURL("image/png").split(",")[1]!; }), "base64"); expect(big.length).toBeGreaterThan(3_000_000);
  await page.getByLabel("Escolher anexos").setInputFiles([file("foto.png", "image/png", big)]); await expect(box().locator(".cnv-goes")).toContainText("Imagem grande vai diminuída, e a original não muda."); await field().fill("e a foto?"); await send_().click();
  await expect(feed()).toContainText("Recebi 1 imagem. image/jpeg", { timeout: 30_000 }); const url = fake.asked.at(-1)!.body.messages.at(-1).content[1].image_url.url as string; expect(url.length * 3 / 4).toBeLessThan(2_600_000); await expect(feed().getByRole("article", { name: "Você" }).locator("img")).toHaveAttribute("src", /^data:image\/png/);
});
test("largura: na tela toda, o Início e a conversa também crescem", async () => {
  await page.setViewportSize({ width: 2560, height: 1080 }); const wide = async () => Math.round((await box().boundingBox())!.width); await fresh(); const part = await wide(); expect(part).toBeLessThan(800);
  await send("settings", { width: "full" }); await page.reload(); await field().waitFor(); await fresh(); expect(await wide()).toBeGreaterThan(1300); await photo("anexos-inicio-toda"); await page.locator(".inicio-side").getByText("o que é isto?").click(); await expect(page.locator(".inicio-day")).toHaveCount(0); expect(await wide()).toBeGreaterThan(1300); await photo("anexos-conversa-toda");
});
