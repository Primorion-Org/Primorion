/** Connecting an MCP, as a person does it. The seal and the server are of the test: nothing leaves this computer. */
import { expect, test } from "@playwright/test";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { tryMcp } from "../../src/integrations/mcp/connect.ts";

const LINK = "mongodb+srv:" + "//ana:S3nhaForte@cluster.mongodb.net/loja";
test("conectar um MCP: explica, confere o que foi colado, mostra se deu certo e nunca devolve a chave", async ({ browser }) => {
  const seal = { seal: async (t: string) => Buffer.from(t).toString("hex"), open: async (s: string) => Buffer.from(s, "hex").toString() }; let good = false;
  const fake: typeof tryMcp = async (m, g) => { await new Promise(r => setTimeout(r, 500)); return good ? { ok: true, at: Date.now(), server: "MongoDB 3.6", tools: [{ name: "find", about: "Procura documentos" }, { name: "count", about: "Conta documentos" }], problem: null } : { ok: false, at: Date.now(), server: "", tools: [], problem: { what: `O ${m.name} recusou a chave.`, todo: `Copie a chave de novo, inteira${g.secrets["x"] ?? ""}, e veja se ela não venceu.` } }; };
  const server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(mkdtempSync(path.join(tmpdir(), "mcp-telas-")), "x.sqlite"), mcps: { seal, test: fake } });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }), bodies: string[] = [], broken: string[] = [];
  page.on("pageerror", e => broken.push(e.message)); page.on("response", r => { if (r.url().includes("/api/")) void r.text().then(t => bodies.push(t), () => {}); });
  const shot = async (name: string) => { if (!process.env.HARNESS_FOTOS) return; mkdirSync(process.env.HARNESS_FOTOS, { recursive: true }); await page.waitForTimeout(300);
    for (const theme of ["light", "dark"]) for (const [w, h] of [[1366, 768], [390, 844]] as const) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(450); expect(await page.evaluate(() => { const d = document.querySelector("dialog")!; return d.scrollWidth <= d.clientWidth; }), `${name} ${w}`).toBe(true); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/${name}-${theme}-${w}.png` }); } await page.setViewportSize({ width: 1366, height: 768 }); };
  const box = page.getByRole("dialog"), open = async (id: string) => { await page.goto(`${server.url}/#/mcps/conectar-${id}`); await page.reload(); await box.waitFor(); };
  await open("mongodb");
  await expect(box).toContainText("O link de conexão do banco"); await shot("instalar"); await box.getByRole("button", { name: "Instalar", exact: true }).click(); await expect(box).toContainText("As IAs não veem"); await shot("preencher");
  const link = box.getByLabel("Link de conexão"); await expect(link).toHaveAttribute("type", "password");
  await box.getByRole("button", { name: "Conectar e testar" }).click(); await expect(box.getByRole("alert")).toContainText("Preencha");
  await link.fill("mongodb+srv://ana:<password>@c.net"); await expect(box.getByRole("alert")).toContainText("troque pela senha");
  await box.getByRole("button", { name: "Mostrar" }).click(); await expect(link).toHaveAttribute("type", "text"); await shot("faltando");
  await link.fill(LINK); await box.getByRole("button", { name: "Conectar e testar" }).click(); await expect(box.getByRole("status")).toContainText("Conectando");
  await expect(box.getByRole("alert")).toContainText("recusou a chave"); await expect(box).toContainText("O que fazer:"); await shot("falhou");
  await box.getByRole("button", { name: "Mudar os dados" }).click(); await expect(link).toHaveValue(""); await expect(link).toHaveAttribute("placeholder", /Já guardada/);
  good = true; await box.getByRole("button", { name: "Conectar e testar" }).click();
  await expect(box.getByRole("status")).toContainText("abriu e respondeu"); await expect(box).toContainText("os agentes ainda não usam MCPs"); await box.getByText("Ver as ferramentas (2)").click(); await shot("respondeu");
  await box.getByRole("button", { name: "Desinstalar" }).click(); const sure = page.getByRole("dialog", { name: "Desinstalar MongoDB?" }); await expect(sure).toContainText("inclusive a chave, é apagado"); await sure.getByRole("button", { name: "Desinstalar" }).click(); await expect(box).toHaveCount(0);
  await open("mongodb"); await box.getByRole("button", { name: "Instalar", exact: true }).click(); await expect(link).toHaveAttribute("placeholder", /Ex\./);
  await open("postgres"); await expect(box).toContainText("foi abandonado"); await expect(box.getByRole("button", { name: "Conectar e testar" })).toHaveCount(0); await shot("nao-da");
  await open("navegador"); await box.getByRole("button", { name: "Instalar", exact: true }).click(); await box.getByRole("button", { name: "Conectar e testar" }).click(); await expect(box.getByRole("status")).toContainText("Conectado ao Navegador");
  expect(bodies.join("")).not.toContain("S3nha"); expect(broken).toEqual([]);
  await page.close(); await server.close();
});
