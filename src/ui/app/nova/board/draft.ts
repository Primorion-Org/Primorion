/** The flow that is open: what is on the board now, everything that was done to it, the draft that is kept by itself, and saving. */
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { api, type FlowDraft as Kept, type Revision, type State } from "../../api.ts";
import { useApp } from "../../ui.tsx";
import { EMPTY_WORKFLOW, type Workflow } from "../../../../workflows/definition.ts";

type Hist = Readonly<{ past: readonly Workflow[]; now: Workflow; next: readonly Workflow[]; key: string; at: number }>;
export type Change = Workflow | ((now: Workflow) => Workflow);
type Act = Readonly<{ do: "change"; to: Change; key: string; at: number }> | Readonly<{ do: "undo"; steps: number }> | Readonly<{ do: "redo" }> | Readonly<{ do: "open"; flow: Workflow }> | Readonly<{ do: "saved"; sent: Workflow; flow: Workflow }>;
const opened = (now: Workflow): Hist => ({ past: [], now, next: [], key: "", at: 0 });
/** Every change goes through here, so that all of them can be undone. Several with the same key, one right after the other, are one. */
export function step(s: Hist, a: Act): Hist {
  switch (a.do) {
    case "open": return opened(a.flow);
    // As the program wrote it, unless the person went on drawing.
    case "saved": return s.now === a.sent ? { ...s, now: a.flow, key: "" } : s;
    case "undo": { const at = s.past.length - a.steps, back = s.past[at]; return back ? { past: s.past.slice(0, at), now: back, next: [...s.past.slice(at + 1), s.now, ...s.next], key: "", at: 0 } : s; }
    case "redo": { const on = s.next[0]; return on ? { past: [...s.past, s.now], now: on, next: s.next.slice(1), key: "", at: 0 } : s; }
    case "change": { const now = typeof a.to === "function" ? a.to(s.now) : a.to; if (now === s.now || JSON.stringify(now) === JSON.stringify(s.now)) return s; const same = !!a.key && a.key === s.key && a.at - s.at < 900; return { past: same ? s.past : [...s.past.slice(-60), s.now], now, next: [], key: a.key, at: a.at }; }
  }
}
/** A name that no flow here has, saved or not. */
export function freeName(state: Pick<State, "workflows" | "drafts">, wish: string): string { const has = (name: string) => [...state.workflows, ...state.drafts ?? []].some(w => w.body.name.trim().toLowerCase() === name.toLowerCase()); let name = wish; for (let n = 2; has(name); n++) name = `${wish} ${n}`; return name; }

/** A new one that nobody touched. Asking for a new flow opens it again, so that the list does not fill with empty ones. */
const untouched = (d: Kept) => d.base === 0 && !d.body.nodes.length && !d.body.description && new RegExp(`^${EMPTY_WORKFLOW.name}( \\d+)?$`).test(d.body.name);
type Opened = Readonly<{ /** The draft was taken away because nothing was left in it: the board stays. */ emptied?: boolean; /** Changes only when another flow opens. */ turn: number; edited: Revision<"workflow"> | undefined; /** What is saved, or how a new one begins. */ body: Workflow; draftId: string | null; /** Somebody saved another version after this draft began. */ late: boolean }>;
const WAIT = 800;
export function useFlowDraft(state: State, id: string | undefined) {
  const { act, go, setDirty, refresh } = useApp(), drafts = state.drafts ?? [], flows = state.workflows;
  const find = (turn: number, not = "", all = drafts): Opened & { start: Workflow } => {
    const draft = id === "novo" ? all.find(d => d.id !== not && untouched(d)) : drafts.find(d => d.id === id), edited = flows.find(w => w.id === id) ?? (id ? undefined : flows[0]), mine = draft ?? drafts.find(d => d.id === edited?.id);
    const body = edited?.body ?? { ...EMPTY_WORKFLOW, name: mine ? EMPTY_WORKFLOW.name : freeName({ workflows: flows, drafts: all }, EMPTY_WORKFLOW.name) };
    return { turn, edited, body, draftId: edited?.id ?? mine?.id ?? null, late: !!mine && !!edited && mine.base !== edited.version, start: mine?.body ?? body };
  };
  const [open, setOpen] = useState(() => find(0)), [hist, send] = useReducer(step, open.start, opened), [trouble, setTrouble] = useState(""), [pending, setPending] = useState(false);
  const draft = hist.now, text = JSON.stringify(draft), creating = !open.edited, /** A new one that nobody touched is not kept: opened and left, it leaves nothing in the list. */ dirty = creating ? !untouched({ id: "", base: 0, body: draft, updatedAt: 0 }) : text !== JSON.stringify(open.body), exists = creating ? id === "novo" || drafts.some(d => d.id === id) || !!open.draftId || !!open.emptied : flows.some(w => w.id === open.edited!.id);
  // What the program has kept of this draft. Null: nothing.
  const kept = useRef<string | null>(open.start === open.body ? null : JSON.stringify(open.start)), line = useRef<Promise<void>>(Promise.resolve()), here = useRef({ text, dirty, open }); here.current = { text, dirty, open };
  /** One at a time, so that a new flow is never kept twice. */
  const keep = () => line.current = line.current.then(async () => {
    const { text, dirty, open } = here.current, want = dirty ? text : null; if (want === kept.current) { setPending(false); return; }
    try {
      if (want === null) {
        if (open.draftId) await api(`workflows/drafts/${open.draftId}/remove`, {});
        // A new one leaves whole: the next change makes another draft.
        if (open.draftId && !open.edited) { setOpen(o => o.turn === open.turn ? { ...o, draftId: null, emptied: true } : o); here.current = { ...here.current, open: { ...here.current.open, draftId: null, emptied: true } }; }
      }
      else {
        const saved = await api<Kept>("workflows/drafts", { id: open.draftId, base: open.edited?.version ?? 0, body: JSON.parse(want) });
        if (!open.draftId) { setOpen(o => o.turn === open.turn ? { ...o, draftId: saved.id } : o); here.current = { ...here.current, open: { ...here.current.open, draftId: saved.id } }; }
      }
      kept.current = want; setTrouble(""); await refresh();
    } catch (e) { setTrouble((e as Error).message); }
    setPending(here.current.dirty ? here.current.text !== kept.current : kept.current !== null);
  });
  const start = (to: ReturnType<typeof find>) => { kept.current = to.start === to.body ? null : JSON.stringify(to.start); setOpen(to); send({ do: "open", flow: to.start }); setTrouble(""); setPending(false); };
  // Another flow, or a newer version of this one that nobody here was changing.
  const version = flows.find(w => w.id === open.edited?.id)?.version;
  useLayoutEffect(() => { if (open.edited && version && version !== open.edited.version && !dirty) start(find(open.turn)); }, [version]);
  // One that this window did not know yet when the screen opened.
  const arrived = !!id && id !== "novo" && !open.edited && !open.draftId && (flows.some(w => w.id === id) || drafts.some(d => d.id === id));
  useLayoutEffect(() => { if (arrived) start(find(open.turn + 1)); }, [arrived]);
  // The address of the one that is open, so that a reload comes back to it.
  useEffect(() => { if (id === "novo" && open.draftId && location.hash === "#/workflows/novo") history.replaceState(null, "", `#/workflows/${open.draftId}`); }, [open.draftId, open.turn]);
  useEffect(() => {
    if ((dirty ? text : null) === kept.current) { setPending(false); return; }
    setPending(true); const timer = setTimeout(() => void keep(), creating && !open.draftId ? 0 : WAIT); return () => clearTimeout(timer);
  }, [text, dirty, open.turn]);
  // Leaving the screen keeps what is there. Only what could not be kept is asked about.
  useEffect(() => () => { void keep(); }, []);
  useEffect(() => { setDirty(!!trouble); return () => setDirty(false); }, [trouble]);
  useEffect(() => { if (!pending) return; const leave = (e: BeforeUnloadEvent) => { void keep(); e.preventDefault(); }; addEventListener("beforeunload", leave); return () => removeEventListener("beforeunload", leave); }, [pending]);

  /** In the same line as what is kept by itself, so that a draft never comes back after it left. */
  const alone = (work: () => Promise<void>): Promise<void> => { const done = line.current.then(work); line.current = done.catch(() => {}); return done; };
  const forget = () => { kept.current = here.current.dirty ? here.current.text : null; };
  /** A version that executions may use. `name`: as another flow, and the one that is open stays as it was. */
  const publish = (name?: string) => act(() => alone(async () => {
    const { draftId } = here.current.open, body = name ? { ...draft, name } : draft, fresh = !!name || !open.edited;
    const saved = await api<Revision<"workflow">>("workflows", { id: fresh ? null : open.edited!.id, expectedVersion: fresh ? 0 : version ?? open.edited!.version, body, draft: draftId });
    forget(); setTrouble(""); setDirty(false);
    if (fresh) { await refresh(); return go(`workflows/${saved.id}`); }
    setOpen(o => ({ ...o, edited: saved, body: saved.body, late: false })); send({ do: "saved", sent: draft, flow: saved.body });
  }), name ? "Cópia criada. Você está nela, e o outro fluxo continua como era." : "Nova versão salva. Pedidos em andamento continuam na versão anterior.");
  /** The same, of one that still lacks something: only a draft. */
  const copy = (name: string) => act(() => alone(async () => { const { draftId } = here.current.open, saved = await api<Kept>("workflows/drafts", { id: null, base: 0, body: { ...draft, name } }); if (draftId) await api(`workflows/drafts/${draftId}/remove`, {}); forget(); await refresh(); go(`workflows/${saved.id}`); }), "Cópia guardada como rascunho. Você está nela.");
  return {
    draft, dirty, creating, exists, draftId: open.draftId, current: open.edited, turn: open.turn, /** Also when the other version arrives while this one is being drawn. */ /** The address of what is kept of this one now. Empty: it is not kept as it is. */ keptAs: () => here.current.dirty && kept.current === here.current.text ? here.current.open.draftId ?? "" : "", late: open.late || dirty && !!open.edited && version !== undefined && version !== open.edited.version, trouble, pending, past: hist.past, next: hist.next, keep, publish, copy,
    change: (to: Change, key = "") => send({ do: "change", to, key, at: Date.now() }), undo: (steps = 1) => send({ do: "undo", steps }), redo: () => send({ do: "redo" }),
    /** Back to what is saved, and the draft leaves. A new flow leaves whole. */
    discard: () => alone(async () => { const { draftId } = here.current.open; try { if (draftId && kept.current !== null) await api(`workflows/drafts/${draftId}/remove`, {}); } catch (e) { setTrouble((e as Error).message); return; } forget(); setTrouble(""); if (creating) { go("workflows"); await refresh(); return; } setOpen(o => ({ ...o, late: false })); send({ do: "open", flow: open.body }); await refresh(); }),
    /** Another new flow, from a new flow. */
    fresh: async () => { await keep(); history.replaceState(null, "", "#/workflows/novo"); const { draftId } = here.current.open; start(find(open.turn + 1, draftId ?? "", [...drafts.filter(d => d.id !== draftId), { id: draftId ?? "", base: 0, body: draft, updatedAt: 0 }])); },
  };
}
export type FlowDraft = ReturnType<typeof useFlowDraft>;
