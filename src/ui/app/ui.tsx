import { AI_NAME } from "../../catalog/ais.ts";
import { createPortal } from "react-dom";
import { createContext, Fragment, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "./nova/icons.tsx";
import { Tabs, type TabsProps } from "./nova/head.tsx";
import { api, type Project, type RunSummary, type State, type TestTotals } from "./api.ts";

export type Tone = "info" | "ok" | "warn" | "bad" | "idle";
export type App = Readonly<{
  state: State; refresh: () => Promise<void>; go: (path: string) => void;
  /** Runs a command, shows the outcome and refreshes. Returns false when it failed. */
  act: (work: () => Promise<unknown>, done?: string) => Promise<boolean>;
  busy: boolean; /** Something was not saved. In words: what is asked before leaving the screen. */ setDirty: (dirty: boolean | string) => void;
}>;
export const AppContext = createContext<App | null>(null);
export const useApp = (): App => useContext(AppContext)!;

export const RUN_STATE: Record<string, readonly [string, Tone]> = {
  PENDING: ["Não iniciado", "idle"], PLANNING: ["Planejando", "info"], EXECUTING: ["Trabalhando", "info"], VALIDATING: ["Em testes", "info"],
  REVIEWING: ["Em revisão", "info"], RETRY_WAIT: ["Correção", "warn"], VERIFYING: ["Verificando", "info"], AWAITING_APPROVAL: ["Aguarda aprovação", "warn"],
  BLOCKED: ["Bloqueado", "warn"], COMPLETED: ["Concluído", "ok"], CANCELLED: ["Cancelado", "idle"],
};
export const STAGE_STATE: Record<string, readonly [string, Tone]> = {
  RUNNING: ["Em curso", "info"], SUCCEEDED: ["Concluída", "ok"], FAILED: ["Falhou", "bad"], UNKNOWN: ["Incerta", "warn"], REJECTED: ["Reprovada", "bad"],
};
export const POLICY: Record<string, readonly [string, Tone]> = { allow: ["Permitido", "ok"], approval: ["Mediante aprovação", "warn"], deny: ["Negado", "bad"] };
export const SEVERITY: Record<string, readonly [string, Tone]> = { critical: ["Crítico", "bad"], high: ["Alto", "bad"], medium: ["Médio", "warn"], low: ["Baixo", "idle"] };
export const PROVIDER: Record<string, string> = AI_NAME;
export const isLive = (run: Pick<RunSummary, "state">) => !["COMPLETED", "CANCELLED"].includes(run.state);

export const clockTime = (at: number) => new Date(at).toLocaleTimeString("pt-BR");
export const dateTime = (at: number) => new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} dias`;
}
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const initials = (name: string) => (name.match(/[\p{L}\p{N}]+/gu) ?? ["?"]).slice(0, 2).map((w, _, all) => all.length > 1 ? w[0] : w.slice(0, 2)).join("").toUpperCase();
export const dollars = (n: number) => `US$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pct = (t: TestTotals) => t.total ? Math.floor((t.passed / t.total) * 100) : 0;

export function Badge({ tone = "idle", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function StateBadge({ of, map = RUN_STATE }: { of: string; map?: Record<string, readonly [string, Tone]> }) {
  const [label, tone] = map[of] ?? [of, "idle" as Tone];
  return <Badge tone={tone}>{label}</Badge>;
}
export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{(title || action) && <header className="card-head"><h2>{title}</h2>{action}</header>}{children}</section>;
}
const SCREENS: Readonly<Record<string, string>> = { "": "Início", painel: "Painel", projetos: "Projetos", execucoes: "Pedidos", conversas: "Conversas", workflows: "Estúdio", fluxos: "Fluxos, na Biblioteca", agentes: "Agentes, na Biblioteca", skills: "Skills, na Biblioteca", mcps: "MCPs, na Biblioteca", loja: "Loja", erros: "Erros e aprendizado", diagnostico: "Diagnóstico", configuracoes: "Configurações", "configuracoes/ias": "Configurações, IAs", "configuracoes/diagnostico": "Configurações, Diagnóstico", "configuracoes/ferramentas": "Configurações, Ferramentas", "configuracoes/aparencia": "Configurações, Aparência", "configuracoes/atualizacao": "Configurações, Atualização", ajuda: "Ajuda", novidades: "Novidades" };
export const leadsTo = (path: string) => `Abre a tela ${SCREENS[path] ?? SCREENS[path.split("/")[0]!] ?? "seguinte"}`;
/* The one way of leading somewhere (vault, Design, "Botões, links e setas"): an arrow to the right goes to another screen, an arrow
 * going up leaves the program, and the hover says where. What does something here is a button without an arrow. */
export function Go({ to, children, kind = "secondary", before, label }: { to: string; children: ReactNode; kind?: "secondary" | "primary"; before?: () => void; label?: string }) {
  const { go } = useApp();
  return <button type="button" className={`${kind} go`} title={leadsTo(to)} aria-label={label} onClick={() => { before?.(); go(to); }}>{children}<Icon name="forward" /></button>;
}
/** The name of something, in a sentence or in a table, that opens it. */
export function Ref({ to, children }: { to: string; children: ReactNode }) {
  const { go } = useApp();
  return <button type="button" className="ref" title={leadsTo(to)} onClick={() => go(to)}>{children}<Icon name="forward" /></button>;
}
export const Out = ({ href, children }: { href: string; children: ReactNode }) => <a className="secondary go" href={href} target="_blank" rel="noreferrer" title={`Abre no navegador: ${href.replace(/^https?:\/\/|\/.*$/g, "")}`}>{children}<Icon name="leave" /></a>;
/** The sections that the open page of the new Configurações shows. Null: every section, as always. */
export const Sections = createContext<readonly string[] | null>(null);
/** A card whose title stays when it is closed. The choice is saved, so it holds after a restart. */
export function Fold({ id, title, note, action, children }: { id: string; title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const { state, refresh } = useApp(), only = useContext(Sections);
  const closed = (state.settings.closed ?? "").split(",").filter(Boolean);
  const [shut, setShut] = useState<boolean | null>(null);
  const hidden = shut ?? closed.includes(id);
  const toggle = () => { setShut(!hidden); void api("preferences", { box: id, closed: !hidden }).then(refresh, () => setShut(null)); };
  if (only) return only.includes(id) ? <section className="card"><header className="card-head"><div><h2>{title}</h2>{note && <small className="muted">{note}</small>}</div>{action}</header>{children}</section> : null;
  return <section className="card fold"><header className="card-head"><button className="fold-head" aria-expanded={!hidden} onClick={toggle}><span><h2>{title}</h2>{note && <small>{note}</small>}</span><span className="opens" aria-hidden="true"><Icon name="down" /></span></button>{!hidden && action}</header>{!hidden && children}</section>;
}
/** The name of an AI in a list where one is chosen, with what it lacks. `talk`: the choice is only for a conversation. */
export const aiChoice = (real: State["real"], id: string, talk = false) => { const ai = real.ais.find(a => a.id === id), lacks = ai?.signedOut ? "falta entrar na conta" : ai?.ready && !ai.approved && !talk ? "só conversa" : ""; return `${PROVIDER[id]}${lacks ? ` (${lacks})` : ""}`; };
/** The AIs real runs may use now, by name: ready and approved for projects. */
export const readyNames = (real: State["real"]) => real.ais.filter(a => a.ready && a.approved).map(a => aiChoice(real, a.id));
/** The top of every screen, always the same: what it is, one sentence about it, the buttons at the right and, under it, the tabs.
 * `mark`: the mark of a project in the place of the icon. Then the top is smaller, and a long name stays in one line, whole in the hint. */
export function Head({ title, sub, icon, mark, kind = "", tabs, children }: { title: string; sub: ReactNode; icon?: IconName; mark?: ReactNode; /** The class of the colour, as `k-flow`. */ kind?: string; tabs?: TabsProps; children?: ReactNode }) {
  if (useContext(Sections)) return null;
  return <><header className={`page-head ${mark ? "mold-item" : ""} ${kind}`}>{mark ?? (icon && <span className="head-icon" aria-hidden="true"><Icon name={icon} /></span>)}<div className="head-text"><h1 title={mark ? title : undefined}>{title}</h1><p>{sub}</p></div><div className="row">{children}</div></header>{tabs && <Tabs {...tabs} />}</>;
}
export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note: string; tone: Tone }) {
  return <section className="card stat"><span>{label}</span><strong className={`t-${tone}`}>{value}</strong><small>{note}</small></section>;
}
export function Avatar({ name, large }: { name: string; large?: boolean }) {
  return <span className={`avatar ${large ? "large" : ""}`} aria-hidden="true">{initials(name)}</span>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}
export function Tests({ tests }: { tests: TestTotals }) {
  return <div className="meter" role="img" aria-label={`${tests.passed} de ${tests.total} testes passaram`}><i style={{ width: `${pct(tests)}%` }} /></div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>;
}
/** Beside a button that waits for something: what is missing, by the name of each field. A button is never off without saying why. */
export type Lack = string | Readonly<{ text: string; /** The place of the box that solves it. */ at: string }>;
/** Takes the person to the place and lights it up. */
export function showPlace(at: string): void {
  const place = document.querySelector<HTMLElement>(`[data-lugar="${at}"]`); if (!place) return;
  place.scrollIntoView({ block: "center", behavior: document.documentElement.hasAttribute("data-still") ? "auto" : "smooth" }); place.classList.remove("called"); void place.offsetWidth; place.classList.add("called"); setTimeout(() => place.classList.remove("called"), 2200);
  place.querySelector<HTMLElement>("textarea, input, button, select")?.focus({ preventScroll: true });
}
export function Lacks({ of }: { of: readonly (Lack | false | undefined)[] }) {
  const all = of.filter((n): n is Lack => !!n);
  return all.length ? <small className="lacks" role="status"><b>Falta:</b> {all.map((l, i) => <Fragment key={i}>{i ? i === all.length - 1 ? " e " : ", " : ""}{typeof l === "string" ? l : <button type="button" className="lack-go" onClick={() => showPlace(l.at)}>{l.text}</button>}</Fragment>)}.</small> : null;
}
export function Input({ label, hint, value, onChange, max = 200, placeholder, type = "text" }: { label: string; hint?: string; value: string; onChange: (v: string) => void; max?: number; placeholder?: string; type?: string }) {
  return <Field label={label} hint={hint}>{id => <input id={id} type={type} value={value} maxLength={max} placeholder={placeholder} onChange={e => onChange(e.target.value)} />}</Field>;
}
export function Area({ label, hint, value, onChange, max = 4000, rows = 3, placeholder }: { label: string; hint?: string; value: string; onChange: (v: string) => void; max?: number; rows?: number; placeholder?: string }) {
  return <Field label={label} hint={hint}>{id => <textarea id={id} rows={rows} style={{ "--rows": rows } as CSSProperties} value={value} maxLength={max} placeholder={placeholder} onChange={e => onChange(e.target.value)} />}</Field>;
}
export function Select<T extends string>({ label, hint, value, onChange, options }: { label: string; hint?: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return <Field label={label} hint={hint}>{id => <select id={id} value={value} onChange={e => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>;
}
export function Checks({ label, options, value, onChange, empty }: { label: string; options: readonly (readonly [id: string, name: string, about?: string])[]; value: readonly string[]; onChange: (v: string[]) => void; empty: string }) {
  return <fieldset className="checks"><legend>{label}</legend>
    {options.map(([id, name, about]) => <label key={id} className={about ? "about" : ""}><input type="checkbox" checked={value.includes(id)} onChange={e => onChange(e.target.checked ? [...value, id] : value.filter(v => v !== id))} />{about ? <span>{name}<small>{about}</small></span> : name}</label>)}
    {!options.length && <small>{empty}</small>}</fieldset>;
}

/* The open boxes, from the first to the one in front. What is behind them cannot be used, except the buttons of the window: whatever is open,
 * the person can still minimize, maximize, move and close it. A native modal would hold the whole page, and the bar is part of the page. */
const boxes: HTMLElement[] = [];
function holdBehind(): void {
  const open = boxes.length > 0;
  document.documentElement.toggleAttribute("data-modal", open);
  for (const e of document.querySelectorAll<HTMLElement>("#root > :not(.title-bar, .toast, .doing, .sr), .title-bar :is(.mold-brand, .mold-handle, .mold-way, .mold-busy)")) if (!e.matches(".toast")) e.inert = open;
  boxes.forEach((e, i) => { e.inert = i < boxes.length - 1; });
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const layer = useRef<HTMLDivElement>(null), ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [closing, setClosing] = useState(false);
  useLayoutEffect(() => {
    const mine = layer.current!, before = document.activeElement as HTMLElement | null;
    boxes.push(mine); ref.current!.show(); holdBehind(); ref.current!.querySelector<HTMLElement>("[data-first]")?.focus();
    const key = (e: globalThis.KeyboardEvent) => { if (e.key !== "Escape" || boxes.at(-1) !== mine || (e.target as Element).matches?.("select:open")) return; e.preventDefault(); e.stopPropagation(); setClosing(true); };
    addEventListener("keydown", key, true);
    return () => { removeEventListener("keydown", key, true); boxes.splice(boxes.indexOf(mine), 1); holdBehind(); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  // It leaves as it came. The parent takes it away after that.
  const later = useRef(onClose); later.current = onClose;
  useEffect(() => { if (!closing) return; const timer = setTimeout(() => { setClosing(false); later.current(); }, document.documentElement.hasAttribute("data-still") ? 0 : 130); return () => clearTimeout(timer); }, [closing]);
  /** A click outside closes too. Who began and ended it there, and only there: selecting a text and letting go outside does not. With something written, it asks. */
  const outside = useRef(false), wrote = useRef(false);
  return createPortal(<div ref={layer} className={`modal-layer nova ${closing ? "closing" : ""}`} onPointerDown={e => { outside.current = e.target === layer.current; }} onClick={e => { if (e.target !== layer.current || !outside.current || boxes.at(-1) !== layer.current) return; if (!wrote.current) setClosing(true); else void sure({ title: "Fechar esta caixa?", text: "O que você escreveu nela pode se perder.", yes: "Fechar", no: "Continuar escrevendo" }).then(ok => { if (ok) setClosing(true); }); }} onInput={e => { if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement && !["checkbox", "radio", "search", "range"].includes(e.target.type)) wrote.current = true; }}><dialog ref={ref} className={`${wide ? "wide" : ""} ${closing ? "closing" : ""}`} aria-modal="true" aria-labelledby={id}>
    <header className="card-head"><h2 id={id}>{title}</h2><button type="button" className="icon" aria-label="Fechar" onClick={() => setClosing(true)}>✕</button></header>{children}</dialog></div>, document.body);
}
type Doubt = Readonly<{ title: string; text: string; yes: string; no?: string }>;
let doubt: ((d: Doubt, answer: (ok: boolean) => void) => void) | null = null;
/** Asks before something is lost, in a box of the Primorion and never in one of the browser. Closing it is a “no”. */
export const sure = (d: Doubt): Promise<boolean> => new Promise(answer => { if (doubt) doubt(d, answer); else answer(false); });
/** One in the whole program, beside the screen: the question stays even when the screen that asked changes. */
export function Doubts() {
  const [now, setNow] = useState<Readonly<{ d: Doubt; answer: (ok: boolean) => void }> | null>(null), open = useRef(now); open.current = now;
  useEffect(() => { doubt = (d, answer) => { if (open.current) answer(false); else setNow({ d, answer }); }; return () => { doubt = null; }; }, []);
  if (!now) return null;
  const end = (ok: boolean) => { setNow(null); now.answer(ok); };
  return <Dialog title={now.d.title} onClose={() => end(false)}><div className="stack">{now.d.text.split("\n\n").map(t => <p key={t}>{t}</p>)}<footer className="row end"><button type="button" className="ghost" data-first onClick={() => end(false)}>{now.d.no ?? "Voltar"}</button><button type="button" className="danger" onClick={() => end(true)}>{now.d.yes}</button></footer></div></Dialog>;
}
/** A confirmation that records why the operator decided. */
export function ReasonDialog({ title, body, label, confirm, danger, optional, onClose, onConfirm }: { /** The button works without anything written. */ optional?: boolean; title: string; body: ReactNode; label: string; confirm: string; danger?: boolean; onClose: () => void; onConfirm: (reason: string) => Promise<boolean> }) {
  const [reason, setReason] = useState("");
  const { busy } = useApp();
  return <Dialog title={title} onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); void onConfirm(reason).then(ok => { if (ok) onClose(); }); }}>
    <div className="prose">{body}</div><Area label={optional ? `${label} (opcional)` : label} value={reason} onChange={setReason} max={1000} />
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={[!optional && !reason.trim() && label]} /><button className={danger ? "danger" : "primary"} disabled={busy || (!optional && !reason.trim())}>{confirm}</button></footer>
  </form></Dialog>;
}

export const projectName = (projects: readonly Project[], id: string | null) => projects.find(p => p.id === id)?.name ?? "Sem projeto";

/** Small, safe Markdown subset. Text only: nothing is injected as HTML and links are not active. */
export { Markdown } from "./markdown.tsx";
