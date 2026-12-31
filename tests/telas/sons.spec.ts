/** The sounds, as a person uses them: the choices in Configurações, and one page, only one, that plays when there is no program to do it. */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { fakeAi, json, pieces, seal } from "../../src/chat/fake-ai.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

test.use({ actionTimeout: 10_000 }); test.describe.configure({ mode: "serial" });
const dir = mkdtempSync(path.join(tmpdir(), "harness-sons-")), errors: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>, fake: Awaited<ReturnType<typeof fakeAi>>, page: Page, other: Page;
const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }), v = await r.json() as any; if (!r.ok) throw new Error(v.error); return v; };
const photos = async (name: string) => {
  if (!process.env.HARNESS_FOTOS) return;
  for (const [w, h] of [[1366, 768], [1920, 1080]] as const) for (const theme of ["light", "dark"]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/sons-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png` }); }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
};
/** What each page really sent to the speaker: how long and how strong. */
const heard = (on: Page) => on.evaluate(() => (window as any).toques as { long: number; loud: number }[]), front = (yes: boolean) => Promise.all([page, other].map(p => p.evaluate(on => { (window as any).naFrente = on; dispatchEvent(new Event(on ? "focus" : "blur")); }, yes)));
const settings = async () => (await send("state")).settings, talk = async (text: string) => { await send("chats", { text, ai: "groq" }); };
test.beforeAll(async ({ browser }) => {
  fake = await fakeAi(async (a, res) => a.path.endsWith("/models") ? json(res, 200, { data: [{ id: "openai/gpt-oss-120b" }] }) : (await new Promise(r => setTimeout(r, a.body.messages.length === 1 ? 0 : 700)), pieces(res, a.body.messages.length === 1 ? "pronto" : JSON.stringify({ texto: "Está certo.", perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } }))));
  server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(dir, "a.sqlite"), real: new RealExecutor({ evidencePath: path.join(dir, "nada.json"), workspacesPath: path.join(dir, "trabalho"), claude: () => null, codex: () => null }), ais: { seal, list: fake.list, ollama: fake.url } });
  const { version } = await send("state"); await send("settings", { seen: version, read: version, setup: "feita", season: "off", motion: "off", theme: "light" }); await send("ais/keyed/groq", { key: "gsk_ChaveDeTeste1234567890abcdef" });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await context.addInitScript(() => { const w = window as any; w.toques = []; w.naFrente = true; document.hasFocus = () => w.naFrente; const start = AudioBufferSourceNode.prototype.start, connect = AudioNode.prototype.connect; let gain: GainNode | undefined;
    AudioNode.prototype.connect = function (this: AudioNode, to: any, ...rest: any[]) { if (to instanceof GainNode) gain = to; return (connect as any).call(this, to, ...rest); }; AudioBufferSourceNode.prototype.start = function () { w.toques.push({ long: this.buffer!.duration, loud: gain!.gain.value }); start.call(this); }; });
  page = await context.newPage(); other = await context.newPage(); for (const p of [page, other]) { p.on("pageerror", e => errors.push(e.message)); p.on("console", m => { if (m.type() === "error") errors.push(m.text()); }); await p.goto(`${server.url}/#/configuracoes/sons`); await p.getByRole("heading", { name: "Sons" }).first().waitFor(); }
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page?.close(); await other?.close(); await server?.close(); await fake?.close(); });

test("as escolhas: já vem ligado no volume médio, cada som se ouve e se desliga, e fica guardado", async () => {
  const on = (name: string) => page.getByRole("checkbox", { name, exact: true }), hear = (name: string) => page.getByRole("button", { name: `Ouvir: ${name}` });
  await expect(on("Tocar sons")).toBeChecked(); for (const name of ["Terminou", "Precisa de você", "Algo falhou"]) await expect(on(`Som: ${name}`)).toBeChecked(); await expect(page.getByRole("button", { name: "Médio" })).toHaveAttribute("aria-pressed", "true"); await expect(on("Não tocar enquanto o Primorion estiver na frente")).not.toBeChecked(); await photos("ligado");
  for (const name of ["Terminou", "Precisa de você", "Algo falhou"]) await hear(name).click(); await expect.poll(async () => (await heard(page)).length).toBe(3); const all = await heard(page); expect(new Set(all.map(h => h.long.toFixed(3))).size).toBe(3); expect(all.every(h => h.long < 1 && Math.abs(h.loud - .6) < .01)).toBe(true);
  await page.getByRole("button", { name: "Baixo" }).click(); await expect(page.getByRole("button", { name: "Baixo" })).toHaveAttribute("aria-pressed", "true"); await hear("Terminou").click(); await expect.poll(async () => (await heard(page)).at(-1)!.loud).toBeCloseTo(.3);
  await on("Som: Algo falhou").click(); await expect.poll(async () => (await settings()).soundsOff).toBe("falhou"); await on("Tocar sons").click(); await expect(on("Som: Terminou")).toBeDisabled(); await expect(hear("Terminou")).toBeEnabled(); await photos("desligado");
  await on("Tocar sons").click(); await on("Som: Algo falhou").click(); await expect.poll(async () => { const s = await settings(); return [s.sounds, s.soundsOff]; }).toEqual(["on", ""]); await page.reload(); await expect(page.getByRole("button", { name: "Baixo" })).toHaveAttribute("aria-pressed", "true");
});
test("duas telas abertas: uma só toca, uma vez, e só com a pessoa em outro programa", async () => {
  await front(true); await page.waitForTimeout(5500); const count = async () => (await heard(page)).length + (await heard(other)).length, before = await count();
  await talk("estou olhando"); await page.waitForTimeout(8000); expect(await count(), "quem está na frente já viu a resposta").toBe(before);
  await front(false); await talk("fui para outro programa"); await expect.poll(count, { timeout: 20_000 }).toBe(before + 1); await page.waitForTimeout(6000); expect(await count()).toBe(before + 1);
  // Opened again, what already happened stays quiet.
  await page.reload(); await page.getByRole("heading", { name: "Sons" }).first().waitFor(); await page.waitForTimeout(5500); expect(await heard(page)).toEqual([]);
});
test("antes do primeiro clique o navegador recusa: nada quebra, e o som não sai atrasado", async () => {
  await page.addInitScript(() => { const w = window as any; w.AudioContext = class { state = "suspended"; closed = 0; resume() { return new Promise(() => {}); } close() { w.fechados = (w.fechados ?? 0) + 1; return Promise.resolve(); } }; });
  await page.reload(); await page.getByRole("button", { name: "Ouvir: Terminou" }).click(); await expect(page.getByRole("alert")).toContainText("O navegador não deixou tocar"); expect(await page.evaluate(() => (window as any).fechados)).toBe(1); await page.getByRole("button", { name: "Dispensar" }).click();
});
