/** Configurações, Conexões, as a person uses it. The files of the other programs are in an invented home: nothing of this computer is touched. */
import { expect, test } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startServer } from "../../src/api/server.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

test("conexões: mostra antes o que escreve, guarda cópia, liga e desliga com um clique, mostra o que foi pedido e desfaz", async ({ browser }) => {
  test.setTimeout(240_000);
  const root = mkdtempSync(path.join(tmpdir(), "conexoes-telas-")), home = path.join(root, "casa"), app = path.join(home, "AppData", "Claude", "claude_desktop_config.json");
  mkdirSync(path.dirname(app), { recursive: true }); mkdirSync(path.join(root, "projetos"));
  const before = '{\n  "mcpServers": { "figma": { "command": "npx", "args": ["-y", "figma-mcp"] } },\n  "preferences": { "tema": "escuro" }\n}\n'; writeFileSync(app, before);
  Object.assign(process.env, { HOME: home, USERPROFILE: home, APPDATA: path.join(home, "AppData"), CODEX_HOME: path.join(home, ".codex") });
  const server = await startServer({ port: 0, keyInPage: true, databasePath: path.join(root, "AgentHarness", "dados", "x.sqlite"), real: new RealExecutor({ evidencePath: path.join(root, "nenhuma.json"), workspacesPath: path.join(root, "AgentHarness", "workspaces"), claude: () => null, codex: () => null }) });
  const post = (route: string, body: object, key = server.token) => fetch(server.url + route, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, value: await r.json() as any }));
  await post("/api/settings", { projectsRoot: path.join(root, "projetos"), seen: "9.9.9" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }), broken: string[] = [], bodies: string[] = [];
  page.on("pageerror", e => broken.push(e.message)); page.on("response", r => { if (r.url().includes("/api/mcp")) void r.text().then(t => bodies.push(t), () => {}); });
  const shot = async (name: string) => { if (!process.env.HARNESS_FOTOS) return; mkdirSync(process.env.HARNESS_FOTOS, { recursive: true });
    for (const theme of ["light", "dark"]) for (const [w, h] of [[1366, 768], [1920, 1080]] as const) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${w}: nothing wider than the window`).toBe(true);
      await page.screenshot({ path: path.join(process.env.HARNESS_FOTOS!, `con-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png`) }); }
    await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; }); };
  const box = page.getByRole("dialog");
  try {
    await page.goto(`${server.url}/#/configuracoes/conexoes`);
    await expect(page.getByRole("heading", { name: "Conexões", level: 2 })).toBeVisible();
    await page.getByRole("button", { name: "Entendi" }).click({ timeout: 5000 }).catch(() => {});
    await expect(page.getByLabel("Caminho").or(page.locator("header")).first()).toContainText("Conexões");
    await expect(page.getByText("Nenhuma IA conectada")).toBeVisible(); await expect(page.getByText("Nada foi pedido ainda")).toBeVisible();
    await shot("vazio");
    // Claude: the file and the entry are shown before anything is written.
    await page.getByRole("button", { name: "Conectar: Claude Code (terminal)" }).click(); await expect(box).toContainText(path.join(home, ".claude.json")); await expect(box).toContainText("será criado"); await box.getByRole("button", { name: "Cancelar" }).click();
    const line = page.locator("[data-client=claude-app]"), terminal = page.locator("[data-client=claude-code]"); await expect(line).toContainText("Não conectado"); await line.getByRole("button", { name: /^Conectar/ }).click();
    await expect(box).toContainText(app); await expect(box.getByLabel("O que será escrito")).toContainText('"primorion"'); await expect(box.getByLabel("O que será escrito")).toContainText("pmcp_0000000000_••••");
    await expect(box).toContainText("uma cópia dele, como está agora, fica guardada ao lado");
    expect(readFileSync(app, "utf8"), "nothing was written yet").toBe(before);
    await shot("claude-antes");
    await box.getByRole("button", { name: "Escrever e conectar" }).click();
    await expect(box).toContainText("Pronto deste lado."); await expect(box).toContainText("Claude do terminal (Claude Code) é outro programa"); await expect(box).toContainText(`${app}.antes-do-primorion`);
    await shot("claude-depois");
    const written = JSON.parse(readFileSync(app, "utf8")), claudeKey = written.mcpServers.primorion.env.PRIMORION_CHAVE as string;
    expect(readFileSync(`${app}.antes-do-primorion`, "utf8")).toBe(before);
    expect([written.mcpServers.figma, written.preferences]).toEqual([JSON.parse(before).mcpServers.figma, { tema: "escuro" }]);
    expect(bodies.join("")).not.toContain(claudeKey.split("_")[2]);
    await box.getByRole("button", { name: "Entendi" }).click(); await expect(box).toHaveCount(0);
    await expect(page.locator(".con-one")).toHaveCount(1);
    // The line says what is missing. When the Claude opens and finds the Primorion, it says so by itself, and the other stays as it was.
    await expect(line).toContainText("Falta abrir de novo"); await expect(line.getByRole("button", { name: /^Desconectar/ })).toBeVisible(); await expect(terminal).toContainText("Não conectado"); await shot("falta-abrir");
    expect((await post("/api/mcp/call", { tool: "ola" }, claudeKey)).status).toBe(200); await page.evaluate(() => dispatchEvent(new Event("focus"))); await expect(line.locator(".badge")).toHaveText("Conectado"); await expect(page.getByText("Nada foi pedido ainda")).toBeVisible(); await shot("conectado");
    // Another AI: the text to copy, with the key, shown once.
    await page.getByRole("button", { name: "Outra IA", exact: true }).click(); await expect(box).toContainText("Nada é escrito em nenhum arquivo");
    await box.getByRole("button", { name: "Criar a chave e mostrar o texto" }).click();
    await expect(box).toContainText("aparece só agora"); await expect(box.locator(".con-text")).toHaveCount(5);
    await shot("outra");
    const otherKey = JSON.parse(await box.locator(".con-text pre").first().innerText()).mcpServers.primorion.env.PRIMORION_CHAVE as string;
    await box.getByRole("button", { name: "Já copiei" }).click();
    // What the AIs ask shows in the record.
    const ask = (tool: string, input: object, key = claudeKey) => post("/api/mcp/call", { tool, input }, key);
    const project = JSON.parse((await ask("criar_projeto", { nome: "Agenda do salão", descricao: "Horários e clientes." })).value.text);
    await ask("criar_pedido", { projeto: project.id, titulo: "Cadastro de clientes", objetivo: "Cadastrar e listar clientes.", ensaio: true });
    await ask("acompanhar", { pedido: "R-001" }, otherKey); await ask("comecar", { pedido: "R-001" });
    await page.getByRole("button", { name: "Atualizar" }).click();
    const log = page.locator(".con-log");
    await expect(log).toContainText("Criou um projeto"); await expect(log).toContainText("Criou um pedido"); await expect(log).toContainText("Pediu para começar um pedido"); await expect(log).toContainText("Recusado"); await expect(log).toContainText("Começar e responder estão desligados");
    await shot("conectadas");
    await page.locator(".con-log").scrollIntoViewIfNeeded(); await shot("pedidos");
    // The second level asks before, and says what it costs.
    const claude = page.locator(".con-one").filter({ hasText: "Claude (aplicativo)" });
    await claude.getByLabel("Claude (aplicativo) pode começar e responder").click();
    await expect(box).toContainText("gastar o seu plano"); await shot("comecar");
    await box.getByRole("button", { name: "Ligar", exact: true }).click(); await expect(box).toHaveCount(0);
    await expect(claude.getByLabel("Claude (aplicativo) pode começar e responder")).toBeChecked();
    expect((await ask("comecar", { pedido: "R-001" })).value.isError).toBe(false);
    // Projects of this connection, and the limit.
    await claude.getByRole("button", { name: "Qualquer projeto" }).click(); await expect(claude.getByLabel(/^Qualquer projeto/)).toBeChecked(); await shot("escolher"); await claude.getByLabel("Agenda do salão").check(); await expect(claude.getByRole("button", { name: "Só Agenda do salão" })).toBeVisible(); await expect(claude.getByLabel(/^Qualquer projeto/)).not.toBeChecked(); await claude.getByLabel(/^Qualquer projeto/).check(); await expect(claude.getByRole("button", { name: "Qualquer projeto" })).toBeVisible(); await claude.getByLabel("Agenda do salão").check(); await expect(claude.getByRole("button", { name: "Só Agenda do salão" })).toBeVisible();
    await claude.getByLabel("Limite por hora").selectOption("5"); await expect(page.getByText("Limite salvo.")).toBeVisible();
    await shot("escolhendo");
    // Off with one click.
    await claude.getByLabel("Conexão Claude (aplicativo)").click(); await expect(claude).toContainText("Desligada");
    expect((await ask("projetos", {})).status).toBe(403);
    await claude.getByLabel("Conexão Claude (aplicativo)").click(); await expect(claude).toContainText("Ligada");
    expect((await ask("projetos", {})).status).toBe(200);
    // Undone: only the part of the Primorion leaves the file.
    await claude.getByRole("button", { name: "Desconectar" }).click(); await expect(box).toContainText(app); await shot("desconectar");
    await box.getByRole("button", { name: "Desconectar" }).click(); await expect(box).toHaveCount(0);
    await expect(page.locator(".con-one")).toHaveCount(1);
    expect(JSON.parse(readFileSync(app, "utf8"))).toEqual(JSON.parse(before));
    expect((await ask("projetos", {})).status).toBe(401);
    await expect(log).toContainText("Conexão removida");
    // Keyboard: the box closes with Esc and the focus goes back to the button.
    await page.getByRole("button", { name: "Conectar: Codex" }).focus(); await page.keyboard.press("Enter"); await expect(box).toContainText("config.toml"); await shot("codex-antes");
    await page.keyboard.press("Escape"); await expect(box).toHaveCount(0); await expect(page.getByRole("button", { name: "Conectar: Codex" })).toBeFocused();
    expect(existsSync(path.join(home, ".codex", "config.toml"))).toBe(false);
    expect(broken).toEqual([]);
  } finally { await page.close(); await server.close(); }
});
