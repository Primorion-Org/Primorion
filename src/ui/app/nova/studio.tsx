/** The Estúdio: the top shared by its screens, the drawings of who works in it, and the shelf of the flows. */
import { useSyncExternalStore, useState, type ReactNode } from "react";
import { api } from "../api.ts";
import { Dialog, plural, PROVIDER, StateBadge, useApp } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { ExportButton, FromFile } from "./installer.tsx";
import { changedOf, findFlows, FLOW_GROUPS, flowItems, FlowMini, FlowSeal, UNSAVED, UNSAVED_WHY, usesOf, type FlowFrom, type FlowItem } from "./flows.tsx";
import { Leaving, leaveWord, own, Seal, SealHelp, sealOf, type Own } from "./own.tsx";
import { PieceTile, roleOf } from "./piece.tsx";
import { USE, UseInProject } from "./flows-use.tsx";
import { useView, ViewSwitch } from "./view.tsx";
import { Explain } from "./explain.tsx";
import "./studio.css";

/** What the person has, in the Biblioteca. The Estúdio is only the place to draw. */
const TABS = [["fluxos", "Fluxos", "flow"], ["agentes", "Agentes", "people"], ["skills", "Skills", "book"], ["mcps", "MCPs", "box"], ["loja/meus-itens", "Meus itens", "list"]] as const satisfies readonly (readonly [string, string, IconName])[];
export type StudioTab = "workflows" | (typeof TABS)[number][0];
const SAID: Readonly<Record<StudioTab, string>> = {
  workflows: "Desenhe o caminho do trabalho.", fluxos: "Os caminhos de trabalho que você tem. Cada projeto usa um deles.",
  agentes: "Cada agente é um papel no trabalho: quem planeja, quem escreve, quem revisa.", skills: "Instruções prontas que um agente segue em um tipo de trabalho.",
  mcps: "Ligam os agentes a outros programas deste computador ou da internet.", "loja/meus-itens": "O que você instalou, o que criou e o que veio com o programa.",
};
/** The same top as every other screen: its name, one sentence about the open part and what can be done there. The parts come under it, always in the same place. */
export function StudioHead({ on, children }: { on: StudioTab; children?: ReactNode }) {
  // The tab lights at the click, before its part is drawn.
  const hash = useSyncExternalStore(wake => { addEventListener("hashchange", wake); return () => removeEventListener("hashchange", wake); }, () => location.hash.slice(2)), lit = TABS.find(([key]) => hash === key || hash.startsWith(`${key}/`))?.[0] ?? on, draw = on === "workflows";
  return <><header className={draw ? "page-head fls-draw" : "page-head"}><span className="head-icon" aria-hidden="true"><Icon name={draw ? "studio" : "layers"} /></span><div className="head-text"><h1>{draw ? "Estúdio" : "Biblioteca"}{!draw && <span className="unseen">: {TABS.find(t => t[0] === on)![1]}</span>}</h1><p>{SAID[on]}</p></div><div className="row">{children}</div></header>
    {!draw && <nav className="studio-tabs" aria-label="Partes da Biblioteca">{TABS.map(([key, name, icon]) => <a key={key} href={`#/${key}`} title={SAID[key]} aria-current={key === lit ? "page" : undefined}><Icon name={icon} />{name}</a>)}</nav>}
    {on !== "workflows" && hash === on && <Explain of={on} />}</>;
}

const FROM = [["", "Todos"], ["fabrica", "Do Primorion"], ["loja", "Da Loja"], ["voce", "Criados por mim"], ["arquivo", "De arquivo"]] as const;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
type Note = Readonly<{ text: string; used?: boolean; title?: string }>;
type ShelfOf = Readonly<{ kind: Own["kind"]; route: string; many: string; none: string; open: string; tile: (o: Own) => ReactNode; facts?: (o: Own) => string; note: (o: Own) => Note; live?: (o: Own) => ReactNode }>;
/** The items of one kind, with the same search, the same filters and the same two ways of seeing in every screen. */
function Shelf({ kind, route, many, none, open, tile, facts, note, live }: ShelfOf) {
  const { state, go } = useApp(), [search, setSearch] = useState(""), [from, setFrom] = useState<(typeof FROM)[number][0]>(""), [leaving, setLeaving] = useState<Own | null>(null), [view, setView] = useView(route, ["cards", "list"]);
  const found = own(state).filter(o => o.kind === kind && plain(`${o.name} ${o.about}`).includes(plain(search.trim()))), shown = found.filter(o => !from || o.from === from);
  const seal = (o: Own) => <Seal of={sealOf(o, state)} />;
  const said = (o: Own) => { const n = note(o); return <small className={n.used ? "t-ok" : ""} title={n.title}>{n.text}</small>; };
  const tools = (o: Own) => <><span className="small-tools"><ExportButton className="icon" kind={kind as "agent"} id={o.id} name={o.name} />{o.from !== "fabrica" && <button className="icon" aria-label={`${leaveWord(o)} ${o.name}`} title={leaveWord(o)} onClick={() => setLeaving(o)}><Icon name="trash" /></button>}</span><button className="secondary" onClick={() => go(`${route}/${o.id}`)}>{open}</button></>;
  return <><div className="toolbar"><label className="search"><Icon name="search" /><input type="search" aria-label={`Buscar ${many}`} placeholder={`Buscar ${many}`} value={search} onChange={e => setSearch(e.target.value)} /></label>
      {(new Set(found.map(o => o.from)).size > 1 || !!from) && <span className="seg" role="group" aria-label="De onde veio">{FROM.filter(([key]) => !key || key === from || found.some(o => o.from === key)).map(([key, label]) => <button key={key} aria-pressed={from === key} onClick={() => setFrom(key)}>{label} <small>{found.filter(o => !key || o.from === key).length}</small></button>)}</span>}<ViewSwitch view={view} views={["cards", "list"]} onChange={setView} /></div>
    {!shown.length ? <div className="card empty"><strong>{none}</strong><button className="link" onClick={() => { setSearch(""); setFrom(""); }}>Limpar os filtros</button></div>
      : view === "cards" ? <div className="flow-shelf">{shown.map(o => <article key={o.id} className="card flow-item" aria-label={o.name}><button className="flow-open" onClick={() => go(`${route}/${o.id}`)}><span className="about"><span className="row">{tile(o)}{live?.(o) ?? seal(o)}</span><span className="row"><b>{o.name}</b></span><span>{o.about || "Sem descrição."}</span></span></button>
          <div className="notes">{facts && <small>{facts(o)}</small>}</div><footer>{said(o)}{tools(o)}</footer></article>)}</div>
      : <div className="card item-rows">{shown.map(o => <article key={o.id} aria-label={o.name}>{tile(o)}<button className="grow" onClick={() => go(`${route}/${o.id}`)}><b>{o.name}</b><span>{o.about || "Sem descrição."}</span></button><div className="notes">{facts && <small>{facts(o)}</small>}{said(o)}</div>{live?.(o) ?? seal(o)}<span className="row">{tools(o)}</span></article>)}</div>}
    {leaving && <Leaving of={leaving} onClose={() => setLeaving(null)} />}</>;
}
const names = (list: readonly string[]) => list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : list[0] ?? "";
/** The flows in their groups. The ones that were never saved as a version are of the person too, with their seal. */
export function StudioFlows() {
  const { state, go, act } = useApp(), [search, setSearch] = useState(""), [from, setFrom] = useState<FlowFrom | "">(""), [view, setView] = useView("workflows", ["cards", "list"]), [out, setOut] = useState<FlowItem | null>(null), [leaving, setLeaving] = useState<Own | null>(null), [using, setUsing] = useState("");
  const found = findFlows(flowItems(state), search), groups = FLOW_GROUPS.map(g => ({ key: g[0], title: g[1], about: g[2], list: found.filter(f => f.from === g[0]) })).filter(g => g.list.length), shown = groups.filter(g => !from || g.key === from);
  const open = (f: FlowItem) => go(`workflows/${f.id}`);
  const said = (f: FlowItem) => { const n = usesOf(f); return <><small className={n.used ? "t-ok" : ""} title={n.title}>{n.text}</small>{f.seal && f.draft && <small title={UNSAVED_WHY}>{UNSAVED}</small>}</>; };
  const tools = (f: FlowItem) => { const it = f.own; return <><span className="small-tools">{it && <ExportButton className="icon" kind="workflow" id={f.id} name={f.name} />}{!it ? <button className="icon" aria-label={`Excluir o rascunho ${f.name}`} title="Excluir o rascunho" onClick={() => setOut(f)}><Icon name="trash" /></button> : it.from !== "fabrica" && <button className="icon" aria-label={`${leaveWord(it)} ${f.name}`} title={leaveWord(it)} onClick={() => setLeaving(it)}><Icon name="trash" /></button>}</span><button className="secondary" aria-label={`${it ? "Abrir para montar" : "Continuar"}: ${f.name}`} title={it ? "Abrir para montar, no Estúdio" : "Continuar de onde parou, no Estúdio"} onClick={() => open(f)}>{it ? "Abrir" : "Continuar"}</button><button className="secondary flx-use" aria-label={`${USE}: ${f.name}`} title="Escolha o projeto. Os próximos pedidos dele passam a seguir este fluxo" onClick={() => setUsing(f.id)}>{USE}</button></>; };
  const facts = (f: FlowItem) => <div className="notes fls-facts">{said(f)}{f.at !== null && <small>{changedOf(f.at, state.now)}</small>}</div>;
  const card = (f: FlowItem) => <article key={f.id} className="card flow-item" aria-label={f.name}><button className="flow-open" onClick={() => open(f)}><FlowMini of={f} /><span className="about"><span className="row"><b>{f.name}</b><FlowSeal of={f} /></span><span>{f.about}</span></span></button>{facts(f)}<footer>{tools(f)}</footer></article>;
  const row = (f: FlowItem) => <article key={f.id} aria-label={f.name}><span className="row-art" aria-hidden="true"><FlowMini of={f} /></span><button className="grow" onClick={() => open(f)}><b>{f.name}</b><span>{f.about}</span></button>{facts(f)}<FlowSeal of={f} /><span className="row">{tools(f)}</span></article>;
  return <><StudioHead on="fluxos"><FromFile label="Importar" /><button className="primary" onClick={() => go("workflows/novo")}><Icon name="plus" />Novo fluxo</button></StudioHead>
    {/* What the seals say stays in sight, at the right of the whole list; in a small window it goes to the end. */}
    <div className="fls-beside"><div className="fls-shelves"><div className="toolbar"><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar fluxos" placeholder="Buscar fluxos" value={search} onChange={e => setSearch(e.target.value)} /></label>
      {(groups.length > 1 || !!from) && <span className="seg" role="group" aria-label="De onde veio"><button aria-pressed={!from} onClick={() => setFrom("")}>Todos <small>{found.length}</small></button>{FLOW_GROUPS.filter(([key]) => key === from || groups.some(g => g.key === key)).map(([key, title]) => <button key={key} aria-pressed={from === key} onClick={() => setFrom(key)}>{title} <small>{groups.find(g => g.key === key)?.list.length ?? 0}</small></button>)}</span>}<ViewSwitch view={view} views={["cards", "list"]} onChange={setView} /></div>
    {!shown.length ? <div className="card empty"><strong>Nenhum fluxo com esse filtro</strong><button className="link" onClick={() => { setSearch(""); setFrom(""); }}>Limpar os filtros</button></div>
      : <div>{shown.map(g => <section key={g.key} className="fls-group" aria-label={g.title}><h2>{g.title}<small>{g.about}</small></h2>{view === "cards" ? <div className="flow-shelf">{g.list.map(card)}</div> : <div className="card item-rows">{g.list.map(row)}</div>}</section>)}</div>}</div><SealHelp /></div>
    {leaving && <Leaving of={leaving} onClose={() => setLeaving(null)} />}
    {using && <UseInProject id={using} onClose={() => setUsing("")} />}
    {out && <Dialog title={`Excluir o rascunho “${out.name}”?`} onClose={() => setOut(null)}><div className="stack"><p>Ele nunca foi salvo como versão, então não dá para recuperar depois.</p><footer className="row end"><button className="secondary" onClick={() => setOut(null)}>Voltar</button><button className="danger" onClick={() => void act(() => api(`workflows/drafts/${out.id}/remove`, {}), "Rascunho excluído.").then(() => setOut(null))}>Excluir rascunho</button></footer></div></Dialog>}</>;
}
export function AgentShelf() {
  const { state } = useApp(), of = (o: Own) => state.agents.find(a => a.id === o.id)!.body;
  return <Shelf kind="agent" route="agentes" many="agentes" none="Nenhum agente com esse filtro" open="Abrir" tile={o => <PieceTile kind="agent" role={roleOf(o.name)} />} facts={o => `${names(of(o).bindings.map(b => PROVIDER[b.provider] ?? b.provider))}. ${of(o).skills.length ? plural(of(o).skills.length, "skill", "skills") : "Sem skills"}`}
    live={o => { const run = state.runs.find(r => r.working && r.agentId === o.id); return run ? <StateBadge of={run.state} /> : undefined; }}
    note={o => { const flows = state.workflows.filter(w => w.body.nodes.some(n => n.agentId === o.id)).map(w => w.body.name); return { text: flows.length ? `Trabalha em ${plural(flows.length, "fluxo", "fluxos")}` : "Fora dos fluxos", used: flows.length > 0, title: flows.join(", ") }; }} />;
}
export function SkillShelf() {
  const { state } = useApp();
  return <Shelf kind="skill" route="skills" many="skills" none="Nenhuma skill com esse filtro" open="Abrir" tile={() => <PieceTile kind="skill" />}
    note={o => { const who = state.agents.filter(a => a.body.skills.includes(o.id)).map(a => a.body.name), flows = state.workflows.filter(w => w.body.nodes.some(n => n.skills?.includes(o.id))).length; return { text: who.length ? `${names(who)} ${who.length > 1 ? "usam" : "usa"}` : flows ? `Usada em ${plural(flows, "fluxo", "fluxos")}` : "Nenhum agente usa", used: who.length + flows > 0 }; }} />;
}
/** The button that takes an item out, for the screens of one item. Nothing for what came with the Primorion. */
export function LeaveButton({ kind, id, onDone }: { kind: Own["kind"]; id: string; /** Where to go when it is no longer here. */ onDone?: () => void }) {
  const { state } = useApp(), [open, setOpen] = useState(false), it = own(state).find(o => o.kind === kind && o.id === id);
  return it && it.from !== "fabrica" ? <><button className="link t-bad" onClick={() => setOpen(true)}><Icon name="trash" />{leaveWord(it)}</button>{open && <Leaving of={it} onClose={() => setOpen(false)} {...(onDone ? { onDone } : {})} />}</> : null;
}
