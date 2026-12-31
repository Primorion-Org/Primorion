/**
 * The limit of attempts, as something of the line and not as a step. What is saved does not change: it is still a step of the kind `retry`,
 * which the engine counts. Here it is folded into the line that goes back, and every change made to a line or a step keeps the two together. Pure code.
 */
import type { EdgeCondition, Workflow, WorkflowEdge, WorkflowNode } from "./definition.ts";

/** `then`: where it goes when the attempts are over. `sharedBy`: how many lines spend the same attempts. */
export type Limit = Readonly<{ retry: string; times: number; then: string | null; sharedBy: number }>;
export type Line = WorkflowEdge & Readonly<{ key: string; limit?: Limit }>;
export type Folded = Readonly<{ nodes: readonly WorkflowNode[]; lines: readonly Line[] }>;
export const FIRST_LIMIT = 2;
export const keyOf = (e: Pick<WorkflowEdge, "from" | "on">) => `${e.from} ${e.on}`;
const stepOf = (w: Workflow, id: string | null | undefined) => w.nodes.find(n => n.id === id);
const goes = (w: Workflow, from: string, on: EdgeCondition) => w.edges.find(e => e.from === from && e.on === on)?.to ?? null;
const inside = (n: number) => Math.min(5000, Math.max(-5000, Math.round(n / 5) * 5));

/** The steps `retry` that are drawn on their lines, each with where it sends back. One that is off, or that is not wired yet, stays a step, so that nothing is hidden. */
function hidden(w: Workflow): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of w.nodes) if (n.kind === "retry" && !n.off && n.id !== w.start) {
    const back = goes(w, n.id, "success"), into = w.edges.filter(e => e.to === n.id);
    if (back && back !== n.id && stepOf(w, back) && stepOf(w, back)!.kind !== "retry" && into.length && into.every(e => stepOf(w, e.from) && stepOf(w, e.from)!.kind !== "retry" && e.from !== back)) out.set(n.id, back);
  }
  return out;
}
/** What is drawn. */
export function foldLimits(w: Workflow): Folded {
  const folded = hidden(w), lines = w.edges.filter(e => !folded.has(e.from)).map((e): Line => {
    const back = folded.get(e.to); if (!back) return { ...e, key: keyOf(e) };
    return { ...e, to: back, key: keyOf(e), limit: { retry: e.to, times: stepOf(w, e.to)!.retries, then: goes(w, e.to, "failure"), sharedBy: w.edges.filter(o => o.to === e.to).length } };
  });
  return { nodes: w.nodes.filter(n => !folded.has(n.id)), lines };
}
export const limitOf = (w: Workflow, key: string) => foldLimits(w).lines.find(l => l.key === key)?.limit;

/** A limit that no line spends any more leaves with the last one. Only those that were on a line: a step that the person has not wired stays. */
function tidy(w: Workflow, before: Workflow): Workflow {
  const were = hidden(before), dead = new Set(w.nodes.filter(n => were.has(n.id) && !w.edges.some(e => e.to === n.id)).map(n => n.id));
  return dead.size ? { ...w, nodes: w.nodes.filter(n => !dead.has(n.id)), edges: w.edges.filter(e => !dead.has(e.from)) } : w;
}
/** An identifier that nothing uses. */
export function freeId(w: Workflow): string { let n = w.nodes.length + 1; while (stepOf(w, `no-${n}`)) n++; return `no-${n}`; }
const made = (w: Workflow, kind: "retry" | "pause", x: number, y: number): WorkflowNode => ({ id: freeId(w), name: kind === "retry" ? "Tentar de novo" : "Pausar", kind, description: "", agentId: null, timeoutS: 1800, retries: kind === "retry" ? FIRST_LIMIT : 0, x: inside(x), y: inside(y) });
/** The step where the work stops and waits: the one that is there, or a new one under everything. */
export function withPause(w: Workflow, near: WorkflowNode): readonly [Workflow, string] {
  const there = w.nodes.find(n => n.kind === "pause"); if (there) return [w, there.id];
  const pause = made(w, "pause", near.x, Math.max(...foldLimits(w).nodes.map(n => n.y)) + 180); return [{ ...w, nodes: [...w.nodes, pause] }, pause.id];
}
/** The lines of a way that comes back to where it began without passing by a limit or by the person. */
function loopOf(w: Workflow, first: WorkflowEdge): readonly WorkflowEdge[] | null {
  const stops = (id: string) => ["retry", "approval"].includes(stepOf(w, id)?.kind ?? ""), way = new Map<string, WorkflowEdge>(), queue = [first.to];
  if (stops(first.from) || stops(first.to)) return null;
  for (let at = queue.shift(); at; at = queue.shift()) {
    if (at === first.from) { const all: WorkflowEdge[] = [first]; for (let e = way.get(at); e; e = e.from === first.to ? undefined : way.get(e.from)) all.push(e); return all; }
    for (const e of w.edges) if (e.from === at && e.to !== first.to && !way.has(e.to) && !stops(e.to)) { way.set(e.to, e); queue.push(e.to); }
  }
  return null;
}
/** Puts a limit of its own on a line. */
export function addLimit(w: Workflow, key: string, times = FIRST_LIMIT): Workflow {
  const line = w.edges.find(e => keyOf(e) === key), from = stepOf(w, line?.from), to = stepOf(w, line?.to); if (!line || !from || !to || to.kind === "retry") return w;
  // A step of attempts that no line reaches is waiting to be used.
  const spare = w.nodes.find(n => n.kind === "retry" && !n.off && n.id !== w.start && !w.edges.some(e => e.to === n.id));
  const [next, pause] = withPause(w, from), limit = { ...spare ?? made(next, "retry", (from.x + to.x) / 2, Math.max(from.y, to.y) + 130), retries: times };
  return { ...next, nodes: [...next.nodes.filter(n => n !== spare), limit], edges: [...next.edges.filter(e => e.from !== limit.id).map(e => e === line ? { ...e, to: limit.id } : e), { from: limit.id, to: to.id, on: "success" }, { from: limit.id, to: pause, on: "failure" }] };
}
/** The line of this exit leaves, and its limit too when no other line uses it. */
export const cutLine = (w: Workflow, key: string): Workflow => tidy({ ...w, edges: w.edges.filter(e => keyOf(e) !== key) }, w);
/** Links two steps by one exit. A way that would come back without an end gets a limit, on the line of what did not pass. */
export function connect(w: Workflow, from: string, on: EdgeCondition, to: string): Workflow {
  if (from === to || !stepOf(w, from) || !stepOf(w, to)) return w;
  const cut = cutLine(w, keyOf({ from, on })), line: WorkflowEdge = { from, to, on }; let next: Workflow = { ...cut, edges: [...cut.edges, line] };
  for (let i = 0; i < 20; i++) {
    const here = next.edges.find(e => keyOf(e) === keyOf(line))!, loop = loopOf(next, here); if (!loop) break;
    next = addLimit(next, keyOf(loop.find(e => e.on === "failure") ?? here));
  }
  return next;
}
export function setLimit(w: Workflow, key: string, change: Readonly<{ times?: number; then?: string }>): Workflow {
  const limit = limitOf(w, key); if (!limit) return w;
  return { ...w, nodes: change.times === undefined ? w.nodes : w.nodes.map(n => n.id === limit.retry ? { ...n, retries: Math.min(5, Math.max(1, change.times!)) } : n),
    edges: change.then === undefined ? w.edges : [...w.edges.filter(e => !(e.from === limit.retry && e.on === "failure")), ...(change.then ? [{ from: limit.retry, to: change.then, on: "failure" as const }] : [])] };
}
/** A line that spent the same attempts as others gets its own. */
export function ownLimit(w: Workflow, key: string): Workflow {
  const limit = limitOf(w, key); if (!limit || limit.sharedBy < 2) return w;
  const old = stepOf(w, limit.retry)!, own = { ...old, id: freeId(w), y: inside(old.y + 20) };
  return { ...w, nodes: [...w.nodes, own], edges: [...w.edges.map(e => keyOf(e) === key ? { ...e, to: own.id } : e), ...w.edges.filter(e => e.from === old.id).map(e => ({ ...e, from: own.id }))] };
}
/** The end of a line goes to another step. The number of attempts goes with it, if there is still a limit. */
export function moveLine(w: Workflow, key: string, change: Readonly<{ from?: string; to?: string }>, exits: (id: string) => readonly EdgeCondition[]): Workflow {
  const line = foldLimits(w).lines.find(l => l.key === key); if (!line) return w;
  const from = change.from ?? line.from, to = change.to ?? line.to, on = exits(from).includes(line.on) ? line.on : exits(from)[0]; if (!on || from === to) return w;
  const next = connect(change.from ? cutLine(w, key) : w, from, on, to), now = keyOf({ from, on });
  return line.limit && limitOf(next, now) ? setLimit(next, now, { times: line.limit.times, ...(line.limit.then && line.limit.then !== from ? { then: line.limit.then } : {}) }) : next;
}
/** Takes steps out and mends the way: who went to one of them goes to where it went. Nothing that failed, or that asked for the person, starts to pass because of this. */
export function removeSteps(w: Workflow, ids: ReadonlySet<string>): Workflow {
  let now = w;
  for (const id of ids) {
    const gone = stepOf(now, id); if (!gone) continue;
    const out = goes(now, id, "success"), were = hidden(now), before = now.edges.find(e => e.to === id && e.on === "success" && !were.has(e.from))?.from ?? null, end = out ? ["finish", "pause"].includes(stepOf(now, out)?.kind ?? "") : true;
    const edges = now.edges.flatMap(e => {
      if (e.from === id) return []; if (e.to !== id) return [e];
      // The end of the attempts, or a line that comes back through its limit.
      if (were.has(e.from) && e.on === "failure") return [];
      const back = were.has(e.from), sources = back ? now.edges.filter(o => o.to === e.from).map(o => o.from) : [e.from], fits = (to: string | null): to is string => !!to && to !== id && !sources.includes(to) && !were.has(to);
      if (back || e.on === "failure") return fits(out) && !end && gone.kind !== "approval" ? [{ ...e, to: out }] : fits(before) ? [{ ...e, to: before }] : [];
      if (e.on === "human") return fits(out) && stepOf(now, out)!.kind === "approval" ? [{ ...e, to: out }] : [];
      return fits(out) ? [{ ...e, to: out }] : [];
    });
    // Lines whose limit lost where to send back leave with it.
    const lost = new Set([...were.keys()].filter(r => r !== id && !edges.some(e => e.from === r && e.on === "success")));
    now = tidy({ ...now, nodes: now.nodes.filter(n => n.id !== id && !lost.has(n.id)), edges: edges.filter(e => !lost.has(e.to) && !lost.has(e.from)) }, now);
    if (now.start === id) now = { ...now, start: out && stepOf(now, out) ? out : foldLimits(now).nodes[0]?.id ?? "" };
  }
  return now;
}
/** Steps taken to be put somewhere else, with the lines between them. */
export type Piece = Readonly<{ nodes: readonly WorkflowNode[]; lines: readonly Line[] }>;
export function pieceOf(w: Workflow, ids: ReadonlySet<string>): Piece { const f = foldLimits(w); return { nodes: f.nodes.filter(n => ids.has(n.id)), lines: f.lines.filter(l => ids.has(l.from) && ids.has(l.to)) }; }
/** Puts them in a flow, this one or another, each line that goes back with attempts of its own. */
export function putPiece(w: Workflow, piece: Piece, dx: number, dy: number): readonly [Workflow, ReadonlySet<string>] {
  const to = new Map<string, string>(); let now = w;
  for (const n of piece.nodes) { const id = freeId(now); to.set(n.id, id); now = { ...now, start: now.start || id, nodes: [...now.nodes, { ...n, id, x: inside(n.x + dx), y: inside(n.y + dy) }] }; }
  for (const l of [...piece.lines].sort((a, b) => Number(!!a.limit) - Number(!!b.limit))) {
    const from = to.get(l.from)!, key = keyOf({ from, on: l.on }), then = l.limit?.then ? to.get(l.limit.then) ?? (stepOf(w, l.limit.then) ? l.limit.then : undefined) : undefined; now = connect(now, from, l.on, to.get(l.to)!);
    if (l.limit) now = setLimit(limitOf(now, key) ? now : addLimit(now, key), key, { times: l.limit.times, ...(then ? { then } : {}) });
  }
  return [now, new Set(to.values())];
}
