/** From a new flow to a project that follows it, only with clicks. */
import { expect, test } from "@playwright/test";
import { start } from "./servidor.ts";

const photos = process.env.HARNESS_FOTOS;

test("fluxo novo chega a um projeto só com cliques, e o que foi só aberto não deixa rascunho", async ({ browser }) => {
  const server = await start(0, "fluxo-projeto");
  const call = async (path: string, body?: unknown) => (await fetch(`${server.url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${server.token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>;
  await call("settings", { season: "off", setup: "feita" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }), problems: string[] = [];
  page.setDefaultTimeout(20_000);
  page.on("pageerror", e => problems.push(e.message)); page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
  const shot = async (name: string) => { if (photos) { await page.waitForTimeout(400); await page.screenshot({ path: `${photos}/fp-${name}.png` }); } };
  const open = async (route: string) => { await page.goto(`${server.url}/#/${route}`); await page.locator("main h1").waitFor(); };
  const tab = async (name: string) => { if (name === "Montar") return page.locator(".mold-menu").getByRole("link", { name: "Estúdio" }).click(); if (!await page.locator(".studio-tabs").count()) await page.locator(".mold-menu").getByRole("link", { name: "Biblioteca" }).click(); await page.locator(".studio-tabs").getByRole("link", { name, exact: true }).click(); }, box = page.getByRole("dialog"), mine = page.getByRole("region", { name: "Seus" });
  const plus = async (name: string) => { await page.locator(".fb-pieces").getByRole("button", { name: `${name}. Colocar no board`, exact: true }).first().click(); await page.waitForTimeout(250); };

  // Opened and left: no draft.
  await open("workflows/novo"); await expect(page.getByText("Comece por uma etapa")).toBeVisible(); await tab("Fluxos"); await expect(page.locator(".flow-item")).toHaveCount(2); expect((await call("state")).drafts).toHaveLength(0);
  // A piece put and taken back leaves nothing either, and the next one is kept again.
  await open("workflows/novo"); await page.getByRole("button", { name: /^Colocar Planejamento/ }).click(); await expect.poll(async () => (await call("state")).drafts.length).toBe(1);
  await page.getByRole("button", { name: "Desfazer", exact: true }).first().click(); await expect.poll(async () => (await call("state")).drafts.length).toBe(0); await expect(page.getByText("Comece por uma etapa")).toBeVisible();

  await page.getByLabel("Como ele vai se chamar?").fill("Entrega da loja"); await page.getByRole("button", { name: /^Colocar Planejamento/ }).click(); await plus("Engenharia");
  // Still lacking: the box says what, and goes to it.
  await expect.poll(async () => (await call("state")).drafts[0]?.body.nodes.length).toBe(2);
  await tab("Fluxos"); await mine.getByRole("button", { name: "Usar em um projeto: Entrega da loja" }).click(); await expect(box).toContainText("Ele ainda não pode ser usado."); await expect(box.locator(".flx-missing li").first()).toBeVisible(); await shot("falta");
  await box.getByRole("button", { name: "Abrir o fluxo nesses pontos" }).click(); await expect(page.getByRole("region", { name: "O que falta no fluxo" })).toBeVisible();
  // Wider here, so that the pieces and the chosen step stay in sight together.
  await page.setViewportSize({ width: 1600, height: 900 }); await page.keyboard.press("Escape"); const pieces = page.getByRole("button", { name: "Abrir as peças", exact: true }); if (await pieces.isVisible()) await pieces.click();
  // With the last step chosen, the next ones come after it, already linked.
  await page.locator(".fb-step").getByRole("button", { name: /^Engenharia\./ }).click(); await plus("Testes"); await plus("Sua aprovação"); await plus("Concluir");
  for (let i = 0; i < 8 && await page.locator(".fb-verdict.warn").count(); i++) { if (!await page.locator(".fb-missing").count()) await page.locator(".fb-verdict.warn").click(); await page.locator(".fb-missing li .secondary").filter({ hasNotText: /^Ver / }).first().click(); await page.waitForTimeout(700); }
  await expect(page.getByRole("button", { name: "Usar em um projeto" })).toHaveCount(0);
  await page.getByRole("button", { name: "Salvar versão" }).click(); await expect(page.getByText("Versão 1, salva")).toBeVisible(); await shot("salvo"); await page.setViewportSize({ width: 1366, height: 768 });

  // No project yet: it goes to make one and comes back.
  await page.getByRole("button", { name: "Usar em um projeto" }).click(); await expect(box).toContainText("Você ainda não tem um projeto."); await box.getByRole("button", { name: "Criar um projeto" }).click();
  await box.getByLabel("Nome", { exact: true }).fill("Loja do bairro"); await box.getByText("Mais opções").click(); await box.getByText("Sem pasta por enquanto").click(); await box.getByRole("button", { name: "Criar o projeto" }).click();
  await expect(box.getByRole("button", { name: "Usar em “Loja do bairro”" })).toBeVisible(); await expect(box).toContainText("Os próximos pedidos deste projeto seguem este fluxo. Os que já começaram não mudam."); await shot("escolher");
  await box.getByRole("button", { name: "Usar em “Loja do bairro”" }).click(); await expect(box).toContainText("O projeto Loja do bairro agora usa o fluxo Entrega da loja."); await shot("pronto");
  const state = await call("state"), project = state.projects[0]; expect(project.workflowId).toBe("entrega-da-loja");
  for (const id of state.workflows.find((w: any) => w.id === "entrega-da-loja").body.nodes.flatMap((n: any) => n.agentId ? [n.agentId] : [])) expect(project.team).toContain(id);
  await box.getByRole("button", { name: "Fechar" }).last().click(); await tab("Fluxos"); await expect(mine.getByRole("article")).toContainText("Usado em Loja do bairro"); await shot("cartoes");

  // Two that were never saved, with the same name, can be told apart. A complete one can be saved from the card.
  const whole = state.workflows.find((w: any) => w.id === "implementacao").body;
  await call("workflows/drafts", { id: null, base: 0, body: { ...whole, name: "Copiado" } }); await call("workflows/drafts", { id: null, base: 0, body: { ...whole, name: "Copiado" } });
  await page.reload(); await expect(mine.getByRole("article", { name: "Copiado", exact: true })).toHaveCount(1); await expect(mine.getByRole("article", { name: "Copiado 2", exact: true })).toHaveCount(1);
  await mine.getByRole("button", { name: "Usar em um projeto: Copiado", exact: true }).click(); await box.getByRole("button", { name: "Salvar a versão dele" }).click(); await box.getByText("Loja do bairro").click(); await box.getByRole("button", { name: "Usar em “Loja do bairro”" }).click(); await expect(box).toContainText("agora usa o fluxo Copiado");
  await box.getByRole("button", { name: "Fechar" }).last().click();

  // The wide screen, light and dark: the board takes the width.
  await page.getByRole("button", { name: "Lista", exact: true }).click(); await shot("lista"); await page.getByRole("button", { name: "Cartões", exact: true }).click();
  for (const theme of ["light", "dark"]) {
    await call("settings", { theme, width: "full" });
    for (const [w, h] of [[1366, 768], [2560, 1080]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await open("fluxos"); await page.reload(); await shot(`${w}-${theme}-fluxos`);
      await open("workflows/entrega-da-loja"); await page.locator(".fb-step").first().waitFor(); await shot(`${w}-${theme}-board`);
      const wide = await page.locator(".fb").evaluate(e => [e.getBoundingClientRect().width, e.closest("main")!.clientWidth]); expect(wide[0]!).toBeGreaterThan(wide[1]! - 90);
      await page.getByRole("button", { name: "Usar em um projeto" }).click(); await shot(`${w}-${theme}-caixa`); await box.getByRole("button", { name: "Fechar" }).first().click(); await expect(box).toHaveCount(0);
    }
  }
  // The picture, with the drawing of each step.
  await page.setViewportSize({ width: 1366, height: 768 }); await open("workflows/entrega-da-loja"); await page.locator(".fb-step").first().waitFor();
  const pop = page.getByRole("dialog", { name: "Exportar como imagem" });
  for (const ground of ["Fundo claro", "Fundo escuro"]) {
    await page.getByRole("toolbar", { name: "Ferramentas do board" }).getByRole("button", { name: "Exportar como imagem" }).click(); await pop.getByRole("button", { name: ground }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), pop.getByRole("button", { name: "Salvar arquivo" }).click()]); if (photos) await file.saveAs(`${photos}/fp-imagem-${ground.slice(6)}.png`);
  }
  expect(problems).toEqual([]); await page.close(); await server.close();
});
