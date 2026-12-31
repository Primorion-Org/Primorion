/** "Ligar um banco", as a person uses it: in Configurações, Conexões, and then in the conversation. The DBFlux and the safe are of pretend, in an invented home. */
import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { startServer } from "../../src/api/server.ts";
import { Bancos } from "../../src/bancos/bancos.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

const PASSWORD = "S3nha-da-Tela#77", FAKE = fileURLToPath(new URL("../../src/bancos/dbflux-de-mentira.ts", import.meta.url));
const files = (folder: string): string[] => readdirSync(folder).flatMap(name => { const full = path.join(folder, name); return statSync(full).isDirectory() ? files(full) : [full]; });

test("bancos: diz antes para onde vai o que a IA lê, liga com um botão, mostra o que mudou e conserta, esconde dado pessoal, registra e desliga", async ({ browser }) => {
  test.setTimeout(240_000);
  const root = mkdtempSync(path.join(tmpdir(), "bancos-telas-")), home = path.join(root, "casa"), data = path.join(root, "AgentHarness", "dados"), db = path.join(home, "dados", "dbflux", "dbflux.db");
  mkdirSync(home, { recursive: true }); mkdirSync(data, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, XDG_DATA_HOME: path.join(home, "dados"), APPDATA: path.join(home, "dados"), USERPROFILE: home } as NodeJS.ProcessEnv;
  const safe = new Map<string, string>(); let proven: boolean | null = null;
  const bancos = new Bancos({ folder: data, env, places: () => ({ exe: process.execPath, pre: ["--disable-warning=ExperimentalWarning", FAKE], db }), vault: { keep: async (id, p) => { safe.set(id, p); }, forget: async id => { safe.delete(id); } } });
  bancos.gate = { prover: async () => { proven = true; return { ok: true, why: "" }; }, ready: () => ({ ai: "Claude Code", proven, why: "" }) };
  const server = await startServer({ port: 0, keyInPage: true, bancos, databasePath: path.join(data, "x.sqlite"), real: new RealExecutor({ evidencePath: path.join(root, "nenhuma.json"), workspacesPath: path.join(root, "AgentHarness", "workspaces"), claude: () => null, codex: () => null }) });
  await fetch(`${server.url}/api/settings`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ seen: "9.9.9" }) });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }), broken: string[] = [], bodies: string[] = [];
  page.on("pageerror", e => broken.push(e.message)); page.on("response", r => { if (r.url().includes("/api/")) void r.text().then(t => bodies.push(t), () => {}); });
  const shot = async (name: string) => { if (!process.env.HARNESS_FOTOS) return; mkdirSync(process.env.HARNESS_FOTOS, { recursive: true });
    for (const theme of ["light", "dark"]) for (const [w, h] of [[1366, 768], [1920, 1080]] as const) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(350);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${w}: nothing wider than the window`).toBe(true);
      await page.screenshot({ path: path.join(process.env.HARNESS_FOTOS!, `bnc-${name}-${w}-${theme === "light" ? "claro" : "escuro"}.png`) }); }
    await page.setViewportSize({ width: 1366, height: 768 }); await page.evaluate(() => { document.documentElement.dataset.theme = "light"; }); };
  const box = page.getByRole("dialog"), card = page.locator("section.card", { hasText: "Bancos de dados" }).first();
  try {
    await page.goto(`${server.url}/#/configuracoes/conexoes`);
    await page.getByRole("button", { name: "Entendi" }).click({ timeout: 5000 }).catch(() => {});
    await expect(card.getByText("Nenhum banco ligado")).toBeVisible();
    await shot("vazio");
    await card.getByRole("button", { name: "Ligar um banco" }).click();
    // Before anything is connected: where what the AI reads goes, what the button does, and what is left out.
    await expect(box).toContainText("O que a IA ler deste banco vai para a Anthropic"); await expect(box).toContainText("SQL Server: ainda não");
    await expect(box).toContainText("somente leitura"); await expect(box).toContainText("gravar é recusado"); await expect(box).toContainText("faz uma pergunta de teste ao Claude Code, uma vez");
    const go = box.getByRole("button", { name: "Ligar e testar" });
    await expect(go).toBeDisabled(); await expect(box).toContainText("Falta: o endereço, o nome do banco de dados, o usuário e a senha.");
    await shot("caixa");
    await box.locator("summary").click(); await expect(box).toContainText("Ainda mais seguro, se você quiser"); await expect(box).toContainText("não são reconhecidos e seguem para a IA");
    await shot("caixa-aberta");
    await box.getByLabel("Endereço do servidor").fill("banco.exemplo.test"); await box.getByLabel("Banco de dados").fill("loja"); await box.getByLabel("Usuário").fill("leitor"); await box.getByLabel("Senha").fill(PASSWORD); await box.getByLabel(/Nome para você/).fill("Loja");
    expect(await box.getByLabel("Senha").getAttribute("type")).toBe("password");
    await shot("caixa-cheia");
    await go.click();
    await expect(box).toContainText("“Loja” está ligado."); await expect(box).toContainText("viu 2 tabelas e conferiu que gravar é recusado");
    expect(proven, "the proof ran before the first connection").toBe(true); expect(safe.size).toBe(1); expect([...safe.values()][0]).toBe(PASSWORD);
    await shot("pronto");
    await box.getByRole("button", { name: "Entendi" }).click();
    const one = card.locator(".bnc-one");
    await expect(one).toContainText("Pronto, só leitura"); await expect(one).toContainText("banco.exemplo.test:5432, banco loja, usuário leitor"); await expect(one).toContainText("Gravar foi recusado");
    const id = bancos.state().connections[0]!.id;

    // An AI of a conversation asks things through the bridge: the record shows what was asked, and not what was read.
    bancos.choose("c-tela", id);
    const bridge = bancos.bridgeOf("c-tela")!, child = spawn(bridge.command, [...bridge.args], { env: { ...env, PRIMORION_DBFLUX: process.execPath, PRIMORION_DBFLUX_ANTES: FAKE }, stdio: ["pipe", "pipe", "ignore"] });
    const lines = ["initialize", ["list_tables", {}], ["select_data", { table: "clientes", columns: ["id", "nome", "email"], where: { cidade: "Santos" } }], ["insert_record", { table: "clientes", records: [{ id: 9 }] }], ["count_records", { table: "clientes", where: { cpf: "111" } }]] as const;
    lines.forEach((l, i) => child.stdin.write(`${JSON.stringify(l === "initialize" ? { jsonrpc: "2.0", id: i, method: "initialize", params: {} } : { jsonrpc: "2.0", id: i, method: "tools/call", params: { name: l[0], arguments: l[1] } })}\n`));
    let out = ""; child.stdout.on("data", d => { out += d; }); child.stdin.end(); await new Promise(done => child.on("close", done));
    expect(out).toContain("(escondido)"); expect(out).not.toContain("azul@exemplo.test");
    await page.reload();
    const log = page.locator("section.card", { hasText: "O que foi consultado nos bancos" });
    await expect(log).toContainText("Leu linhas de “clientes” (colunas id, nome, email; filtrando por cidade)"); await expect(log).toContainText("com dado pessoal escondido em email");
    await expect(log).toContainText("Tentou usar “insert_record”"); await expect(log).toContainText("não existe nesta ligação"); await expect(log).toContainText("parece dado pessoal");
    await expect(log).not.toContainText("Santos"); await expect(log).not.toContainText("Cliente Azul");
    await log.scrollIntoViewIfNeeded(); await shot("registro");

    // Another program of the computer loosens the lock: said at once, with the button that fixes it.
    const edit = new DatabaseSync(db); edit.exec(`UPDATE cfg_connection_profiles SET read_only = 0 WHERE id = '${id}'`); edit.close();
    await page.reload(); await page.evaluate(() => scrollTo(0, 0));
    await expect(one).toContainText("Parado: mudou no DBFlux"); await expect(one).toContainText("Alguém tirou o “somente leitura” desta conexão no DBFlux."); await expect(one).toContainText("Nenhuma IA lê este banco agora.");
    await shot("mudou");
    await one.getByRole("button", { name: "Consertar" }).click();
    await expect(one).toContainText("Pronto, só leitura");
    // Showing personal data is a choice of the person, with the consequence said first.
    await one.getByLabel("Esconder dados pessoais de Loja").click();
    await expect(box).toContainText("Tudo o que ela ler vai para a Anthropic."); await shot("mostrar");
    await box.getByRole("button", { name: "Manter escondido" }).click(); await expect(one.getByLabel("Esconder dados pessoais de Loja")).toBeChecked();
    await one.getByRole("button", { name: "Testar" }).click(); await expect(page.getByText("Teste feito.")).toBeVisible();

    // In the conversation: the database is chosen beside who answers.
    await page.goto(`${server.url}/#/conversas`);
    const picker = page.getByLabel("Banco");
    await expect(picker).toBeVisible(); await picker.selectOption({ label: "Loja (PostgreSQL)" });
    await expect(page.getByText("Só o Claude Code consulta o banco.")).toBeVisible();
    await shot("conversa");
    expect(bancos.forChat("nova").chosen).toBe(id);
    await picker.selectOption({ label: "Nenhum" }); await expect.poll(() => bancos.forChat("nova").chosen).toBe(null);

    // Disconnecting takes the connection, the permission and the password.
    await page.goto(`${server.url}/#/configuracoes/conexoes`);
    await one.getByRole("button", { name: "Desligar" }).click();
    await expect(box).toContainText("tira a senha do cofre do Windows"); await shot("desligar");
    await box.getByRole("button", { name: "Desligar" }).click();
    await expect(card.getByText("Nenhum banco ligado")).toBeVisible(); expect(safe.size).toBe(0);
    const left = new DatabaseSync(db, { readOnly: true }); expect((left.prepare("SELECT count(*) n FROM cfg_connection_profiles").get() as any).n).toBe(0); expect((left.prepare("SELECT count(*) n FROM cfg_trusted_clients").get() as any).n).toBe(0); left.close();

    // The password: in no answer of the server, in no file, and not left in the page.
    for (const body of bodies) expect(body.includes(PASSWORD), "a senha voltou em uma resposta").toBe(false);
    for (const f of [...files(data), ...files(home)]) expect(readFileSync(f).includes(PASSWORD), `a senha está em ${f}`).toBe(false);
    expect(await page.evaluate(p => document.documentElement.outerHTML.includes(p) || JSON.stringify({ ...localStorage, ...sessionStorage }).includes(p), PASSWORD)).toBe(false);
    expect(broken).toEqual([]);
  } finally { await page.close(); await server.close(); }
});

test("bancos: sem o DBFlux, e quando a prova neste computador não passa, a tela diz e não oferece ligar", async ({ browser }) => {
  const root = mkdtempSync(path.join(tmpdir(), "bancos-telas-")), data = path.join(root, "AgentHarness", "dados"); mkdirSync(data, { recursive: true });
  let exe: string | null = null;
  const bancos = new Bancos({ folder: data, places: () => ({ exe, db: path.join(root, "nao", "dbflux.db") }), vault: { keep: async () => {}, forget: async () => {} } });
  bancos.gate = { prover: async () => ({ ok: false, why: "x" }), ready: () => ({ ai: "Claude Code", proven: false, why: "A ligação do Primorion não chegou ao Claude Code com as travas ligadas." }) };
  const server = await startServer({ port: 0, keyInPage: true, bancos, databasePath: path.join(data, "x.sqlite"), real: new RealExecutor({ evidencePath: path.join(root, "nenhuma.json"), workspacesPath: path.join(root, "AgentHarness", "workspaces"), claude: () => null, codex: () => null }) });
  await fetch(`${server.url}/api/settings`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ seen: "9.9.9" }) });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }), card = page.locator("section.card", { hasText: "Bancos de dados" }).first();
  const shot = async (name: string) => { if (process.env.HARNESS_FOTOS) for (const theme of ["light", "dark"]) { await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme); await page.waitForTimeout(300); await page.screenshot({ path: path.join(process.env.HARNESS_FOTOS, `bnc-${name}-1366-${theme === "light" ? "claro" : "escuro"}.png`) }); } };
  try {
    await page.goto(`${server.url}/#/configuracoes/conexoes`);
    await page.getByRole("button", { name: "Entendi" }).click({ timeout: 5000 }).catch(() => {});
    await expect(card).toContainText("Falta o DBFlux neste computador."); await expect(card.getByRole("button", { name: "Ligar um banco" })).toBeDisabled();
    await shot("sem-dbflux");
    exe = process.execPath; await page.reload();
    await expect(card).toContainText("Neste computador ainda não dá para conversar com um banco."); await expect(card).toContainText("não chegou ao Claude Code com as travas ligadas");
    await expect(card.getByRole("button", { name: "Ligar um banco" })).toBeDisabled();
    await shot("sem-prova");
    // And the conversation offers no database when none is connected.
    await page.goto(`${server.url}/#/conversas`); await expect(page.getByLabel(/Escreva para a IA/)).toBeVisible(); await expect(page.getByLabel("Banco")).toHaveCount(0);
  } finally { await page.close(); await server.close(); }
});
