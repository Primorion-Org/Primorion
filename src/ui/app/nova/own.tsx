/** What the person has here, where each item came from and how it leaves. Shared by the Loja, the Estúdio and Aparência. */
import { useState, type ReactNode } from "react";
import type { Agent, Skill } from "../../../catalog/registry.ts";
import type { Workflow } from "../../../workflows/definition.ts";
import { installed, needs, STORE, type StoreItem } from "../../../catalog/store.ts";
import { FACTORY } from "../../../catalog/factory.ts";
import { slugify } from "../../../catalog/parts.ts";
import { themesOf, type ColourTheme } from "../../../catalog/themes.ts";
import { api, type State } from "../api.ts";
import { skillTitle } from "../catalog.tsx";
import { Dialog, Go, useApp } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { type Kind } from "./installer.tsx";

/** The item of the computer that came from this one of the Loja. */
export const mineOf = (item: StoreItem, state: State) => installed(item, (item.kind === "theme" ? themesOf(state.settings) : item.kind === "agent" ? state.agents : item.kind === "skill" ? state.skills : state.workflows) as readonly Readonly<{ id: string; body: Readonly<{ name: string }> }>[]);
export type Own = Readonly<{ kind: Kind; id: string; name: string; about: string; from: "loja" | "arquivo" | "voce" | "fabrica"; author: string; store: StoreItem | undefined; colours: ColourTheme | null }>;
export function own(state: State): readonly Own[] {
  const origins: Record<string, string> = (() => { try { return JSON.parse(state.settings.origins || "{}"); } catch { return {}; } })();
  const of = (kind: Kind, id: string, name: string, about: string): Own => { const key = `${kind}/${id}`, store = STORE.find(s => s.kind === kind && slugify(s.body.name) === slugify(name)); return { kind, id, name: store && kind === "skill" ? store.title : name, about: store && kind === "agent" && !(key in origins) ? store.summary : about, store, colours: null, author: origins[key] ?? "", from: key in origins ? "arquivo" : FACTORY.has(key) ? "fabrica" : store ? "loja" : "voce" }; };
  return [...themesOf(state.settings).map((t): Own => ({ ...of("theme", t.id, t.body.name, t.body.about), colours: t.body, store: STORE.find(s => t.from === `loja:${s.id}` || t.from === `loja-editado:${s.id}`), author: t.from.startsWith("arquivo:") ? t.from.slice(8) : "", from: /^loja(?:-editado)?:/.test(t.from) ? "loja" : t.from.startsWith("arquivo:") ? "arquivo" : "voce" })),
    ...state.agents.map(a => of("agent", a.id, a.body.name, slugify(a.body.role) === slugify(a.body.name) ? a.body.instructions.split(/(?<=\.)\s/)[0] ?? "" : a.body.role)), ...state.skills.map(s => ({ ...of("skill", s.id, s.body.name, s.body.description), name: skillTitle(s.body) })), ...state.workflows.map(w => of("workflow", w.id, w.body.name, w.body.description))];
}
/** What came from the Loja, or from a file, and can leave from its page there. What came with the Primorion cannot. */
export const ownOf = (item: StoreItem, state: State) => { const mine = mineOf(item, state); return mine && own(state).find(o => o.kind === item.kind && o.id === mine.id && o.from !== "fabrica"); };
type Body = Agent | Skill | Workflow | ColourTheme;
/** What is saved here of an item. */
export const bodyOf = (o: Pick<Own, "kind" | "id">, state: State): Body | undefined => o.kind === "theme" ? themesOf(state.settings).find(t => t.id === o.id)?.body : (o.kind === "agent" ? state.agents : o.kind === "skill" ? state.skills : state.workflows as readonly Readonly<{ id: string; body: Body }>[]).find(i => i.id === o.id)?.body;
const nameOf = (list: readonly Readonly<{ id: string; body: Readonly<{ name: string }> }>[], id: string) => slugify(list.find(i => i.id === id)?.body.name ?? id);
/** Only what makes the item what it is. Which AI does the work and the identifiers given here belong to this computer. */
function essence(kind: Kind, body: Body, state: State): string {
  if (kind === "agent") { const { role, instructions, skills, permissions, design } = body as Agent; return JSON.stringify([role, instructions, skills.map(s => nameOf(state.skills, s)).sort(), permissions, !!design]); }
  if (kind === "skill") return JSON.stringify((body as Skill).files);
  const { start, nodes, edges } = body as Workflow; return JSON.stringify([start, nodes.map(n => [n.id, n.name, n.kind, n.agentId && nameOf(state.agents, n.agentId), n.timeoutS, n.retries, !!n.off, [...n.skills ?? []].sort()]), edges.map(e => `${e.from} ${e.on} ${e.to}`).sort()]);
}
/** The one of the Loja that it came from, also when it was changed here. */
export const modelOf = (o: Own) => o.from === "arquivo" || o.kind === "theme" ? o.from === "arquivo" ? undefined : o.store : o.store ?? STORE.find(s => s.kind === o.kind && slugify(s.body.name) === slugify(o.name));
export type SealKind = "oficial" | "editado" | "seu";
/** Whether it is as the Primorion made it, was changed here, or came from the person or from a file, which nobody of the team tested. */
export function sealOf(o: Own, state: State): SealKind {
  if (o.from === "arquivo") return "seu";
  // Changing a theme that came from the Loja is written in where it came from.
  if (o.kind === "theme") return !o.store ? "seu" : themesOf(state.settings).find(t => t.id === o.id)?.from.startsWith("loja:") ? "oficial" : "editado";
  const body = bodyOf(o, state), model = FACTORY.has(`${o.kind}/${o.id}`) && !o.store ? { body: FACTORY.get(`${o.kind}/${o.id}`)! } : modelOf(o);
  return !model || !body ? "seu" : essence(o.kind, body, state) === essence(o.kind, model.body, state) ? "oficial" : "editado";
}
const SEALS: Readonly<Record<SealKind, readonly [label: string, icon: IconName, about: string]>> = {
  oficial: ["Oficial", "shield", "Feito e testado pelo Primorion."], editado: ["Editado", "pen", "Era oficial e foi mudado neste computador."], seu: ["Seu", "people", "Criado por você ou recebido em um arquivo. A equipe do Primorion não testou."],
};
export const Seal = ({ of }: { of: SealKind }) => <span className={`seal ${of}`} title={SEALS[of][2]}><Icon name={SEALS[of][1]} />{SEALS[of][0]}</span>;
/** What each seal says, once, beside the list. */
export const SealHelp = () => <aside className="card seal-help" aria-label="O que cada selo diz"><h3>O que cada selo diz</h3><ul>{(Object.keys(SEALS) as SealKind[]).map(k => <li key={k}><Seal of={k} /><span>{SEALS[k][2]}{k === "editado" && " Dá para voltar ao original em Meus itens."}</span></li>)}</ul></aside>;
/** Puts an item back as it is in the Loja. For what is not a theme it is a new version: the one of now stays in the history. */
export function useOriginal() {
  const { state, act } = useApp();
  return (o: Own) => act(async () => {
    const model = modelOf(o)!;
    if (o.kind === "theme") { await api(`items/theme/${o.id}/original`, {}); return; }
    const here = (list: readonly Readonly<{ id: string; body: Readonly<{ name: string }> }>[], kind: Kind, id: string) => { const m = STORE.find(s => s.kind === kind && s.id === id); return m ? list.find(i => slugify(i.body.name) === slugify(m.body.name))?.id ?? id : id; };
    const now = (o.kind === "agent" ? state.agents : o.kind === "skill" ? state.skills : state.workflows).find(i => i.id === o.id)!, route = { agent: "agents", skill: "skills", workflow: "workflows" }[o.kind];
    const body = model.kind === "agent" ? { ...model.body, bindings: (now.body as Agent).bindings, skills: model.body.skills.map(s => here(state.skills, "skill", s)) } : model.kind === "workflow" ? { ...model.body, nodes: model.body.nodes.map(n => ({ ...n, agentId: n.agentId && here(state.agents, "agent", n.agentId) })) } : model.body;
    await api(route, { id: o.id, expectedVersion: now.version, body });
  }, `${o.name}: de volta ao original.`);
}
/** Every place that uses a piece. `leaves`: uninstalling takes it from there. Without that, the place would stop working, and the person changes it first. */
export type User = Readonly<{ name: string; to: string; what: string; leaves: boolean }>;
export function usersOf(kind: Kind | "mcp", id: string, state: State): readonly User[] {
  const agents = (has: (a: Agent) => boolean) => state.agents.filter(a => has(a.body)).map((a): User => ({ name: a.body.name, to: `agentes/${a.id}`, what: "Agente", leaves: true }));
  const flows = (has: (w: Workflow) => boolean, leaves: boolean) => state.workflows.filter(w => has(w.body)).map((w): User => ({ name: w.body.name, to: `workflows/${w.id}`, what: "Fluxo", leaves }));
  const projects = (has: (p: State["projects"][number]) => boolean, leaves: boolean) => state.projects.filter(has).map((p): User => ({ name: p.name, to: `projetos/${p.id}`, what: p.archived ? "Projeto arquivado" : "Projeto", leaves }));
  return kind === "skill" ? [...agents(a => a.skills.includes(id)), ...flows(w => w.nodes.some(n => n.skills?.includes(id)), true)] : kind === "mcp" ? agents(a => a.mcps.includes(id))
    : kind === "agent" ? [...flows(w => w.nodes.some(n => n.agentId === id), false), ...projects(p => p.team.includes(id), true)] : kind === "workflow" ? projects(p => p.workflowId === id, false) : [];
}
/** The same question for every piece, in any screen: what happens, where it is used, and the red button. */
export function LeaveBox({ kind, id, name, word = "Desinstalar", onLeave, onClose, children }: { kind: Kind | "mcp"; id: string; name: string; word?: string; onLeave: () => void; onClose: () => void; children: ReactNode }) {
  const { state, busy } = useApp(), users = usersOf(kind, id, state), held = users.filter(u => !u.leaves), free = users.filter(u => u.leaves), list = (of: readonly User[], open: boolean) => <ul className="used-in">{of.map(u => <li key={u.to}><span><b>{u.name}</b><small>{u.what}</small></span>{open && <Go to={u.to} before={onClose} label={`Abrir ${u.name}`}>Abrir</Go>}</li>)}</ul>;
  return <Dialog title={`${word} ${name}?`} onClose={onClose}><div className="stack">{held.length > 0 ? <><p className="notice warn">{kind === "agent" ? "Este agente trabalha nestes fluxos. Sem ele, a etapa ficaria sem ninguém. Escolha outro agente neles e volte aqui." : "Estes projetos usam este fluxo. Escolha outro fluxo neles e volte aqui."}</p>{list(held, true)}</>
    : <>{free.length > 0 && <><p className="notice warn">{free.length === 1 ? "Está em uso aqui. Ao desinstalar, sai deste lugar também:" : `Está em uso em ${free.length} lugares. Ao desinstalar, sai deles também:`}</p>{list(free, false)}</>}{children}</>}
    <footer className="row end"><button className="ghost" onClick={onClose}>Voltar</button>{!held.length && <button className="danger" disabled={busy} onClick={onLeave}>{word}</button>}</footer></div></Dialog>;
}
/** The same for an MCP. What was filled in goes away with it. */
export function McpLeaving({ id, onClose, onDone }: { id: string; onClose: () => void; onDone?: () => void }) {
  const { state, act } = useApp(), it = state.mcps.find(m => m.id === id);
  if (!it) return null;
  return <LeaveBox kind="mcp" id={id} name={it.body.name} onClose={onClose} onLeave={() => void act(() => api(`mcps/${id}/remove`, {}), `${it.body.name}: desinstalado.`).then(ok => { onClose(); if (ok) onDone?.(); })}><p>Ele sai do Primorion, e o que você preencheu, inclusive a chave, é apagado. Nada muda nos seus outros programas. Você pode instalar de novo quando quiser.</p></LeaveBox>;
}
export const leaveWord = (o: Own) => o.from === "voce" ? "Excluir" : "Desinstalar";
export function Leaving({ of: o, onClose, onDone }: { of: Own; onClose: () => void; onDone?: () => void }) {
  const { state, act } = useApp(), [along, setAlong] = useState(false), word = leaveWord(o);
  // The parts that came with it, in the order in which they can leave: who uses goes before what is used.
  const parts = [...new Set((o.store ? needs(o.store) : []).flatMap(i => [i, ...needs(i)]))].sort((a, b) => Number(a.kind === "skill") - Number(b.kind === "skill")).flatMap(i => ownOf(i, state) ?? []);
  const remove = () => act(async () => { await api(`items/${o.kind}/${o.id}/remove`, {}); if (along) for (const p of parts) try { await api(`items/${p.kind}/${p.id}/remove`, { keepUsed: true }); } catch { /* Something else uses it: it stays. */ } }, `${o.name}: ${word === "Excluir" ? "excluíd" : "desinstalad"}${o.kind === "skill" ? "a" : "o"}.`).then(ok => { onClose(); if (ok) onDone?.(); });
  return <LeaveBox kind={o.kind} id={o.id} name={o.name} word={word} onClose={onClose} onLeave={() => void remove()}><p>{o.kind === "theme" ? o.from === "voce" ? "Este tema foi feito aqui e não dá para recuperar depois. Exporte antes, se quiser guardar." : `${state.settings.colours === o.id ? "O programa volta às cores do Primorion. " : ""}Você pode instalar de novo quando quiser.` : `${o.kind === "skill" ? "Ela sai das telas e deixa de ser usada" : "Ele sai das telas e deixa de ser usado"}. Os pedidos antigos continuam mostrando o que usaram.`}{o.kind !== "theme" && o.from === "voce" && " Exporte antes, se quiser guardar uma cópia."}</p>
    {parts.length > 0 && <label className="check"><input type="checkbox" checked={along} onChange={e => setAlong(e.target.checked)} /><span>Tirar também o que veio junto<small className="muted">{parts.map(p => p.name).join(", ")}. O que outro item ainda usa continua.</small></span></label>}</LeaveBox>;
}
