/** The robot that uses the screens: it clicks everything that only shows, opens or chooses, and says what a person would complain about. No AI, no quota. */
import type { Page } from "@playwright/test";

/** What decides, spends, erases, sends or leaves the program is never clicked. */
const NOT = /cancelar|apagar|excluir|remover|descartar|aprovar|recusar|trazer|enviar|mandar|avançar uma|continuar o|parar|interromper|começar|criar|salvar|guardar|instalar|ativar|baixar|exportar|copiar|abrir (?:a pasta|em|no|arquivo)|autorizar|rodar|testar|tentar|responder|desligar|ligar|usar|fechar o primorion|minimizar|maximizar|voltar|sair/i;
const SHOWS = 'main button[aria-pressed], main button[aria-expanded], main [role=tab], main [role=radio], main summary, main input[type=radio]';

type Seen = Readonly<{ n: number; name: string }>;

export async function walk(page: Page, route: string, open: (route: string) => Promise<void>, most = 60): Promise<string[]> {
  const wrong: string[] = [], failed = (e: Error) => wrong.push(`${route}: erro na página: ${e.message}`), done = new Set<string>();
  page.on("pageerror", failed);
  try {
    await open(route); await page.waitForTimeout(250);
    for (let i = 0; i < most; i++) {
      const next: Seen | undefined = (await page.evaluate(q => [...document.querySelectorAll<HTMLElement>(q)].map((e, n) => {
        const list = e.closest("[aria-label]:not(button)")?.getAttribute("aria-label") ?? "", name = (e.getAttribute("aria-label") ?? e.closest("label")?.textContent ?? e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
        const box = e.getBoundingClientRect(); return { n, name: `${list} > ${name}`, off: (e as HTMLButtonElement).disabled || e.getAttribute("aria-disabled") === "true" || !box.width || !box.height };
      }).filter(e => !e.off), SHOWS)).find(e => !done.has(e.name) && !NOT.test(e.name.split(" > ").at(-1)!));
      if (!next) break;
      done.add(next.name);
      const at = page.locator(SHOWS).nth(next.n), where = `${route}: “${next.name}”`;
      const held = await at.elementHandle(); if (!held) continue;
      await held.scrollIntoViewIfNeeded().catch(() => {});
      // Each bar goes to where a person would drag it: the piece in sight, near the end of the bar.
      const before = await held.evaluate(e => { let bar = e.parentElement; while (bar && !(bar.scrollWidth > bar.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(bar).overflowX))) bar = bar.parentElement; if (bar) { bar.dataset.robo = "1"; const b = bar.getBoundingClientRect(), r = e.getBoundingClientRect(); bar.scrollLeft += r.right - b.right + 8; } const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, bar: bar?.scrollLeft ?? null }; });
      // What the robot itself opened over the screen leaves with Esc, as it does for a person. What stays there is the problem.
      const clicked = await held.click({ timeout: 1500 }).catch(async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(150); await held.click({ timeout: 2500 }); }).then(() => true, (e: Error) => { wrong.push(`${where}: não dá para clicar: ${/intercepts pointer events/.test(e.message) ? `algo cobre: ${/(<[^>]{1,120}>)[^\n]*intercepts/.exec(e.message)?.[1] ?? ""}` : e.message.split("\n")[0]}`); return false; });
      if (!clicked) { await page.keyboard.press("Escape"); continue; }
      await page.waitForTimeout(220);
      const after = await held.evaluate(e => { const r = e.getBoundingClientRect(), bar = e.closest<HTMLElement>("[data-robo]"), b = bar?.getBoundingClientRect(); const out = { here: e.isConnected, left: r.left, top: r.top, bar: bar?.scrollLeft ?? null, hidden: Boolean(b && (r.right > b.right + 3 || r.left < b.left - 3) && r.width < b.width), wide: document.documentElement.scrollWidth - innerWidth, lost: document.activeElement === document.body, box: Boolean(document.querySelector("[role=dialog]")) }; if (bar) delete bar.dataset.robo; return out; });
      if (after.here && !after.box) {
        if (after.hidden) wrong.push(`${where}: sumiu da barra depois do clique`);
        if (before.bar && before.bar > 12 && after.bar !== null && after.bar < 2) wrong.push(`${where}: a barra voltou para o começo`);
        if (Math.abs(after.left - before.left) > 40) wrong.push(`${where}: andou ${Math.round(after.left - before.left)} px para o lado`);
        if (after.top < 0 || after.top > (page.viewportSize()?.height ?? 768)) wrong.push(`${where}: saiu da vista depois do clique`);
        if (after.lost) wrong.push(`${where}: o teclado perdeu o lugar`);
      }
      if (after.wide > 1) wrong.push(`${where}: a janela passou a rolar para o lado`);
      if (after.box) { await page.keyboard.press("Escape"); await page.waitForTimeout(120); }
      if (!(await page.evaluate(() => location.hash)).includes(route.split("/")[0]!)) await open(route);
    }
  } finally { page.off("pageerror", failed); }
  return wrong;
}
