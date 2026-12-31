/** What the board knows without drawing anything: the sizes, the words, where a step fits and what a change did. Pure code. */
import type { Revision, WorkflowProblem } from "../../api.ts";
import type { EdgeCondition, NodeKind, Workflow, WorkflowNode } from "../../../../workflows/definition.ts";
import { foldLimits, freeId, keyOf, type Limit } from "../../../../workflows/limits.ts";
import { hits, type Box, type Point } from "../lines.ts";
import type { Hand } from "./route.ts";

/** The dots that are drawn are the places where a step sticks. Every size of a step is a whole number of them, so that all the sides fall on the dots, and the middle of a tall one can be level with the middle of a low one. */
export const GRID = 20, FREE = 5;
export const W = 200, TALL = 100, LOW = 60;
export const KIND: Record<NodeKind, string> = { agent: "Um agente trabalha", gate: "Testes automáticos", retry: "Tentar de novo, com limite", review: "Outra IA confere", approval: "Para e espera você decidir", pause: "Para e guarda o motivo", finish: "Fim do caminho" };
export const CONDITION: Record<EdgeCondition, string> = { success: "Passou", failure: "Não passou", human: "Precisa de você" };
export const GOES: Record<EdgeCondition, string> = { success: "Se passar, vai para", failure: "Se não passar, vai para", human: "Se precisar de você, vai para" };
export const WHEN: Record<EdgeCondition, string> = { success: "quando passar", failure: "quando não passar", human: "quando precisar de você" };
export const EXITS: Record<NodeKind, readonly EdgeCondition[]> = { agent: ["success", "failure"], gate: ["success", "failure"], retry: ["success", "failure"], review: ["success", "failure", "human"], approval: ["success", "failure"], pause: [], finish: [] };
export const WORKERS: readonly NodeKind[] = ["agent", "gate", "review"];
/** The kinds that are not an agent, as the person takes them from the list. */
export const STOPS: readonly (readonly [NodeKind, string, string])[] = [["approval", "Sua aprovação", "Para e espera você decidir"], ["gate", "Testes", "Roda os testes do projeto"], ["review", "Revisão independente", "Outro agente confere"], ["pause", "Pausar", "Para e guarda o motivo"], ["finish", "Concluir", "O fim do caminho"]];
export const OFF_NOTES: readonly (readonly [NodeKind, string])[] = [
  ["gate", "Sem testes, nada prova que o código funciona. O agente também pode criar qualquer tipo de arquivo."],
  ["review", "Sem revisão, ninguém confere o que foi escrito além de você."],
  ["approval", "Sem aprovação, o pedido conclui sozinho. O resultado ainda só entra no projeto quando você aplicar."],
];
export type View = Readonly<{ x: number; y: number; z: number }>;
export type Thing = Readonly<{ what: "agent" | "stop" | "skill"; id: string; name: string }>;
export type Line = Readonly<{ key: string; from: string; to: string; on: EdgeCondition; limit?: Limit }>;
/** A line was dropped: over nothing, or over a step (`to`) when there is a choice to make. `at` is in the drawing, `x` and `y` in the window of the board. */
export type Asking = Readonly<{ /** Empty: a step alone, in this place. */ from: string; to?: string; /** The exit, when it is already known. */ on?: EdgeCondition; at: Point; x: number; y: number }>;
type Agents = readonly Revision<"agent">[];

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const place = (value: number, step = FREE) => Math.min(5000, Math.max(-5000, Math.round(value / step) * step));
export const high = (n: Pick<WorkflowNode, "kind">) => WORKERS.includes(n.kind) ? TALL : LOW;
export const boxOf = (n: WorkflowNode): Box => ({ id: n.id, x: n.x, y: n.y, w: W, h: high(n) });
/** Flows from older files came with this name in English. */
export const nameOf = (n: Readonly<{ name: string }>) => n.name === "Retry" ? "Tentar de novo" : n.name || "Sem nome";
export const stepAt = (nodes: readonly WorkflowNode[], [x, y]: Point, room = 0) => nodes.findLast(n => x >= n.x - room && x <= n.x + W + room && y >= n.y - room && y <= n.y + high(n) + room);
export const boundsOf = (nodes: readonly WorkflowNode[]) => { const b = nodes.map(boxOf); if (!b.length) return { x: 0, y: 0, w: W, h: TALL }; const x = Math.min(...b.map(n => n.x)), y = Math.min(...b.map(n => n.y)); return { x, y, w: Math.max(...b.map(n => n.x + n.w)) - x, h: Math.max(...b.map(n => n.y + n.h)) - y }; };

/** How far the boxes have to go, all together, to cover none of the others. The nearest place wins. */
export function vacant(moving: readonly Box[], others: readonly Box[], step = FREE, room = 12): Point {
  const free = (dx: number, dy: number) => !moving.some(m => others.some(o => hits([m.x + dx, m.y + dy], [m.x + m.w + dx, m.y + m.h + dy], o, room)));
  if (free(0, 0)) return [0, 0];
  for (let far = 10; far <= 1500; far += 10) {
    let best: Point | null = null, least = Infinity;
    for (let turn = 0; turn < 24; turn++) { const at = turn * Math.PI / 12, dx = Math.round(Math.cos(at) * far / step) * step, dy = Math.round(Math.sin(at) * far / step) * step, long = Math.hypot(dx, dy); if (long < least && free(dx, dy)) { best = [dx, dy]; least = long; } }
    if (best) return best;
  }
  return [0, 0];
}
/** Where the next step goes, on one side of this one: at the height of its middle. */
export const beside = (n: WorkflowNode, side: "right" | "left" | "up" | "down"): Point => side === "right" ? [n.x + W + 3 * GRID, n.y + high(n) / 2] : side === "left" ? [n.x - 3 * GRID, n.y + high(n) / 2] : [n.x, side === "up" ? n.y - 5 * GRID : n.y + high(n) + 5 * GRID];
/** The exit that a new line takes without asking. An agent only goes one way: that it did not pass is a choice of the person. */
export const freeExit = (n: WorkflowNode, lines: readonly Line[]) => { const on = EXITS[n.kind].find(x => !lines.some(l => l.from === n.id && l.on === x)); return n.kind === "agent" && on === "failure" ? undefined : on; };
/** A new step in a free place near the one asked for. The first step of a flow is where it begins. `cut`: the line that it goes in the middle of. */
export function addStep(flow: Workflow, agents: Agents, thing: Thing, [x, y]: Point, cut = "", grid = FREE): readonly [Workflow, WorkflowNode] {
  const kind: NodeKind = thing.what === "agent" ? "agent" : thing.id as NodeKind, writers = new Set(flow.nodes.filter(n => n.kind === "agent").map(n => n.agentId));
  // Nobody reviews what they wrote.
  const usual = { gate: "qualidade", review: "revisao" }[kind as "gate"], free = agents.filter(a => kind !== "review" || !writers.has(a.id)), agentId = thing.what === "agent" ? thing.id : usual ? (free.find(a => a.id === usual) ?? free[0])?.id ?? null : null;
  const seen = foldLimits(flow), first: WorkflowNode = { id: freeId(flow), name: thing.name.slice(0, 60), kind, description: "", agentId, timeoutS: 1800, retries: kind === "retry" ? 2 : 0, x: place(x, grid), y: place(y, grid) };
  const [dx, dy] = vacant([boxOf(first)], seen.nodes.map(boxOf), grid, 28), made = { ...first, x: place(first.x + dx), y: place(first.y + dy) }, line = EXITS[kind].length ? flow.edges.find(e => keyOf(e) === cut) : undefined;
  return [{ ...flow, start: flow.start || made.id, nodes: [...flow.nodes, made], edges: line ? [...flow.edges.map(e => e === line ? { ...e, to: made.id } : e), { from: made.id, to: line.to, on: "success" }] : flow.edges }, made];
}
/** Every step to the nearest place of the grid. Two that would fall in the same place stay side by side. */
export function alignAll(flow: Workflow): Workflow {
  const seen = foldLimits(flow).nodes, done: Box[] = [], to = new Map<string, Point>();
  for (const n of [...seen].sort((a, b) => a.y - b.y || a.x - b.x)) { const at = { ...boxOf(n), x: place(n.x, GRID), y: place(n.y, GRID) }, [dx, dy] = vacant([at], done, GRID, 0), box = { ...at, x: at.x + dx, y: at.y + dy }; done.push(box); to.set(n.id, [box.x, box.y]); }
  return { ...flow, nodes: flow.nodes.map(n => { const at = to.get(n.id); return at && (at[0] !== n.x || at[1] !== n.y) ? { ...n, x: at[0], y: at[1] } : n; }) };
}
export type Guide = Readonly<{ up: boolean; at: number; from: number; to: number }>;
/** Where a step that is being dragged sticks: level with the middle of another one that is near, or else on the grid. `near`: how much is near, in the drawing. */
export function stick(me: WorkflowNode, x: number, y: number, others: readonly WorkflowNode[], near: number): Readonly<{ x: number; y: number; guides: readonly Guide[] }> {
  const closest = (now: number, all: readonly number[]) => all.reduce<number | null>((best, v) => Math.abs(v - now) <= near && (best === null || Math.abs(v - now) < Math.abs(best - now)) ? v : best, null), half = high(me) / 2;
  const left = closest(x, others.map(o => o.x)), level = closest(y + half, others.map(o => o.y + high(o) / 2)), at = { x: left ?? place(x, GRID), y: Math.round(level === null ? place(y, GRID) : level - half) }, guides: Guide[] = [];
  if (left !== null) { const same = [...others.filter(o => o.x === left), { ...me, ...at }]; guides.push({ up: true, at: left + W / 2, from: Math.min(...same.map(o => o.y)), to: Math.max(...same.map(o => o.y + high(o))) }); }
  if (level !== null) { const same = [...others.filter(o => o.y + high(o) / 2 === level), { ...me, ...at }]; guides.push({ up: false, at: level, from: Math.min(...same.map(o => o.x)), to: Math.max(...same.map(o => o.x + W)) }); }
  return { ...at, guides };
}
/** Whether a problem is about this step, or about the line that hides it. */
export const isWrong = (problems: readonly WorkflowProblem[] | null, id: string) => !!problems?.some(p => p.nodeId === id);
export const isLineWrong = (problems: readonly WorkflowProblem[] | null, l: Line) => !!problems?.some(p => l.limit ? p.nodeId === l.limit.retry : p.fix?.kind === "limit" && keyOf(p.fix) === l.key);

/** What a change did, in the words of who made it, for the history. */
export function told(before: Workflow, after: Workflow): string {
  const a = foldLimits(before), b = foldLimits(after), had = new Map(a.nodes.map(n => [n.id, n])), has = new Map(b.nodes.map(n => [n.id, n])), name = (id: string) => nameOf(has.get(id) ?? had.get(id) ?? { name: "" });
  const added = b.nodes.filter(n => !had.has(n.id)), gone = a.nodes.filter(n => !has.has(n.id)), many = (list: readonly WorkflowNode[]) => list.length > 1 ? `${list.length} etapas` : `“${nameOf(list[0]!)}”`;
  if (added.length) return `Colocou ${many(added)}`; if (gone.length) return `Tirou ${many(gone)}`;
  if (before.start !== after.start) return `Começo em “${name(after.start)}”`; if (before.name !== after.name || before.description !== after.description) return "Mudou os dados do fluxo";
  const moved = b.nodes.filter(n => { const o = had.get(n.id)!; return o.x !== n.x || o.y !== n.y; }); if (moved.length) return `Moveu ${many(moved)}`;
  for (const n of b.nodes) { const o = had.get(n.id)!; if (o === n) continue; if (!!o.off !== !!n.off) return `${n.off ? "Desligou" : "Ligou"} “${nameOf(n)}”`; if (JSON.stringify(o.skills) !== JSON.stringify(n.skills)) return `Mudou as skills de “${nameOf(n)}”`; if (JSON.stringify(o) !== JSON.stringify(n)) return `Editou “${nameOf(n)}”`; }
  const linked = b.lines.find(l => !a.lines.some(o => o.key === l.key && o.to === l.to)), cut = a.lines.find(l => !b.lines.some(o => o.key === l.key)), limit = b.lines.find(l => { const o = a.lines.find(x => x.key === l.key); return JSON.stringify(o?.limit) !== JSON.stringify(l.limit); });
  return linked ? `Ligou “${name(linked.from)}” a “${name(linked.to)}”` : cut ? `Tirou a ligação de “${name(cut.from)}” para “${name(cut.to)}”` : limit ? `Mudou o limite de “${name(limit.from)}”` : "Mudou o fluxo";
}

/** The key of a line and what the person arranged in it, as the flow keeps it. */
export const handsOf = (flow: Workflow): ReadonlyMap<string, Hand> => new Map((flow.routes ?? []).map(({ from, on, to: _, ...hand }) => [keyOf({ from, on }), hand]));
/** A line as the person arranged it. `null`: by itself again. The flow only keeps what is not empty. */
export function withHand(flow: Workflow, key: string, hand: Hand | null): Workflow {
  const line = foldLimits(flow).lines.find(l => l.key === key), rest = (flow.routes ?? []).filter(r => keyOf(r) !== key), { routes: _, ...bare } = flow; if (!line) return flow;
  const clean = hand && { ...(hand.out ? { out: hand.out } : {}), ...(hand.in ? { in: hand.in } : {}), ...(hand.bends && hand.out && hand.in ? { bends: hand.bends.slice(0, 12).map(v => Math.min(6000, Math.max(-6000, Math.round(v)))) } : {}), ...(hand.tag !== undefined ? { tag: Math.min(1000, Math.max(0, Math.round(hand.tag))) } : {}) };
  const all = clean && Object.keys(clean).length ? [...rest, { from: line.from, on: line.on, to: line.to, ...clean }] : rest; return all.length ? { ...bare, routes: all } : bare;
}
/** After any change: what was arranged in a line that is not there any more, or that goes to another step now, leaves with it. */
export function keepHands(flow: Workflow): Workflow {
  if (!flow.routes?.length) { if (!flow.routes) return flow; const { routes: _, ...bare } = flow; return bare; }
  const lines = foldLimits(flow).lines, good = flow.routes.filter(r => lines.some(l => l.key === keyOf(r) && l.to === r.to)); if (good.length === flow.routes.length) return flow;
  const { routes: _, ...bare } = flow; return good.length ? { ...bare, routes: good } : bare;
}
/** Steps go somewhere else. A line by hand between two of them goes whole; one that has only an end among them keeps its stretches where they are. */
export function moveSteps(flow: Workflow, ids: ReadonlySet<string>, dx: number, dy: number): Workflow {
  const put = (v: number) => Math.min(5000, Math.max(-5000, Math.round(v))), level = (s: string | undefined) => s === "r" || s === "l";
  const routes = flow.routes?.map(r => r.bends && ids.has(r.from) && ids.has(r.to) ? { ...r, bends: r.bends.map((v, i) => v + (level(r.out) === (i % 2 === 0) ? dx : dy)) } : r);
  return { ...flow, nodes: flow.nodes.map(x => ids.has(x.id) ? { ...x, x: put(x.x + dx), y: put(x.y + dy) } : x), ...(routes ? { routes } : {}) };
}
