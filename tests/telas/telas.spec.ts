import { expect, test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { folder, opened, published, start } from "./servidor.ts";

test.describe.configure({ mode: "serial" });
let server: Awaited<ReturnType<typeof start>>;
let page: Page;
const problems: string[] = [];
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main").waitFor(); };
test.beforeAll(async ({ browser }) => {
  server = await start();
  page = await browser.newPage();
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
});
test.afterEach(() => { expect(problems.splice(0)).toEqual([]); });
test.afterAll(async () => { await page.close(); await server.close(); });

const MODES: Readonly<Record<string, string>> = { light: "Claro", dark: "Escuro", system: "Igual ao computador" };
const SCREENS = ["", "configuracoes/ferramentas", "painel", "projetos", "execucoes", "workflows", "fluxos", "agentes", "agentes/engenharia", "skills", "mcps", "mcps/conectar-github", "erros", "diagnostico", "configuracoes", "configuracoes/diagnostico", "configuracoes/aparencia", "configuracoes/animacoes", "configuracoes/ias", "configuracoes/backup", "configuracoes/atualizacao", "loja", "loja/temas", "loja/fluxos", "loja/meus-itens", "loja/criar-tema", "loja/com-seguranca", "ajuda", "novidades"];
test("toda tela abre vazia, no computador e no celular, sem texto quebrado", async () => {
  test.setTimeout(600_000);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of SCREENS) {
      await open(route);
      await expect(page.locator("main h1")).toBeVisible();
      expect(await page.locator("main").innerText(), route).not.toMatch(/undefined|NaN|\[object/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route} em ${width}`).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

const tab = (name: string | RegExp) => page.getByRole("tab", { name }).click();
/** What a person sees as "crooked": boxes side by side that start at different heights, empty labels, text outside its box. */
const crooked = () => page.evaluate(() => {
  const found: string[] = [], seen = (e: Element) => (e as HTMLElement).innerText.trim().slice(0, 40), top = (e: Element) => e.getBoundingClientRect();
  const main = document.querySelector("main")!;
  for (const grid of main.querySelectorAll(".grid, .form2, .form3")) {
    const first = [...grid.children].map(c => c.matches(".stack") ? c.firstElementChild ?? c : c).filter(c => top(c).height);
    for (const a of first) for (const b of first) if (a !== b && top(a).left < top(b).left && Math.abs(top(a).top - top(b).top) > 1 && Math.abs(top(a).top - top(b).top) < 60) found.push(`desalinhado: “${seen(a)}” e “${seen(b)}”`);
  }
  for (const badge of main.querySelectorAll(".badge")) if (top(badge).height && !seen(badge)) found.push("selo vazio");
  for (const card of main.querySelectorAll(".card")) for (const e of card.querySelectorAll("*")) if (top(e).width && !e.closest(".scroll, .canvas, .editor, svg, pre, .hidden") && top(e).right > top(card).right + 1) found.push(`sai da caixa: “${seen(e)}”`);
  // Something to click that looks only like text: no frame, no colour behind, no line under it and no picture.
  for (const e of main.querySelectorAll<HTMLElement>("button, a[href]")) {
    const s = getComputedStyle(e); if (!top(e).width || !seen(e) || e.closest("nav, [role=tablist], .seg, .chips, th, .markdown, .doc-body, .code, .canvas, summary, .skip")) continue;
    if (s.backgroundColor === "rgba(0, 0, 0, 0)" && s.backgroundImage === "none" && !parseFloat(s.borderTopWidth) && s.boxShadow === "none" && !s.textDecorationLine.includes("underline") && !e.querySelector("svg, b, i, .mark") && !e.matches(".ghost, .ref, .icon")) found.push(`parece só texto: “${seen(e)}”`);
  }
  const foot = document.querySelector(".mold-foot button > .ico"), item = document.querySelector(".mold-list a > .ico"); if (foot && item && top(foot).width && innerWidth > 760 && Math.abs(top(foot).left - top(item).left) > 1.5) found.push("rodapé do menu fora da coluna");
  return [...new Set(found)];
});
test("nada torto: caixas alinhadas, nenhum selo vazio, nada fora da caixa, nos dois temas", async () => {
  test.setTimeout(900_000);
  const wrong: string[] = [];
  for (const theme of ["dark", "light"]) {
    await fetch(`${server.url}/api/settings`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ projectsRoot: "", theme, density: "comfortable" }) });
    for (const width of [1440, 1100, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of SCREENS) {
        await open(route);
        if (route.endsWith("diagnostico")) await expect(page.getByText("Verificando")).toHaveCount(0, { timeout: 20_000 });
        wrong.push(...(await crooked()).map(w => `${route || "inicio"} em ${width}: ${w}`));
      }
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("dois projetos: arquivar um não mexe no outro, e ele volta igual", async () => {
  for (const name of ["Alfa", "Beta"]) {
    await open("projetos/pasta");
    const dialog = page.getByRole("dialog"); await dialog.getByRole("button", { name: "Colar um caminho" }).click(); await dialog.getByLabel("Caminho da pasta").fill(folder(name.toLowerCase())); await dialog.getByRole("button", { name: "Ir", exact: true }).click(); await dialog.getByRole("button", { name: "Usar esta pasta" }).click(); await expect(dialog.getByText("A pasta está vazia")).toBeVisible();
    await dialog.getByLabel("Nome", { exact: true }).fill(name);
    await dialog.getByLabel("O que é", { exact: true }).fill(`Projeto ${name}`);
    await dialog.getByLabel(/^Permitir que as IAs/).uncheck(); await dialog.getByRole("button", { name: "Adicionar projeto" }).click();
    await expect(dialog).toHaveCount(0);
  }
  const ask = page.getByLabel("Escreva para a IA");
  await tab("Configurar");
  await page.getByRole("button", { name: "Arquivar projeto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
  await tab("Resumo");
  await expect(ask).toBeEnabled();
  await tab("Configurar");
  await page.getByRole("button", { name: "Arquivar projeto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Arquivar" }).click();
  await expect(page.getByRole("button", { name: "Reativar projeto" })).toBeVisible();
  await tab("Resumo");
  await expect(page.getByText("Este projeto está arquivado.")).toBeVisible();
  await expect(ask).toHaveCount(0);
  await open("projetos");
  const main = page.locator("main");
  await expect(main.getByText("Alfa", { exact: true })).toBeVisible();
  await expect(main.getByText("Beta", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Arquivados" }).click();
  await main.getByText("Beta", { exact: true }).click();
  await tab("Configurar");
  await page.getByRole("button", { name: "Reativar projeto" }).click();
  await expect(page.getByRole("button", { name: "Arquivar projeto" })).toBeVisible();
  await tab("Resumo");
  await expect(ask).toBeEnabled();
  await open("projetos");
  for (const name of ["Alfa", "Beta"]) await expect(main.getByText(name, { exact: true })).toBeVisible();
});

test("configurações valem na hora e continuam depois de recarregar; uma não muda a outra", async () => {
  await open("configuracoes/aparencia");
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const other = await theme() === "dark" ? "light" : "dark";
  const mode = (value: string) => page.getByRole("group", { name: "Claro ou escuro" }).getByRole("radio", { name: MODES[value]! });
  const space = page.getByRole("radiogroup", { name: "Espaço entre as coisas" }).locator("label:has(input:checked) b"), density = (await space.textContent())!;
  await mode(other).click();
  await expect.poll(theme).toBe(other);
  await page.reload();
  await expect.poll(theme).toBe(other);
  await expect(space).toHaveText(density);
  // The theme of the computer, also when it changes with the screen open.
  await mode("system").click();
  for (const scheme of ["dark", "light", "dark"] as const) { await page.emulateMedia({ colorScheme: scheme }); await expect.poll(theme).toBe(scheme); }
  await page.reload();
  await expect.poll(theme).toBe("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await mode(other).click();
  await open("configuracoes/geral");
  await page.getByRole("button", { name: "Procurar" }).click();
  await page.getByRole("button", { name: "Abrir a janela do computador" }).click();
  await expect(page.getByLabel("Pasta onde ficam os seus projetos")).toHaveValue(folder("beta"));
  await page.reload();
  await expect(page.getByLabel("Pasta onde ficam os seus projetos")).toHaveValue(folder("beta"));
  await expect.poll(theme).toBe(other);
  await open("configuracoes/ias");
  await page.getByRole("button", { name: "Ativar", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: /^Ativar o/ })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
});

test("parar tudo: desistir não para nada; parar avisa em toda tela, continua depois de recarregar e volta", async () => {
  // The button only exists while something works. The answer of the program says that one run does.
  const api = (route: string, body?: object) => fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" } }).then(r => r.json() as any);
  const { projects } = await api("state"), run = { id: "EX-9", projectId: projects[0].id, title: "Trabalhando", state: "RUNNING", nodeName: "Plano", working: true, version: 1, createdAt: Date.now() };
  await page.route("**/api/state", async route => { const response = await route.fetch(), state = await response.json(); await route.fulfill({ response, json: { ...state, runs: state.settings.paused ? state.runs : [run, ...state.runs] } }); });
  await open("projetos");
  await expect(page.getByRole("button", { name: "Parar os agentes" })).toBeVisible();
  const stop = page.getByRole("banner").getByRole("button", { name: "Parar os agentes" }), dialog = page.getByRole("dialog");
  await stop.click();
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByText("Tudo está parado.")).toHaveCount(0);
  await stop.click();
  await dialog.getByRole("button", { name: "Parar os agentes" }).click();
  await expect(page.getByText("Tudo está parado.")).toBeVisible();
  await expect(stop).toHaveCount(0);
  await open("ajuda");
  await expect(page.getByText("Tudo está parado.")).toBeVisible();
  await open("diagnostico");
  for (const name of ["Procurar versões novas", "Procurar neste computador"]) { const button = page.getByRole("button", { name }); if (await button.count()) await expect(button).toBeDisabled(); }
  await page.getByRole("button", { name: "Voltar a trabalhar" }).click();
  await expect(stop).toBeVisible();
  await page.unroute("**/api/state");
});

test("duas abas: a que ficou aberta com escolhas antigas não desfaz as da outra", async () => {
  const get = async () => (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).settings;
  const post = (route: string, body: object) => fetch(`${server.url}/api/${route}`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  await open("configuracoes/ias");
  const use = (name: string) => page.getByLabel(`Onde usar ${name}`);
  // Before the activation there is one button, and no switch that would mean nothing yet.
  await expect(page.getByRole("button", { name: "Ativar", exact: true })).toHaveCount(1);
  await expect(use("Codex")).toHaveCount(0);
  const density = (await get()).density === "compact" ? "comfortable" : "compact";
  // This tab stops hearing about changes, as one left behind: what it shows is old when it saves.
  const old = JSON.stringify(await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json());
  await page.route("**/api/state", route => route.fulfill({ contentType: "application/json", body: old }));
  await post("settings", { density });
  await post("preferences", { ai: "codex", off: true });
  await page.evaluate(() => { location.hash = "#/configuracoes/aparencia"; });
  await page.getByRole("group", { name: "Claro ou escuro" }).getByRole("radio", { name: MODES[(await get()).theme === "dark" ? "light" : "dark"]! }).click();
  await expect(page.getByText("Escolha salva.")).toBeVisible();
  await post("preferences", { ai: "claude-code", off: true });
  await expect.poll(async () => { const s = await get(); return [s.density, s.off.split(",").sort().join(",")]; }).toEqual([density, "claude-code,codex"]);
  await page.unroute("**/api/state");
  for (const ai of ["codex", "claude-code"]) await post("preferences", { ai, off: false });
  await page.reload();
});

test("abrir em: cada botão abre a pasta do projeto certo, e a falta do VS Code é explicada", async () => {
  await open("projetos");
  await page.locator("main").getByText("Beta", { exact: true }).click();
  await page.getByRole("button", { name: "Terminal", exact: true }).click();
  await expect(page.getByText("Abrindo: Terminal.")).toBeVisible();
  await page.getByRole("button", { name: "Pasta", exact: true }).click();
  await expect(page.getByText("Abrindo: Pasta.")).toBeVisible();
  await page.getByRole("button", { name: "VS Code", exact: true }).click();
  await expect(page.getByText(/Não encontrei o VS Code/)).toBeVisible();
  await page.getByRole("button", { name: "Workspace do VS Code" }).click();
  await expect.poll(() => opened.length).toBe(4);
  await expect.poll(() => problems.length).toBe(2);
  expect(opened.slice(0, 3)).toEqual([["terminal", "beta"], ["folder", "beta"], ["editor", "beta"]]);
  expect(opened[3]![0]).toBe("editor");
  expect(opened[3]![1]).toMatch(/beta\.code-workspace$/i);
  expect(problems.splice(0).every(p => p.includes("409"))).toBe(true);
});

test("o que entregar: documentos não pedem testes; código pede, sugere pela pasta, e um projeto não muda o outro", async () => {
  writeFileSync(path.join(folder("alfa"), "Alfa.sln"), "");
  for (const [name, language, command] of [["Alfa", "", "dotnet test"], ["Beta", "Python", "python -m unittest"]] as const) {
    await open("projetos");
    await page.locator("main").getByText(name, { exact: true }).click();
    await page.getByLabel("Escreva para a IA").fill("Cadastro de produtos");
    await page.getByRole("button", { name: "Fazer um pedido", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Quem trabalha, limites e modo", { exact: true }).click();
    // Who asks for a screen wants the screen, and not a text about it.
    await expect(dialog.getByLabel("Código e documentação")).toBeChecked(); await dialog.getByLabel(/Só documentação/).check();
    const question = dialog.getByRole("heading", { name: "Como testar o que a IA fizer" });
    await expect(question).toHaveCount(0);
    // One thing at a time: first the agents are allowed in this project, then the tests are asked for.
    await dialog.getByRole("button", { name: "Resolver" }).click(); await expect(dialog.getByRole("button", { name: "Resolver" })).toHaveCount(0);
    await dialog.getByLabel("Código e documentação").check(); await expect(question).toBeVisible();
    // What the folder shows is already chosen, with what is going to run. An empty folder asks, and the answer is one click away.
    const which = dialog.getByLabel("Linguagem do projeto"); if (language) { await dialog.getByRole("button", { name: "a linguagem do projeto, para o Primorion saber como testar" }).click(); await expect(which).toBeFocused(); await expect(which).toBeInViewport(); await which.selectOption(language); } else await expect(which).toHaveValue("C# (.NET)");
    await expect(dialog.locator(".feature-test")).toContainText(command); await expect(dialog.locator(".lacks")).toHaveCount(0);
    await dialog.getByLabel(/Só documentação/).check(); await expect(question).toHaveCount(0);
    await expect(dialog.getByLabel("Código e documentação")).not.toBeChecked();
    await dialog.getByRole("button", { name: "Voltar" }).click();
  }
});

test("dois pedidos simulados: concluir um não muda a outra", async () => {
  for (const title of ["Primeira", "Segunda"]) {
    await open("execucoes");
    await page.getByRole("button", { name: /Novo pedido/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Quem trabalha, limites e modo", { exact: true }).click(); await dialog.getByLabel("Como fazer").selectOption("simulation");
    await dialog.getByLabel("O que você quer").fill(title);
    await dialog.getByLabel("Pronto quando").fill("Funciona");
    await dialog.getByRole("button", { name: "Guardar para depois" }).click();
    await expect(page.getByRole("heading", { name: new RegExp(title) })).toBeVisible();
  }
  await page.getByRole("button", { name: "Iniciar pedido" }).click();
  await page.getByRole("button", { name: "Aprovar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (await dialog.getByRole("textbox").count()) await dialog.getByRole("textbox").fill("Conferido");
  await dialog.getByRole("button", { name: "Aprovar" }).click();
  await open("execucoes");
  const history = page.locator(".runs-table tbody tr");
  await expect(history.filter({ hasText: "Segunda" })).toContainText("Concluído");
  await expect(history.filter({ hasText: "Primeira" })).toContainText("Ainda não começou");
});

test("dois workflows: criar e desligar etapa em um não muda o outro", async () => {
  await open("workflows/novo");
  await page.getByRole("button", { name: "Escolher um pronto" }).click(); await page.getByRole("dialog").getByRole("button", { name: /^Implementação Oficial/ }).click(); await page.getByRole("button", { name: "Dados do fluxo" }).first().click(); await page.getByLabel("Nome do fluxo").fill("Rápido");
  await page.getByRole("group", { name: "Etapas ligadas" }).getByLabel("Revisão independente").uncheck();
  await expect(page.getByText("Completo, falta salvar")).toBeVisible();
  await page.getByRole("button", { name: "Salvar versão" }).click();
  await expect(page.getByText("Versão 1, salva")).toBeVisible();
  await page.getByRole("button", { name: /^Fluxo aberto/ }).click(); await page.getByRole("dialog").getByRole("button", { name: /^Implementação Oficial/ }).click(); await page.getByRole("button", { name: "Dados do fluxo" }).first().click();
  await expect(page.getByRole("group", { name: "Etapas ligadas" }).getByLabel("Revisão independente")).toBeChecked();
});

test("caixa fechada continua fechada depois de reabrir o Primorion, e as outras não mudam", async () => {
  await open("configuracoes/ferramentas");
  const box = (name: RegExp) => page.getByRole("button", { name });
  await expect(box(/Um lugar separado/)).toHaveAttribute("aria-expanded", "true");
  await box(/Um lugar separado/).click();
  await box(/Ajudam no dia a dia/).click();
  await expect(box(/Ajudam no dia a dia/)).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await (await fetch(`${server.url}/api/state`, { headers: { Authorization: `Bearer ${server.token}` } })).json() as any).settings.closed).toBe("diag-apart,diag-helpful");
  await page.goto("about:blank"); // An open page would complain while the server is away.
  await server.close();
  server = await start(Number(new URL(server.url).port));
  await open("configuracoes/ferramentas");
  await expect(box(/Um lugar separado/)).toHaveAttribute("aria-expanded", "false");
  await expect(box(/Só se o seu projeto usar/)).toHaveAttribute("aria-expanded", "true");
  await box(/Um lugar separado/).click();
  await expect(page.getByText("Docker", { exact: true })).toBeVisible();
  { await page.getByRole("button", { name: /^Detalhes: / }).first().click(); await expect(page.getByRole("link", { name: "Página oficial" })).toHaveAttribute("href", /^https:/); }
});

test("aprovar uma IA para os projetos e montar a fila de reservas de um agente", async () => {
  await open("configuracoes/ias");
  const codex = page.getByLabel("Onde usar Codex"), off = (value: boolean) => page.evaluate(async v => { const t = document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')!.content; await fetch("/api/preferences", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ ai: "codex", off: v }) }); }, value);
  await off(true);
  await page.reload();
  const line = page.getByRole("listitem", { name: "Codex", exact: true });
  await expect(line).toContainText("Desativada"); await expect(codex).toHaveCount(0);
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/ias.png` });
  await line.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(page.getByText("Codex ativada.")).toBeVisible(); await expect(line).not.toContainText("Desativada");
  await page.getByRole("listitem", { name: "Claude Code", exact: true }).getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Ativar o Claude Code" })).toContainText("nenhum projeto seu é usado");
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/ativar.png` });
  await page.getByRole("dialog").getByRole("button", { name: "Voltar", exact: true }).click();
  await open("agentes/novo");
  await expect(page.getByLabel("Reserva 1", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "+ Outra IA de reserva" }).click();
  await expect(page.getByLabel("Reserva 1", { exact: true })).toHaveValue("codex");
  await page.getByRole("button", { name: "+ Outra IA de reserva" }).click();
  await expect(page.getByLabel("Reserva 2", { exact: true })).toHaveValue("gemini");
  await page.getByRole("button", { name: "+ Outra IA de reserva" }).click();
  await expect(page.getByRole("button", { name: "+ Outra IA de reserva" })).toHaveCount(0);
  for (const name of ["opencode", "Gemini"]) await page.getByRole("button", { name: `Tirar ${name}` }).click();
  // Choosing one that is already in the line trades places.
  await page.getByLabel("IA principal").selectOption("codex");
  await expect(page.getByLabel("Reserva 1", { exact: true })).toHaveValue("claude-code");
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/fila.png` });
  await page.getByRole("button", { name: "Tirar Claude Code" }).click();
  await expect(page.getByLabel("IA principal")).toHaveValue("codex");
  await page.reload();
});

test("ligar e desligar uma IA, e levar tudo em um backup", async () => {
  await open("configuracoes/ias");
  const post = (body: object) => fetch(`${server.url}/api/preferences`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  await post({ ai: "codex", use: "off" });
  await page.reload();
  await expect(page.getByRole("listitem", { name: "Codex", exact: true })).toContainText("Desativada");
  await open("configuracoes/backup");
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Criar backup" }).click();
  const file = await (await saved).path();
  const backup = JSON.parse(readFileSync(file, "utf8"));
  expect([backup.settings.off, backup.projects.length, backup.items.workflow.length]).toEqual(["codex", 2, 3]);
  await post({ ai: "codex", use: "projects" });
  await page.getByLabel("Arquivo de backup").setInputFiles(file);
  await page.getByRole("dialog").getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByText("Backup restaurado.")).toBeVisible();
  await open("configuracoes/ias");
  await expect(page.getByRole("listitem", { name: "Codex", exact: true })).toContainText("Desativada");
  await open("configuracoes/backup");
  await page.getByLabel("Arquivo de backup").setInputFiles({ name: "foto.json", mimeType: "application/json", buffer: Buffer.from("isto não é JSON") });
  await expect(page.getByRole("alert")).toContainText("Não consegui ler este arquivo");
});

test("descartar uma mudança não salva nada", async () => {
  await open("agentes/engenharia");
  const name = page.getByLabel("Nome", { exact: true });
  await name.fill("Outro nome");
  await expect(page.getByText("Alterações não salvas")).toBeVisible();
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(name).toHaveValue("Engenharia");
  await expect(page.getByText("Versão 1 deste agente")).toBeVisible();
});

test("workflow: arrastar o fundo leva o desenho para qualquer lado, sem mudar nada, e Ver tudo traz de volta", async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open("workflows/implementacao-com-design");
  const canvas = page.getByRole("group", { name: /Desenho do fluxo/ }), step = canvas.locator(".fb-step", { has: page.getByRole("button", { name: /^Planejamento\./ }) });
  await canvas.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Recentralizar" }).click(); await page.waitForTimeout(400);
  const box = (await canvas.boundingBox())!, before = (await step.boundingBox())!;
  for (const n of await canvas.locator(".fb-step").all()) { const b = (await n.boundingBox())!; expect(b.x >= box.x && b.y >= box.y && b.x + b.width <= box.x + box.width && b.y + b.height <= box.y + box.height).toBe(true); }
  await page.getByRole("button", { name: "Mover o quadro" }).click();
  await page.mouse.move(box.x + box.width - 230, box.y + box.height - 14);
  await page.mouse.down(); await page.mouse.move(box.x + box.width - 430, box.y + box.height - 164, { steps: 4 }); await page.mouse.up();
  const moved = (await step.boundingBox())!;
  await page.getByRole("button", { name: "Selecionar", exact: true }).click();
  expect([Math.round(moved.x - before.x), Math.round(moved.y - before.y)]).toEqual([-200, -150]);
  await expect(page.getByText("Rascunho, não salvo")).toHaveCount(0);
  await page.getByRole("button", { name: "Recentralizar" }).click(); await page.waitForTimeout(400);
  expect(Math.round((await step.boundingBox())!.x)).toBe(Math.round(before.x));
  // Moving a step follows the pointer at any zoom.
  await page.getByRole("button", { name: "Diminuir" }).click(); await page.waitForTimeout(400);
  const small = (await step.boundingBox())!;
  await page.mouse.move(small.x + 20, small.y + 12); await page.mouse.down(); await page.mouse.move(small.x + 5, small.y + 72, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(200);
  const after = (await step.boundingBox())!;
  expect(Math.abs(after.x - small.x + 15)).toBeLessThan(6); expect(Math.abs(after.y - small.y - 60)).toBeLessThan(6);
  await page.getByRole("button", { name: "Outras formas de salvar" }).click(); await page.getByRole("button", { name: /^Descartar as mudanças/ }).click(); await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
});
test("caixas de texto crescem com o que se escreve", async () => {
  await open("agentes/engenharia");
  const area = page.getByLabel("O que este agente deve fazer");
  await area.fill("uma linha");
  const height = async () => (await area.boundingBox())!.height, short = await height();
  await area.fill(Array(30).fill("linha").join("\n"));
  expect(await height()).toBeGreaterThan(short + 300);
  expect(await area.evaluate(e => e.scrollHeight <= e.clientHeight + 2)).toBe(true);
  await page.getByRole("button", { name: "Descartar" }).click();
});

test("novidades: cada versão se apresenta uma vez, com o que mudou, e o que foi visto vale para o programa e o navegador", async () => {
  const say = (body: object) => fetch(`${server.url}/api/settings`, { method: "POST", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const news = page.getByRole("dialog", { name: "Primorion atualizado" });
  await open(""); await expect(page.locator("main h1")).toBeVisible(); await expect(news).toHaveCount(0);
  await say({ seen: "0.1.0", read: "0.1.0" }); await page.reload();
  await expect(news).toBeVisible(); await expect(news).toContainText("0.1.0"); await expect(news.getByRole("listitem").first()).toBeVisible();
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/novidade.png` });
  await expect(page.locator(".mold-both .mold-news")).toBeVisible();
  await news.getByRole("button", { name: "Ver todas as novidades" }).click(); await expect(page.getByRole("heading", { name: "Novidades", exact: true })).toBeVisible();
  await expect(page.locator(".mold-both .mold-news")).toHaveCount(0); await expect(news).toHaveCount(0);
  // Another window, which never kept anything, does not say it again.
  await page.evaluate(() => localStorage.clear()); await open(""); await expect(page.locator("main h1")).toBeVisible(); await expect(news).toHaveCount(0);
});

test("atualização: um aviso em qualquer tela, um botão para cada passo, e reiniciar agora ou depois", async () => {
  await open("configuracoes/atualizacao");
  const check = page.getByRole("button", { name: "Verificar atualizações" }), answer = page.locator(".notice[role=status]"), pop = page.locator(".doing");
  const more = page.getByRole("button", { name: "Configurações, diagnóstico, ajuda e novidades" }); await more.click(); const installed = (await page.locator(".mold-both > small").textContent())!.match(/\d+\.\d+\.\d+/)![0];
  await page.keyboard.press("Escape"); for (const [version, told] of [["", "Confira a internet"], [installed, "O Primorion está atualizado"], ["99.0.0", "A versão 99.0.0 está disponível"]] as const) {
    published.version = version;
    await expect(pop).toHaveCount(0);
    await check.click();
    await expect(answer).toContainText(told);
  }
  const foot = more; await foot.click(); await expect(page.locator(".mold-both > small")).toHaveText(new RegExp(`^Versão ${installed}(, teste \\d+)?$`));
  await expect(page.getByRole("link", { name: "Atualizar para a 99.0.0" })).toHaveAttribute("href", "#/configuracoes/atualizacao");
  await page.keyboard.press("Escape");
  await expect(check).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Atualizar para a 99.0.0" })).toBeVisible();
  await open("projetos");
  await expect(pop).toContainText("Nova versão do Primorion");
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/atualizar.png` });
  published.good = false;
  await pop.getByRole("button", { name: "Atualizar" }).click();
  await expect(pop).toContainText("não tem a assinatura do Primorion");
  published.good = true;
  await pop.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(pop).toContainText("está disponível");
  await pop.getByRole("button", { name: "Atualizar" }).click();
  await expect(pop).toContainText("Pronta para instalar");
  if (process.env.HARNESS_FOTOS) await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/reiniciar.png` });
  expect(server.leaving()).toBe(null);
  await pop.getByRole("button", { name: "Depois" }).click();
  await expect(pop).toHaveCount(0);
  expect(path.basename(server.leaving()!)).toBe("Primorion_99.0.0_x64-setup.exe");
  await open("configuracoes/atualizacao");
  await expect(answer).toContainText("Ela entra sozinha quando você encerrar o Primorion");
  await page.getByText("O que muda na 99.0.0").click();
  await expect(page.getByText("exemplo de novidade")).toBeVisible();
  expect(published.opened).toEqual([]);
  await page.getByRole("button", { name: "Instalar e reiniciar" }).click();
  await expect.poll(() => published.opened).toEqual(["Primorion_99.0.0_x64-setup.exe"]);
});

test("programa: onde abrir e como procurar atualizações ficam guardados, cada um no seu lugar", async () => {
  await open("configuracoes");
  await page.getByLabel("Abrir o Primorion em").selectOption("browser");
  await open("configuracoes/atualizacao");
  await page.getByRole("radio", { name: "Só quando eu clicar" }).click();
  await expect(page.getByText(/salv|trocad|guardad/i).first()).toBeVisible();
  await open("configuracoes/geral");
  await expect(page.getByLabel("Abrir o Primorion em")).toHaveValue("browser");
  await open("configuracoes/atualizacao");
  await expect(page.getByRole("radio", { name: "Só quando eu clicar" })).toBeChecked();
});

test("escolher pasta: lugares, caminho por partes, colar, pasta nova; e toda caixa abre no meio da tela", async () => {
  const middle = async () => { const box = (await page.getByRole("dialog").boundingBox())!, view = page.viewportSize()!, bar = (await page.locator(".title-bar").boundingBox())?.height ?? 0; /* Under the bar of the window, that no box covers. */ expect(Math.abs(box.y + box.height / 2 - (bar + view.height) / 2)).toBeLessThan(4); expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(4); };
  await page.setViewportSize({ width: 1920, height: 1000 });
  await open("projetos/pasta");
  const dialog = page.getByRole("dialog"), inside = dialog.locator(".inside"), use = dialog.getByRole("button", { name: "Usar esta pasta" });
  await dialog.getByRole("navigation").getByRole("button", { name: "Computador", exact: true }).click();
  await expect(use).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Voltar uma pasta" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Colar um caminho" }).click();
  await dialog.getByLabel("Caminho da pasta").fill(`"${folder("naoexiste")}"`);
  await dialog.getByRole("button", { name: "Ir", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("não encontrada");
  expect(problems.splice(0).length).toBe(1);
  await dialog.getByLabel("Caminho da pasta").fill(folder("alfa"));
  await dialog.getByRole("button", { name: "Ir", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(use).toBeEnabled();
  await expect.poll(async () => { await middle(); return true; }).toBe(true);
  await dialog.getByRole("button", { name: "Nova pasta" }).click();
  await dialog.getByLabel("Nome da pasta nova").fill("Minha loja");
  await dialog.getByRole("button", { name: "Criar" }).click();
  await expect(dialog.locator("[aria-current=page]")).toHaveText("Minha loja");
  await dialog.getByRole("button", { name: "Voltar uma pasta" }).click();
  await expect(inside.getByRole("button", { name: "Minha loja" })).toBeVisible();
  await dialog.getByLabel("Buscar nesta pasta").fill("zzz");
  await expect(inside).toContainText("Nenhuma pasta com esse nome");
  await dialog.getByLabel("Buscar nesta pasta").fill("loja");
  await inside.getByRole("button", { name: "Minha loja" }).click();
  await use.click();
  await expect(page.getByLabel("Pasta do projeto")).toHaveValue(/Minha loja$/);
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Minha loja");
  await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
  // A page spaces its children, and this dialog is one of them.
  await open("diagnostico");
  const activate = page.getByRole("button", { name: /^(Ativar|Instalar|Atualizar|Resolver)/ }).first();
  await activate.click();
  await page.waitForTimeout(400);
  await middle();
  await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
});
