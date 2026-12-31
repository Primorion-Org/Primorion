/** The rule of every screen, measured: the frame with the measures of the design (28/12/2026), the same top, the same distances, the same filters, and nothing that goes up and down when the person changes a tab.
 * In the window of 1366 with the Windows at 125% (1093x614), in 1366, 1920 and 2560, light and dark. No tolerance beyond one pixel. */
import { expect, test } from "@playwright/test";
import { start } from "./servidor.ts";

const HEADED = ["painel", "projetos", "execucoes", "erros", "workflows", "fluxos", "agentes", "skills", "mcps", "loja", "loja/temas", "loja/agentes", "loja/skills", "loja/fluxos", "loja/mcps", "loja/meus-itens", "loja/criar-tema", "configuracoes", "configuracoes/aparencia", "configuracoes/backup", "configuracoes/conexoes", "configuracoes/diagnostico", "configuracoes/ias", "configuracoes/ferramentas", "ajuda", "novidades"];
type Seen = Readonly<{ icon: number[]; title: number[]; says: boolean; button: number; after: number; tabs: number; bar: number; under: number; controls: number[]; loose: string[]; off: string[]; wide: number; frame: Record<string, number[]> }>;
const SIZES = [[1093, 614], [1366, 768], [1920, 1080], [2560, 1440]] as const;
/** What the design measures: left, top, width and height. `x` counts from the right side, when the piece is there. */
const FRAME = (width: number, height: number, small: boolean): Record<string, number[]> => {
  const menu = small ? 60 : width <= 1400 ? 240 : 264, inner = menu - 20;
  return { barra: [0, 0, width, 48], marca: [0, 0, menu, 48], símbolo: [small ? 18 : 26, 12, 24, 24], alcinha: small ? [10, 90, inner, 36] : [menu - 46, 50, 36, 36],  menu: [0, 48, menu, height - 48], buscar: [10, 50, small ? inner : inner - 40, 36], primeiro: small ? [10, 134, inner, height <= 800 ? 32 : 34] : [14, 98, inner - 8, height <= 800 ? 32 : 34], folha: [menu, 48, width - menu, height - 48] };
};
test("toda tela segue a mesma régua, em quatro janelas, clara e escura", async ({ browser }) => {
  test.setTimeout(560_000);
  const server = await start(0, "padrao"), page = await browser.newPage();
  const send = async (path: string, body: unknown) => { const r = await fetch(`${server.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() as any; };
  const crooked: string[] = [];
  try {
    await send("settings", { setup: "feita", season: "off", motion: "off" });
    const project = await send("projects", { name: "Loja Aurora", description: "", workflowId: "implementacao", team: ["planejamento", "engenharia", "qualidade", "revisao"], allowAgents: false, checks: [], mainKind: "completo", parts: [], rootPath: "" });
    await send("incidents", { title: "Botão sem ação", detail: "Nada acontece.", projectId: project.id, severity: "medium" });
    for (const title of ["Cadastro", "Relatório"]) await send("runs", { projectId: project.id, title, objective: "x", criteria: "x", scenario: "success", mode: "simulation", pace: "decisao", requireApproval: true });
    for (const [width, height] of SIZES) for (const theme of ["light", "dark"]) {
      // The dark one changes only colours, so it is measured in the two windows of the owner, in one screen of each kind.
      if (theme === "dark" && width > 1366) continue;
      const name = `${width}${theme === "dark" ? " escura" : ""}`, small = width < 1100, head = height <= 680 ? 22 : 34, routes = theme === "dark" ? HEADED.filter(r => ["painel", "projetos", "execucoes", "erros", "workflows", "loja/agentes", "configuracoes", "ajuda"].includes(r)) : HEADED;
      await send("settings", { theme }); await page.setViewportSize({ width, height });
      const all = new Map<string, Seen>();
      for (const route of routes) {
        await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.locator(".page-head h1").waitFor(); await page.waitForTimeout(120);
        all.set(route, await page.evaluate((): Seen => {
          const at = (e: Element | null | undefined) => { const b = e?.getBoundingClientRect(); return b ? [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] : []; }, main = document.querySelector("main")!;
          const base = main.getBoundingClientRect().top, head = main.querySelector(".page-head")!, end = (e: Element | null) => e ? Math.round(e.getBoundingClientRect().bottom) : 0, top = (e: Element | null) => e ? Math.round(e.getBoundingClientRect().top) : 0;
          const tabs = main.querySelector(".studio-tabs"), bar = main.querySelector(".toolbar"), next = (e: Element | null) => { let n = e?.nextElementSibling ?? null; while (n && !n.getBoundingClientRect().height) n = n.nextElementSibling; return n; };
          const controls = [...bar?.querySelectorAll(".search input, .seg:not(.right) button, .seg.right, .pill, .icon, .secondary") ?? []].filter(e => e.getBoundingClientRect().width).map(e => Math.round(e.getBoundingClientRect().height));
          const loose = [...main.querySelectorAll<HTMLElement>("button, a[href]")].filter(e => { const s = getComputedStyle(e); return e.getBoundingClientRect().width && e.innerText.trim() && !e.closest("nav, .seg, th, .markdown, .doc-body, .code, summary") && s.backgroundColor === "rgba(0, 0, 0, 0)" && s.backgroundImage === "none" && !parseFloat(s.borderTopWidth) && s.boxShadow === "none" && !s.textDecorationLine.includes("underline") && !e.querySelector("svg, b, i, .mark"); }).map(e => e.innerText.trim());
          // A drawing alone in a frame is in the middle of it, and beside a text it is at the height of the text.
          const off = [...document.querySelectorAll("svg")].flatMap(svg => { const s = svg.getBoundingClientRect(), p = svg.parentElement!; if (!s.width || s.width > 60 || p.closest("svg, .sample, .art")) return []; const b = p.getBoundingClientRect(), c = getComputedStyle(p), framed = c.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(c.borderTopWidth) > 0, alone = !p.textContent!.trim() && [...p.children].filter(e => e.getBoundingClientRect().width).length === 1;
            const x = Math.abs(s.left + s.right - b.left - b.right) / 2, y = Math.abs(s.top + s.bottom - b.top - b.bottom) / 2; return alone && framed && (x > 1 || y > 1) || !alone && /^(BUTTON|A)$/.test(p.tagName) && b.height < 50 && y > 1.5 ? [`${p.tagName} ${p.className} ${p.textContent!.trim().slice(0, 20)}`] : []; });
          const bare = [...document.querySelectorAll<HTMLElement>("main button.icon")].filter(e => { const s = getComputedStyle(e); return e.getBoundingClientRect().width && !parseFloat(s.borderTopWidth); }).map(e => `${e.title || e.ariaLabel} sem moldura`);
          const box = (s: string) => at(document.querySelector(s)), frame = { barra: box(".title-bar"), marca: box(".mold-brand"), símbolo: box(".mold-brand .symbol"), alcinha: box(".mold-handle"), menu: box(".mold-menu"), buscar: box(".mold-find"), primeiro: box(".mold-group > a"), folha: box(".mold-page") };
          // The list of the menu shows whole in the window of the owner, and the foot never leaves the window.
          const list = document.querySelector(".mold-list")!; if (innerHeight >= 768 && list.scrollHeight > list.clientHeight) off.push("menu cortado"); if (Math.abs(innerHeight - 10 - document.querySelector(".mold-foot")!.getBoundingClientRect().bottom) > 1) off.push("pé do menu fora do lugar");
          for (const e of document.querySelectorAll(".mold-menu *")) if (e.getBoundingClientRect().right > document.querySelector(".mold-menu")!.getBoundingClientRect().right + 1) off.push(`sai do menu: ${e.className}`);
          return { frame, off: [...off, ...bare], icon: at(head.querySelector(".head-icon")).map((v, i) => i === 1 ? Math.round(v - base) : v), title: at(head.querySelector("h1")).slice(0, 2).map((v, i) => i === 1 ? Math.round(v - base) : v), says: !!head.querySelector("p")?.textContent?.trim(), button: end(head) - top(head), after: top(next(head)) - end(head), tabs: tabs ? top(tabs) : 0, bar: bar ? Math.round(bar.getBoundingClientRect().height) : 0, under: bar ? top(next(bar)) - end(bar) : 0, controls, loose, wide: document.documentElement.scrollWidth };
        }));
      }
      const model = all.get("painel")!, frame = FRAME(width, height, small), same = (route: string, what: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) crooked.push(`${route} em ${name}: ${what} ${JSON.stringify(a)}, e devia ser ${JSON.stringify(b)}`); };
      for (const [route, s] of all) {
        for (const [what, at] of Object.entries(frame)) if (at.some((v, i) => Math.abs(v - (s.frame[what]![i] ?? -9)) > 1)) crooked.push(`${route} em ${name}: ${what} em ${s.frame[what]!.join(", ")}, e o desenho diz ${at.join(", ")}`);
        same(route, "ícone do topo", s.icon, model.icon); same(route, "lugar do título", s.title, model.title); same(route, "altura do topo", s.button, model.button); same(route, "altura da folha ao ícone", s.icon[1], height <= 680 ? 18 : 26); same(route, "tamanho do ícone", s.icon.slice(2), [52, 52]); same(route, "distância do topo ao que vem depois", s.after, head);
        if (!s.says) crooked.push(`${route} em ${name}: sem frase de explicação`);
        if (s.wide > width) crooked.push(`${route} em ${name}: rola para o lado`);
        if (s.controls.some(h => h !== 40)) crooked.push(`${route} em ${name}: filtros com alturas ${s.controls.join(", ")}`);
        if (s.bar) { same(route, "altura da barra de filtros", s.bar, /^loja(?!\/criar)/.test(route) ? 90 : 40); same(route, "distância dos filtros ao conteúdo", s.under, 24); }
        for (const what of s.off) crooked.push(`${route} em ${name}: desenho fora do lugar, ${what}`);
        for (const text of s.loose) crooked.push(`${route} em ${name}: “${text}” parece só texto`);
      }
      if (theme === "light") for (const route of ["fluxos", "agentes", "skills", "mcps", "loja/meus-itens"]) same(route, "lugar das abas da Biblioteca", all.get(route)!.tabs, all.get("fluxos")!.tabs);
      if (process.env.HARNESS_FOTOS) for (const route of ["loja/agentes", "workflows", "projetos", "execucoes", "erros"]) { await page.goto(`${server.url}/#/${route}`); await page.reload(); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.HARNESS_FOTOS}/padrao-${width}-${theme}-${route.replace("/", "-")}.png` }); }
    }
  } finally { await page.close(); await server.close(); }
  expect([...new Set(crooked)]).toEqual([]);
});
