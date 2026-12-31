import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { State } from "../api.ts";
import { versionName } from "./releases.tsx";
import { STORE } from "../../../catalog/store.ts";
import { isParked, Mark, recentProjects, waitOf } from "./common.tsx";
import { toRenew } from "./ias-reativar.tsx";
import { situationOf } from "./situacao.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { foldMenu, leaveMenu, MENU, PARTS, useMenu, type Item } from "./menu.ts";
import { Search } from "./search.tsx";
import "./nova.css";
import "./motion.css";
import { dressed, edgeOf } from "./dress.tsx";
import "./season.css";
import "./newyear.css";
import "./wear.css";
import "./bonequinhos.css";
import "./mold.css";
import { isStill } from "./still.ts";
import { Skeleton } from "./motion.tsx";

/** The class that carries the colour of each kind. */
const KINDS: Readonly<Record<string, string>> = { workflows: "k-flow", fluxos: "k-flow", agentes: "k-agent", skills: "k-skill", mcps: "k-mcp" };
/** Every screen of the Biblioteca. “Meus itens” is there too, even with an address of the Loja. */
const inLibrary = (page: string, id: string | undefined) => ["fluxos", "agentes", "skills", "mcps"].includes(page) || (page === "loja" && id === "meus-itens");
export const TITLES: Record<string, string> = { "": "Início", painel: "Painel", projetos: "Projetos", execucoes: "Pedidos", erros: "Erros e aprendizado", workflows: "Estúdio", fluxos: "Fluxos", agentes: "Agentes", skills: "Skills", mcps: "MCPs", loja: "Loja", diagnostico: "Diagnóstico", configuracoes: "Configurações", ajuda: "Ajuda", novidades: "Novidades", conversas: "Conversas" };

/** The free space of the menu, with the scene resting on its floor. Too little space, no scene. */
function SideRoom({ least = 96, children }: { least?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [fits, setFits] = useState(false);
  useEffect(() => { const watch = new ResizeObserver(([box]) => setFits(box!.contentRect.height >= least)); watch.observe(ref.current!); return () => watch.disconnect(); }, []);
  return <div ref={ref} className="side-room">{fits && children}</div>;
}
/** The foot of the menu: one button that opens, upwards, what is about the program and not about the work. */
function Foot({ page, id, state, noAi }: { page: string; id: string | undefined; state: State; noAi: boolean }) {
  // Until the person opens the news of this version, the menu keeps saying that there is something to see.
  const unread = page !== "novidades" && !!state.settings.seen && state.settings.read !== state.version;
  const [open, setOpen] = useState(false), box = useRef<HTMLElement>(null), problems = state.problems ?? [], news = state.program && state.update && ["newer", "downloading", "ready"].includes(state.update.state) ? state.update.latest : null;
  const checking = page === "diagnostico" || (page === "configuracoes" && id === "diagnostico"), here = checking || ["configuracoes", "ajuda", "novidades"].includes(page);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>(".mold-more a")?.focus();
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const all = [...box.current!.querySelectorAll<HTMLElement>(".mold-more a")]; e.preventDefault(); all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    };
    addEventListener("pointerdown", out); addEventListener("focusin", out); addEventListener("keydown", key);
    return () => { removeEventListener("pointerdown", out); removeEventListener("focusin", out); removeEventListener("keydown", key); };
  }, [open]);
  const link = (to: string, icon: IconName, label: string, now: boolean, extra?: ReactNode) => <a href={`#/${to}`} aria-current={now ? "page" : undefined} onClick={() => setOpen(false)}><Icon name={icon} /><span>{label}</span>{extra}</a>;
  return <nav className="mold-foot" aria-label="Programa" ref={box}>{open && <div className="mold-more" id="menu-do-programa">
      {link("configuracoes", "gear", "Configurações", page === "configuracoes" && !checking)}{link("configuracoes/diagnostico", "tools", "Diagnóstico", checking, problems.length > 0 && <em className="mold-number" title={problems.join(" ")}>{problems.length}</em>)}
      {link("ajuda", "help", "Ajuda", page === "ajuda")}{link("novidades", "spark", "Novidades", page === "novidades", unread && <em className="mold-number mold-news" title="Você ainda não viu o que mudou nesta versão">novo</em>)}{news && link("configuracoes/atualizacao", "download", `Atualizar para a ${news}`, false)}</div>}
    <button className={here ? "mold-link mold-here" : "mold-link"} aria-expanded={open} aria-controls="menu-do-programa" aria-label="Configurações, diagnóstico, ajuda e novidades" title={!open ? `Mais opções${state.version ? `. Versão ${versionName(state.version)}` : ""}` : undefined} onClick={() => setOpen(!open)}><Icon name="more" /><span className="mold-both"><span>Mais opções{unread && !open && <em className="mold-news" title={NEWS}>novo</em>}{problems.length > 0 && !open && <em className="mold-number" title={problems.join(" ")}>{problems.length}</em>}</span>{state.version && <small>Versão {versionName(state.version).replace(", em teste", ", teste")}</small>}</span>
      {noAi && !open && <i className="mold-dot mold-warn mold-lacks" title="Falta ativar uma IA" />}{unread && !noAi && !open && <em className="mold-news mold-tiny" title={NEWS} />}{problems.length > 0 && !open && <em className="mold-number mold-tiny" title={problems.join(" ")}>{problems.length}</em>}<Icon name={open ? "down" : "up"} /></button></nav>;
}
/** How many items came to the Loja since the person was there. The first time, everything was already there. */
const SEEN = "primorion-loja-vista";
function useNews(there: boolean): number {
  const count = () => { try { const kept = localStorage.getItem(SEEN); if (kept === null || there) { localStorage.setItem(SEEN, STORE.map(i => i.id).join(" ")); return 0; } const seen = new Set(kept.split(" ")); return STORE.filter(i => !seen.has(i.id)).length; } catch { return 0; } };
  const [many, setMany] = useState(count); useEffect(() => setMany(count()), [there]);
  return many;
}
/** What a project asks for, said with a shape, a colour and words. The error comes first, then what waits, then what works. */
function stateOf({ runs, real }: State, projectId: string): readonly [className: string, text: string] | null {
  const mine = runs.filter(r => r.projectId === projectId);
  const kinds = new Set(mine.map(r => situationOf(r, real).kind));
  if (kinds.has("problema")) return ["mold-bad", "Deu problema"];
  if (mine.some(isParked)) return ["mold-warn", "Parado, esperando você continuar"];
  if (kinds.has("espera")) return ["mold-warn", "Espera você"];
  return mine.some(r => r.working) ? ["mold-going", "Uma IA trabalha aqui agora"] : null;
}
const FOLDED = "primorion-menu-recentes";
/** The list of the menu: groups with a line between them, and the Loja by itself at the end. What the groups have comes from menu.ts. */
function useList({ page, id, state, mini }: { page: string; id: string | undefined; state: State | null; mini: boolean }) {
  const library = inLibrary(page, id), shop = page === "loja" && !library, news = useNews(shop), errors = state?.incidents.filter(i => i.state !== "resolved").length ?? 0, waiting = state?.runs.filter(waitOf).length ?? 0;
  // One list open at a time: in the Biblioteca it is the one of the Biblioteca, and anywhere else, the projects.
  const [shut, setShut] = useState(() => { try { return localStorage.getItem(FOLDED) === "fechados"; } catch { return false; } }), [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [library]);
  const open = picked ?? (library ? "library" : shut ? "" : "projects"), turn = (list: string) => { const on = open !== list; setPicked(on ? list : ""); if (list === "projects" && !library) { setShut(!on); try { localStorage.setItem(FOLDED, on ? "" : "fechados"); } catch { /* it holds until the page closes */ } } };
  const projects = state ? recentProjects(state).slice(0, 4) : [], shown = open === "projects" ? projects : [], parts = open === "library" ? PARTS : [];
  const link = (to: string, icon: ReactNode, label: string, now: boolean, extra?: ReactNode, more = "") => <a key={to} className="mold-link" href={`#/${to}`} title={mini ? `${label}${more && `: ${more}`}` : undefined} aria-label={mini ? `${label}${more && `, ${more}`}` : undefined} aria-current={now ? "page" : undefined}>{icon}<span>{label}</span>{extra}</a>;
  const at = page === "loja" && id === "meus-itens" ? "loja/meus-itens" : page, here = (i: Item) => i.under === "library" ? library && !parts.some(p => p.to === at) : i.to === "projetos" ? page === "projetos" && !shown.some(p => p.id === id) : page === i.to || !i.to && page === "conversas";
  const item = (i: Item) => {
    const n = i.counts === "waiting" ? waiting : i.counts === "errors" ? errors : 0, said = i.counts === "waiting" ? "esperando você" : n === 1 ? "erro aberto" : "erros abertos";
    const folds = i.under === "projects" ? projects.length > 0 : i.under === "library", on = open === i.under;
    const own = link(i.to, <Icon name={i.icon} />, i.label, here(i), n > 0 && <em className="mold-number" title={`${n} ${said}`}>{n}</em>, n ? `${n} ${said}` : "");
    return <Fragment key={i.to}>{folds ? <div className="mold-row">{own}<button className="mold-fold" aria-expanded={on} aria-label={i.under === "projects" ? "Projetos recentes no menu" : "Partes da Biblioteca no menu"} title={`${on ? "Esconder" : "Mostrar"} ${i.under === "projects" ? "os recentes" : "as partes da Biblioteca"}`} onClick={() => turn(i.under!)}><Icon name={on ? "down" : "right"} /></button></div> : own}
      {i.under === "projects" && shown.length > 0 && <div className="mold-sub mold-recent" role="group" aria-label="Projetos recentes">{shown.map(p => { const s = stateOf(state!, p.id); return link(`projetos/${p.id}`, <Mark project={p} />, p.name, page === "projetos" && id === p.id, s && <><i className={`mold-dot ${s[0]}`} title={s[1]} /><i className="unseen">, {s[1]}</i></>, s?.[1]); })}</div>}
      {i.under === "library" && parts.length > 0 && <div className="mold-sub" role="group" aria-label="Partes da Biblioteca">{parts.map(p => link(p.to, <Icon name={p.icon} />, p.label, at === p.to))}</div>}</Fragment>;
  };
  return <div className="mold-list">{MENU.map((g, n) => <div key={n} className="mold-group">{g.title && <div className="mold-title"><span>{g.title}</span></div>}{g.items.map(item)}</div>)}<div className="mold-group">{link("loja", <Icon name="store" />, "Loja", shop, news > 0 && <em className="mold-news" title="Chegaram desde a sua última visita">{news} {news === 1 ? "novo" : "novos"}</em>, news ? `${news} ${news === 1 ? "item novo" : "itens novos"}` : "")}</div></div>;
}
/** The content takes the focus only when asked with the keyboard. If it could always take it, a click in an empty place would give it, and the next key would draw a line around the whole screen. */
const reach = (main: HTMLElement | null) => {
  if (!main) return; main.tabIndex = -1; main.focus();
  const off = () => { main.removeAttribute("tabindex"); main.removeEventListener("blur", off); removeEventListener("pointerdown", off, true); }; main.addEventListener("blur", off); addEventListener("pointerdown", off, true);
};
/** Over the screen of before, only when the next one takes long enough to notice. */
const Coming = ({ title }: { title: string }) => <div className="mold-coming"><b>{title}</b><Skeleton kind="items" rows={4} label={`Abrindo ${title}`} /></div>;
const NEWS = "Esta versão tem novidades que você ainda não viu. O aviso some quando você abrir “Novidades”.";
/** What counts as the same screen. The filters of the Loja are one, and so is a list with a box open over it: opening a box never makes the screen arrive again, blink or go back to its top. */
export const screenOf = (page: string, id: string | undefined): string => page === "loja" && !(id && /^(criar-tema|meus-itens|editar-.*)$/.test(id)) ? "loja" : ["", "novidades", "configuracoes", "diagnostico", "conversas"].includes(page) ? page
  : page === "mcps" && id?.startsWith("conectar-") || page === "projetos" && (id === "novo" || id === "pasta") || page === "execucoes" && id && /^(nova|esperando|andando|encerrados)$/.test(id) ? `${page}/` : `${page}/${id ?? ""}`;
/** What is around every screen: the menu, the way back and the notices. */
export function Frame({ page, id, there, state, offline, children, notices, remind }: { /** The AIs that have to be activated again, with their button. */ remind?: ReactNode; page: string; id: string | undefined; /** The screen that is drawn. For a moment after a click it is still the one of before. */ there: Readonly<{ page: string; id: string | undefined }>; state: State | null; offline: boolean; children: ReactNode; notices: ReactNode }) {
  const size = useMenu(), mini = size === "small", [searching, setSearching] = useState(false), side = useRef<HTMLElement>(null);
  // Real work needs one AI that can open the projects. Until there is one, the menu remembers it, except where the Início already says it.
  const renew = !!state && toRenew(state).length > 0;
  const noAi = !!state && !state.real.ais.some(a => a.ready && a.approved);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // In a document, Ctrl+B and Ctrl+K are of the text.
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || "modal" in document.documentElement.dataset) return;
      const letter = e.key.toLowerCase(); if (letter === "b") { e.preventDefault(); foldMenu(); } else if (letter === "k") { e.preventDefault(); setSearching(true); }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, []);
  // Open over the screen, it leaves with a choice, a click outside or Esc.
  useEffect(() => leaveMenu(), [page, id]);
  useEffect(() => {
    if (size !== "over") return;
    const out = (e: Event) => { if (!side.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-fold]")) leaveMenu(); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") leaveMenu(); };
    addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); };
  }, [size]);
  const screen = screenOf(there.page, there.id),
    // Between the parts of the Biblioteca the top and the tabs stay: nothing covers them while the other part comes.
    coming = screenOf(page, id) !== screen && !(inLibrary(page, id) && inLibrary(there.page, there.id));
  const wear = dressed(state), air = wear("air"), garland = wear("garland"), scene = wear(mini ? "mini" : "side"), crowd = wear("crowd"), edge = edgeOf(wear("card"));
  const list = useList({ page, id, state, mini });
  return <div className="shell nova"><a className="skip" href="#conteudo" onClick={e => { e.preventDefault(); reach(document.querySelector("main")); }}>Ir para o conteúdo</a>
    <aside className="mold-menu" ref={side}>{garland && !mini && <garland.Draw still={garland.still} />}
      <div className="mold-first"><button className="mold-find" aria-label="Buscar" aria-keyshortcuts="Control+K" title={mini ? "Buscar (Ctrl K)" : "Buscar projetos, pedidos e telas"} disabled={!state} onClick={() => { leaveMenu(); setSearching(true); }}><Icon name="search" /><span>Buscar</span><kbd>Ctrl K</kbd></button>
        <button className="mold-handle" data-fold onClick={foldMenu} aria-expanded={!mini} aria-keyshortcuts="Control+B" aria-label={mini ? "Abrir o menu" : "Recolher o menu"} title={`${mini ? "Abrir" : "Recolher"} o menu (Ctrl B)`}><Icon name="fold" /></button></div>
      <nav className="mold-nav" aria-label="Principal">{list}{scene ? <SideRoom key={mini ? "mini" : "side"} {...(mini ? { least: 76 } : {})}><scene.Draw still={scene.still} /></SideRoom> : <div className="mold-room" />}
        {renew && !!page && !mini && remind}{noAi && !renew && !!page && !mini && <div className="mold-remind"><p><b>Falta ativar uma IA</b>Sem ela, dá para olhar e simular.</p><a className="secondary" href="#/comecar/ia">Escolher a minha IA</a></div>}</nav>
      {state && <Foot page={page} id={id} state={state} noAi={(noAi || renew) && mini} />}</aside>
    <div className={`body mold-page ${crowd ? "season-first" : ""} ${edge.className}`} style={edge.style}>{air && <air.Draw still={air.still || isStill(state?.settings.motion)} />}{crowd && <crowd.Draw still={crowd.still} />}<main id="conteudo">{notices}<div key={screen} className={`page arrive ${KINDS[there.page] ?? ""}`}>{children}</div></main>{coming && <Coming title={TITLES[page] ?? ""} />}</div>
    {searching && state && <Search state={state} onClose={() => setSearching(false)} />}</div>;
}
