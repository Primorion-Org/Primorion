/** The Estúdio, used with the mouse as a person uses it. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { start } from "./servidor.ts";

test.describe.configure({ mode: "serial" });
let server: Awaited<ReturnType<typeof start>>, page: Page;
const problems: string[] = [], photos = process.env.HARNESS_FOTOS;
const photo = async (name: string) => { if (photos) { await page.waitForTimeout(350); await page.screenshot({ path: `${photos}/estudio-${name}.png` }); } };
const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;
const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator("main h1").waitFor(); };
const flow = async (id: string) => (await call("state")).workflows.find((w: any) => w.id === id).body;
const board = () => page.getByRole("group", { name: /Desenho do fluxo/ }), step = (name: string) => board().locator(".fb-step", { has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) });
const drag = async (from: Locator, to: readonly [number, number], hold?: () => Promise<void>) => { await from.scrollIntoViewIfNeeded(); const b = (await from.boundingBox())!; await page.mouse.move(b.x + 24, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 60, b.y + 30, { steps: 3 }); await page.mouse.move(to[0], to[1], { steps: 6 }); await hold?.(); await page.mouse.up(); };
const middle = async (of: Locator) => { const b = (await of.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
const save = async () => { await expect(page.getByText("Completo, falta salvar")).toBeVisible(); await page.getByRole("button", { name: "Salvar versão" }).click(); const official = page.getByRole("dialog").getByRole("button", { name: "Mudar o original" }); await page.waitForTimeout(150); if (await official.count()) await official.click(); await expect(page.getByText(/Versão \d+, salva/)).toBeVisible(); };

test.beforeAll(async ({ browser }) => {
  server = await start(0, "estudio"); await call("settings", { season: "off", setup: "feita" });
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on("pageerror", e => problems.push(e.message)); page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
});
test.afterEach(() => { expect(problems.splice(0)).toEqual([]); });
test.afterAll(async () => { await page.close(); await server.close(); });

test("soltar um agente cria um componente, em cima de uma linha entra no meio do caminho, e desfazer volta", async () => {
  await open("workflows/implementacao"); await expect(page.locator(".season-pop")).toBeHidden(); await photo("montar");
  const agent = page.getByRole("button", { name: /^Design\. Colocar no board/ }), box = (await board().boundingBox())!;
  await drag(agent, [box.x + 180, box.y + 235]);
  await expect(step("Design")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Faltam? \d+ pontos?/ })).toBeVisible();
  await page.getByRole("button", { name: "Desfazer", exact: true }).first().click(); await expect(step("Design")).toHaveCount(0);
  await expect(page.getByText("Pronto para usar")).toBeVisible();
  // On the line between two steps.
  const line = await board().locator("path.fb-line.success").first().evaluate(p => { const path = p as SVGPathElement, at = path.getPointAtLength(path.getTotalLength() / 2), m = path.getScreenCTM()!; return [at.x * m.a + m.e, at.y * m.d + m.f] as [number, number]; });
  await drag(agent, line, async () => { await expect(board().locator("path.fb-line.picked")).toHaveCount(1); });
  await expect(page.getByText("“Design” entrou no meio do caminho.")).toBeVisible(); await expect(page.getByText("Completo, falta salvar")).toBeVisible();
  await page.getByRole("button", { name: "Outras formas de salvar" }).click(); await page.getByRole("button", { name: /^Descartar as mudanças/ }).click(); await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click(); await expect(step("Design")).toHaveCount(0);
});

test("skill solta em um agente vale só naquele fluxo, e usar em todos avisa, muda e desfaz", async () => {
  await open("workflows/implementacao");
  const skill = page.getByRole("button", { name: /^Testes de regressão\. Dar/ }).first(), name = "Testes de regressão";
  await drag(skill, await middle(step("Implementar")), async () => { await expect(step("Implementar")).toHaveClass(/target/); await expect(step("Implementar")).toContainText("Solte a skill aqui"); await photo("soltar-skill"); });
  await expect(step("Implementar").locator(".fb-skill.here")).toContainText(name);
  await save(); const own = (await call("state")).agents.find((a: any) => a.id === "engenharia").body.skills as string[], added = (await flow("implementacao")).nodes.find((n: any) => n.name === "Implementar").skills as string[];
  expect(added).toHaveLength(1); expect(own).not.toContain(added[0]); expect((await flow("implementacao-com-design")).nodes.some((n: any) => n.skills)).toBe(false);
  await page.reload(); await expect(step("Implementar").locator(".fb-skill.here")).toContainText(name);
  await step("Implementar").getByRole("button", { name: /^Implementar\./ }).click(); await photo("componente");
  const panel = page.getByRole("region", { name: "Etapa: Implementar" }), box = page.getByRole("dialog", { name: /em todos os fluxos/ });
  await panel.getByRole("button", { name: "Usar em todos" }).click(); await expect(box).toContainText("Implementação com design"); await expect(box).toContainText("Implementação (este)"); await photo("usar-em-todos");
  await box.getByRole("button", { name: "Só neste fluxo" }).click(); await expect(box).toHaveCount(0);
  expect((await call("state")).agents.find((a: any) => a.id === "engenharia").body.skills).toEqual(own);
  await panel.getByRole("button", { name: "Usar em todos" }).click(); await box.getByRole("button", { name: "Mudar nos 2 fluxos" }).click();
  await expect(page.getByText("vale agora em todos os fluxos deste agente")).toBeVisible();
  expect((await call("state")).agents.find((a: any) => a.id === "engenharia").body.skills).toEqual([...own, added[0]]);
  await page.locator(".fb-say").getByRole("button", { name: "Desfazer" }).click(); await expect.poll(async () => (await call("state")).agents.find((a: any) => a.id === "engenharia").body.skills).toEqual(own);
  await page.locator(".fb-step.k-agent .fb-skill.here button").click(); await expect(page.locator(".fb-skill.here")).toHaveCount(0); await save();
});

test("um componente vai para cima e para a esquerda do começo, e continua lá depois de salvar", async () => {
  await open("workflows/implementacao");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Diminuir" }).click();
  const box = (await board().boundingBox())!, plan = step("Planejamento"), before = (await plan.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 12); await page.mouse.down(); await page.mouse.move(box.x + 24, box.y + 70, { steps: 5 }); await page.mouse.up();
  await expect(page.getByRole("region", { name: /^Etapa/ })).toHaveCount(0);
  await save(); const at = (await flow("implementacao")).nodes.find((n: any) => n.name === "Planejamento"); expect(at.x).toBeLessThan(0); expect(at.y).toBeLessThan(0);
  await page.reload(); await expect(step("Planejamento")).toBeVisible(); const b = (await step("Planejamento").boundingBox())!, a = (await board().boundingBox())!; expect(b.x >= a.x && b.y >= a.y).toBe(true); await photo("negativo");
});

test("ligar onde já existe um destino pergunta quando seguir, e tirar a ligação mostra o que falta", async () => {
  await open("workflows/implementacao"); await step("Testes").waitFor(); await page.waitForTimeout(500);
  const target = (await flow("implementacao")).nodes.find((n: any) => n.name === "Testes").id, port = step("Planejamento").locator(".fb-port").first(), p = await middle(port), to = await middle(step("Testes"));
  await step("Planejamento").hover(); await page.mouse.move(p[0], p[1]); await page.mouse.down(); await page.mouse.move(to[0], to[1], { steps: 6 }); await expect(step("Testes")).toHaveClass(/target/); await page.mouse.up();
  const ask = page.getByRole("dialog", { name: "Quando seguir por aqui" }); await expect(ask).toContainText("Hoje vai para “Implementar”"); await photo("ligar"); await ask.getByRole("button", { name: "Ligar", exact: true }).click(); await expect(page.getByRole("region", { name: "Ligação" })).toContainText("Planejamento → Testes");
  await step("Planejamento").getByRole("button", { name: /^Planejamento\./ }).click(); await expect(page.getByLabel("Se passar, vai para")).toHaveValue(target); await page.getByLabel("Se passar, vai para").selectOption("");
  await page.getByRole("button", { name: /^Faltam? \d+ pontos?/ }).click(); await photo("falta"); await expect(page.getByRole("region", { name: "O que falta no fluxo" }).getByRole("listitem").first()).toBeVisible();
  await page.keyboard.press("Escape"); await page.keyboard.press("Control+z"); await expect(page.getByText(/Pronto para usar|Completo, falta salvar/)).toBeVisible();
});

test("meus fluxos: todos em cartões, com filtro, e abrir leva para montar", async () => {
  await open("fluxos"); await expect(page.locator(".flow-item")).toHaveCount(2); await photo("fluxos");
  await expect(page.getByRole("region", { name: "Seus" })).toHaveCount(0); await page.getByLabel("Buscar fluxos").fill("nada disso"); await expect(page.getByText("Nenhum fluxo com esse filtro")).toBeVisible(); await page.getByRole("button", { name: "Limpar os filtros" }).click();
  await page.locator(".flow-item", { hasText: "Implementação com design" }).getByRole("button", { name: "Abrir para montar" }).click(); await expect(page.getByRole("button", { name: /^Fluxo aberto/ })).toContainText("Implementação com design");
});

test("meus fluxos, em Montar: a lista inteira com o que cada um é, o novo no topo, e trocar guarda o rascunho", async () => {
  await call("store/ajuste-rapido/install", {}); const base = await flow("implementacao"); await call("workflows", { id: null, expectedVersion: 0, body: { ...base, name: "Meu jeito", description: "" } });
  await call("projects", { name: "Usa o meu", description: "", rootPath: "", workflowId: "meu-jeito", team: ["planejamento"], allowAgents: false, checks: [], mainKind: "completo", parts: [] });
  const name = page.getByRole("button", { name: /^Fluxo aberto/ }), box = page.getByRole("dialog", { name: "Meus fluxos" }), row = (of: string) => box.locator(".fls-row", { has: page.locator("b", { hasText: new RegExp(`^${of}$`) }) }), group = (of: string) => box.getByRole("region", { name: of });
  await open("workflows/implementacao"); await name.click(); await expect(box.locator("section h3")).toHaveText([/^Seus/, /^Do Primorion/, /^Da Loja/]);
  await expect(row("Implementação")).toHaveAttribute("aria-current", "true"); await expect(row("Implementação")).toContainText("Oficial"); await expect(row("Implementação")).toContainText("Aberto agora");
  await expect(row("Meu jeito")).toContainText("Passa por Planejamento, Implementar, Testes, Revisão e Você."); await expect(row("Meu jeito")).toContainText("Usado em Usa o meu"); await expect(row("Meu jeito")).toContainText(/Mudou hoje, às \d\d:\d\d/); await expect(row("Meu jeito").locator(".flow-card")).toHaveCount(6);
  // Only with the keyboard: search, the arrows, Escape gives the focus back, and Enter opens.
  await page.keyboard.type("figcraft"); await expect(box.locator(".fls-row")).toHaveCount(1); await page.keyboard.press("ArrowDown"); await expect(row("Implementação com design")).toBeFocused(); await page.keyboard.press("Escape"); await expect(box).toHaveCount(0); await expect(name).toBeFocused();
  await page.keyboard.press("Enter"); await page.keyboard.type("nada disso"); await expect(box.getByText("Nenhum fluxo com essa busca")).toBeVisible(); await page.keyboard.press("Escape"); await expect(box).toHaveCount(0);
  // Left with changes: it is kept, the next one says so, and it comes back as it was.
  await board().locator('[data-step="pausar"] .fb-open').focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Delete"); await expect(step("Pausar")).toHaveCount(0);
  await name.click(); await expect(box).toContainText("Pode trocar sem perder nada."); await row("Meu jeito").click(); await expect(name).toContainText("Meu jeito"); await expect(step("Pausar")).toBeVisible(); await expect(page.locator(".fb-say")).toContainText("“Implementação” ficou guardado como rascunho."); await photo("trocou");
  await page.getByRole("button", { name: "Voltar para ele" }).click(); await expect(name).toContainText("Implementação"); await expect(step("Pausar")).toHaveCount(0);
  // A new one that nobody touched is not kept: nothing of it stays in the list.
  await name.click(); await box.getByRole("button", { name: "Novo fluxo" }).click(); await expect(page.getByText("Primeiro passo: escolha como começar")).toBeVisible(); await page.waitForTimeout(400); expect((await call("state")).drafts).toHaveLength(1);
  await page.getByRole("button", { name: "Novo fluxo", exact: true }).click(); await expect(page.locator(".fb-say")).toContainText("ainda está vazio"); expect((await call("state")).drafts).toHaveLength(1);
  await name.click(); await expect(row("Novo fluxo")).toHaveCount(0); await row("Implementação com design").click(); await page.getByRole("button", { name: "Novo fluxo", exact: true }).click(); await expect(name).toContainText("Novo fluxo"); expect((await call("state")).drafts.filter((d: any) => !d.base)).toHaveLength(0);
  await page.getByLabel("Como ele vai se chamar?").fill("Entrega rápida"); await page.getByRole("button", { name: "Escolher um pronto" }).click(); const from = page.getByRole("dialog", { name: "Começar de um fluxo pronto" }); await expect(from.locator(".fls-row b", { hasText: /^(Novo fluxo|Entrega rápida)$/ })).toHaveCount(0); await from.getByRole("button", { name: /^Implementação com design/ }).click(); await expect(step("Design")).toBeVisible(); await expect(name).toContainText("Entrega rápida");
  await page.locator(".mold-menu").getByRole("link", { name: "Biblioteca" }).click(); await expect(page.getByRole("region", { name: "Seus" }).getByRole("article").first()).toContainText("Entrega rápida"); await expect(page.getByRole("region", { name: "Seus" }).getByRole("article").first()).toBeInViewport(); await photo("fluxos-com-novo"); expect((await flow("implementacao-com-design")).name).toBe("Implementação com design");
  for (const d of (await call("state")).drafts) await call(`workflows/drafts/${d.id}/remove`, {});
});

test("MCPs: o repetido é um só, os detalhes ficam fechados, adicionar desfaz e esconder não mexe em nada", async () => {
  const figcraft = String.raw`"C:\Program Files\ArtCraft\FigCraft\figcraft-cli.exe" mcp --automation-read-root C:\Users\Ana\Documents\ArtCraft\Agents\FigCraft`;
  await page.route("**/api/mcps/found", r => r.fulfill({ json: [
    { name: "figcraft", source: "Claude Code", transport: "stdio", target: figcraft, variables: [] }, { name: "node_repl", source: "Codex", transport: "stdio", target: String.raw`C:\Users\Ana\AppData\Local\OpenAI\Codex\runtimes\cua_node\253adae2dee2d150\bin\node_repl.exe`, variables: ["NODE_REPL_NATIVE_PIPE_CONNECT_TIMEOUT_MS", "BROWSER_USE_CODEX_APP_BUILD_FLAVOR", "SKY_ENABLE_AUDIO"] },
    { name: "figcraft", source: "Codex", transport: "stdio", target: `${figcraft} --headless`, variables: [] }] }));
  await open("mcps"); const card = (name: string) => page.getByRole("article", { name, exact: true });
  await expect(card("FigCraft")).toHaveCount(1); await expect(card("FigCraft")).toContainText("Achado no Claude Code e Codex"); await expect(page.locator("main")).not.toContainText("node_repl.exe"); await expect(page.locator("main")).not.toContainText("SKY_ENABLE_AUDIO"); await photo("mcps");
  await card("Peça interna do Codex").getByRole("button", { name: "Detalhes", exact: true }).click(); await photo("mcps-detalhes");
  await expect(card("Peça interna do Codex")).toContainText("SKY_ENABLE_AUDIO"); expect(await card("Peça interna do Codex").evaluate(c => [...c.querySelectorAll("*")].some(e => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1))).toBe(false); await photo("mcps-detalhes");
  await card("Peça interna do Codex").getByRole("button", { name: "Esconder", exact: true }).click(); await expect(card("Peça interna do Codex")).toHaveCount(0);
  await page.reload(); await expect(card("FigCraft")).toBeVisible(); await expect(card("Peça interna do Codex")).toHaveCount(0);
  await page.getByRole("button", { name: /^Escondidos/ }).click(); await card("Peça interna do Codex").getByRole("button", { name: "Mostrar de novo" }).click(); await page.getByRole("button", { name: /^Todos/ }).click(); await expect(card("Peça interna do Codex")).toBeVisible();
  // Everything is in the line, without a second menu. Only the browser is offered here.
  await expect(page.locator("article.mcp", { hasText: "Navegador (Playwright)" })).toBeVisible(); await expect(page.locator("article.mcp", { hasText: "MongoDB" })).toHaveCount(0);
  await card("FigCraft").getByRole("button", { name: "Instalar FigCraft" }).click(); await expect(card("FigCraft").getByRole("button", { name: "Editar" })).toBeVisible(); expect((await call("state")).mcps).toHaveLength(1);
  await page.getByRole("button", { name: "Desfazer" }).click(); await expect(card("FigCraft").getByRole("button", { name: "Instalar FigCraft" })).toBeVisible(); expect((await call("state")).mcps).toHaveLength(0);
  await open("mcps/novo"); await page.getByLabel("Cole aqui o que a página do MCP mostra").fill("npx -y @playwright/mcp"); await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("mcp"); await photo("mcp-novo");
  await page.getByLabel("Nome", { exact: true }).fill("Navegador"); await page.getByRole("button", { name: "Adicionar", exact: true }).click(); await expect(card("Navegador")).toBeVisible();
  await card("Navegador").getByRole("button", { name: "Desinstalar" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Desinstalar" }).click(); await expect(card("Navegador")).toHaveCount(0);
});

test("cada ponto que falta diz o que houve, com os nomes do quadro, e o botão resolve de um jeito que se desfaz", async () => {
  await call("store/so-planejamento/install", {});
  const id = (await call("state")).workflows.find((w: any) => w.body.name === "Só planejamento").id, list = page.getByRole("region", { name: "O que falta no fluxo" });
  await open(`workflows/${id}`); await expect(page.getByText("Pronto para usar")).toBeVisible(); await expect(page.getByText("Sem testes: só entrega documentos.")).toBeVisible(); await photo("planejamento");
  // On the board a line that goes back always gets its limit. This one comes from an older file, without it.
  await page.route("**/api/state", async r => { const a = await r.fetch(), j = await a.json(), w = j.workflows.find((x: any) => x.id === id); w.body.edges = w.body.edges.map((e: any) => e.from === "revisao" && e.on === "failure" ? { ...e, to: "plano" } : e); await r.fulfill({ response: a, json: j }); }); await page.reload();
  await page.getByRole("button", { name: /^Faltam? \d+ pontos?/ }).click(); await expect(list).toContainText("volta para “Planejamento” sem limite: “Planejamento” → “Escrever os documentos” → “Revisão independente” → “Planejamento”"); await photo("sem-limite");
  await list.getByRole("button", { name: "Ver a linha" }).click(); await expect(page.getByRole("region", { name: "Ligação" })).toContainText("Planejamento"); await photo("ver-a-linha");
  await page.getByRole("region", { name: "Ligação" }).getByRole("button", { name: "Colocar o limite" }).click(); await expect(page.getByText("agora volta com limite de 2 vezes")).toBeVisible(); await expect(page.getByText("Completo, falta salvar")).toBeVisible(); await photo("com-limite");
  await page.getByRole("button", { name: "Desfazer", exact: true }).first().click(); await expect(page.getByRole("button", { name: /^Faltam? \d+ pontos?/ })).toBeVisible();
  await page.getByRole("button", { name: "Refazer" }).click(); await page.unroute("**/api/state"); await save(); expect((await flow(id)).edges).toContainEqual({ from: "revisao", to: "retry", on: "failure" }); expect((await flow(id)).edges).toContainEqual({ from: "retry", to: "pausar", on: "failure" }); await expect(page.getByText("Pronto para usar")).toBeVisible();
  // A project with this flow only delivers documents, and the request says it.
  const project = await call("projects", { name: "Só planos", description: "", rootPath: "", workflowId: id, team: ["planejamento", "escritor-de-documentos", "revisao"], allowAgents: false, checks: [] });
  await open("execucoes"); await page.getByRole("button", { name: "Novo pedido" }).first().click(); const box = page.getByRole("dialog"); if (await box.getByLabel("Projeto", { exact: true }).count()) await box.getByLabel("Projeto", { exact: true }).selectOption(project.id); await box.getByText("Quem trabalha, limites e modo", { exact: true }).click();
  await expect(box.getByText("não tem testes, então só entrega documentos")).toBeVisible(); await expect(box.locator('input[name="deliver"]:checked')).toHaveCount(1); await expect(box.locator('input[name="deliver"]:disabled')).toHaveCount(2); await photo("so-documentos"); await page.keyboard.press("Escape");
});

test("fotos: as telas do Estúdio em três tamanhos, no claro e no escuro, sem nada fora da tela", async () => {
  test.setTimeout(480_000);
  for (const [w, h] of [[1920, 1000], [1366, 768], [390, 844]] as const) for (const theme of ["light", "dark"]) {
    await call("settings", { theme }); await page.setViewportSize({ width: w, height: h });
    for (const route of ["workflows/implementacao-com-design", "fluxos", "agentes", "agentes/engenharia", "skills", "mcps", "mcps/conectar-github"]) {
      await open(route); if (w === 1366 && ["agentes", "skills", "fluxos", "mcps"].includes(route)) { await page.getByRole("button", { name: route === "mcps" ? "Cartões" : "Lista", exact: true }).click(); await photo(`${w}-${theme}-${route}-outra`); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w); await page.getByRole("button", { name: route === "mcps" ? "Lista" : "Cartões", exact: true }).click(); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route} em ${w}`).toBeLessThanOrEqual(w); await photo(`${w}-${theme}-${route.replace(/\/.*(engenharia|github)/, "-um").split("/")[0]}`);
    }
  }
});
