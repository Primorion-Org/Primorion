/** The flows that the person has, told in one way: in the screen Fluxos and in the box that opens from Montar. */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Workflow } from "../../../workflows/definition.ts";
import type { FlowDraft, State } from "../api.ts";
import { Badge, Dialog, Go, plural, useApp } from "../ui.tsx";
import { ArtOf, shortOf, wayOf } from "./art.tsx";
import { Icon } from "./icons.tsx";
import { own, Seal, sealOf, type Own, type SealKind } from "./own.tsx";
import "./flows.css";

export type FlowFrom = Own["from"];
/** The groups, in the order of every list of flows. */
export const FLOW_GROUPS: readonly (readonly [FlowFrom, title: string, about: string])[] = [["voce", "Seus", "Criados por você."], ["fabrica", "Do Primorion", "Vieram com o programa, prontos e testados."], ["loja", "Da Loja", "Instalados da Loja."], ["arquivo", "De arquivo", "Recebidos em um arquivo."]];
export type FlowItem = Readonly<{ id: string; name: string; about: string; body: Workflow; from: FlowFrom; /** Null: never saved as a version. */ seal: SealKind | null; own: Own | undefined; draft: FlowDraft | undefined; /** Names of the projects that use it. */ users: readonly string[]; /** When the person last changed it. Null: nobody changed it here. */ at: number | null }>;
const names = (list: readonly string[]) => list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : list[0] ?? "";
/** What it does, in one sentence. Without a description, the way that it takes. */
const aboutOf = (w: Workflow) => { const way = wayOf(w).map(shortOf); return w.description || (way.length ? `Passa por ${names(way)}.` : "Ainda está vazio."); };
/** `open`: the one on the board, with what is there now. */
export function flowItems(state: State, open?: Readonly<{ id: string; body: Workflow }>): readonly FlowItem[] {
  const drafts = state.drafts ?? [], saved = own(state).filter(o => o.kind === "workflow").map((o): FlowItem => {
    const it = state.workflows.find(w => w.id === o.id)!, draft = drafts.find(d => d.id === o.id), here = open?.id === o.id ? open.body : null, body = here ?? it.body, seal = sealOf(o, state);
    return { id: o.id, name: here ? here.name || "Sem nome" : o.name, about: here ? aboutOf(here) : o.about || aboutOf(body), body, from: o.from, seal, own: o, draft, users: state.projects.filter(p => !p.archived && p.workflowId === o.id).map(p => p.name), at: draft?.updatedAt ?? (o.from === "voce" || seal === "editado" ? it.createdAt : null) };
  });
  // Two drafts with the same name would be one and the other to the eye: the second gets a number.
  const taken = new Set(saved.map(s => s.name.toLowerCase())), distinct = (wish: string) => { let name = wish; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wish} ${n}`; taken.add(name.toLowerCase()); return name; };
  const fresh = drafts.filter(d => d.base === 0 && !saved.some(s => s.id === d.id)).map((d): FlowItem => { const body = open?.id === d.id ? open.body : d.body; return { id: d.id, name: distinct(body.name || "Sem nome"), about: aboutOf(body), body, from: "voce", seal: null, own: undefined, draft: d, users: [], at: d.updatedAt }; });
  // The last one that the person touched comes first. The others stay in the order of the program.
  return [...[...fresh, ...saved.filter(s => s.from === "voce")].sort((a, b) => b.at! - a.at!), ...saved.filter(s => s.from !== "voce")];
}
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const findFlows = (all: readonly FlowItem[], search: string) => { const words = plain(search.trim()); return all.filter(f => plain(`${f.name} ${f.about} ${f.body.nodes.map(n => n.name).join(" ")}`).includes(words)); };

export const FlowSeal = ({ of }: { of: FlowItem }) => of.seal ? <Seal of={of.seal} /> : <Badge tone="warn">Rascunho</Badge>;
/** Its steps, small. One without steps says so. */
export const FlowMini = ({ of }: { of: FlowItem }) => wayOf(of.body).length ? <ArtOf kind="workflow" id={of.id} body={of.body} /> : <span className="fls-none"><Icon name="flow" />Sem etapas</span>;
/** Who uses it, or what it lacks to be used. */
export const usesOf = (f: FlowItem): Readonly<{ text: string; used?: boolean; title?: string }> => !f.seal ? { text: "Ainda não pode ser usado em um projeto", title: "Salve uma versão dele antes." } : { text: f.users.length ? `Usado em ${names(f.users.length > 3 ? [...f.users.slice(0, 3), `mais ${f.users.length - 3}`] : f.users)}` : "Nenhum projeto usa ainda", used: f.users.length > 0, title: f.users.join(", ") };
export function changedOf(at: number, now: number): string {
  const d = new Date(at), day = (t: number) => new Date(t).toDateString(), time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), before = new Date(now); before.setDate(before.getDate() - 1);
  return `Mudou ${day(at) === day(now) ? "hoje" : day(at) === before.toDateString() ? "ontem" : `em ${d.toLocaleDateString("pt-BR")}`}, às ${time}`;
}
export const UNSAVED = "Tem um rascunho por salvar", UNSAVED_WHY = "Os pedidos usam a última versão até você salvar.";

/** Every flow, over the board: to change to another one, or to choose the one that a new flow begins from. */
export function FlowBox({ title, open, start, note, bad, onPick, onNew, onClose }: { title: string; open: Readonly<{ id: string; body: Workflow }>; /** To begin from one: only the ones that have steps, and not this one. */ start?: boolean; note?: ReactNode; /** The note says that something went wrong. */ bad?: boolean; onPick: (f: FlowItem) => void; onNew?: () => void; onClose: () => void }) {
  const { state } = useApp(), [search, setSearch] = useState(""), box = useRef<HTMLDivElement>(null);
  const all = flowItems(state, open).filter(f => !start || f.id !== open.id && f.body.nodes.length > 0), found = findFlows(all, search);
  const shown = FLOW_GROUPS.flatMap(([from]) => found.filter(f => f.from === from));
  // The open one is in sight, whatever its place in the list.
  useLayoutEffect(() => { box.current?.querySelector(".fls-row[aria-current]")?.scrollIntoView({ block: "nearest" }); }, []);
  /** The arrows go from one to the next, and back to the search. */
  const walk = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return; const stops = [...box.current!.querySelectorAll<HTMLElement>("input, .fls-row")], at = stops.indexOf(document.activeElement as HTMLElement); if (at < 0) return;
    e.preventDefault(); stops[Math.min(stops.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))]!.focus();
  };
  return <Dialog title={title} wide onClose={onClose}><div className="fls-box" ref={box} onKeyDown={walk}>
    <div className="fls-top"><label className="search"><Icon name="search" /><input type="search" data-first aria-label="Buscar fluxos" placeholder="Buscar por nome ou etapa" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && search.trim() && shown[0]) onPick(shown[0]); }} /></label>{onNew && <button className="primary" onClick={onNew}><Icon name="plus" />Novo fluxo</button>}</div>
    {note && <p className={`fls-note ${bad ? "t-bad" : ""}`}><Icon name={bad ? "alert" : "check"} /><span>{note}</span></p>}
    <div className="fls-list">{FLOW_GROUPS.map(([from, name, about]) => { const list = found.filter(f => f.from === from); return list.length > 0 && <section key={from} aria-label={name}><h3>{name}<small>{about}</small></h3><ul>{list.map(f => { const here = f.id === open.id, uses = usesOf(f); return <li key={f.id}><button className="fls-row" aria-current={here ? "true" : undefined} onClick={() => onPick(f)}><span className="fls-art" aria-hidden="true"><FlowMini of={f} /></span>
        <span className="fls-text"><span className="fls-name"><b>{f.name}</b><FlowSeal of={f} />{here && <Badge tone="info">Aberto agora</Badge>}</span><span className="fls-about">{f.about}</span><small><span className={uses.used ? "t-ok" : ""} title={uses.title}>{uses.text}</span>{f.seal && f.draft && <span title={UNSAVED_WHY}>{UNSAVED}</span>}{f.at !== null && <span>{changedOf(f.at, state.now)}</span>}</small></span></button></li>; })}</ul></section>; })}
      {!found.length && <div className="empty"><strong>{search.trim() ? "Nenhum fluxo com essa busca" : "Nenhum fluxo pronto ainda"}</strong>{search.trim() && <button className="link" onClick={() => setSearch("")}>Limpar a busca</button>}</div>}</div>
    <p className="unseen" role="status">{search.trim() ? plural(found.length, "fluxo encontrado", "fluxos encontrados") : ""}</p>
    {!start && <footer className="fls-foot"><small>Para importar, exportar ou excluir um fluxo, abra a tela Fluxos.</small><Go to="fluxos" before={onClose}>Abrir a tela Fluxos</Go></footer>}</div></Dialog>;
}
