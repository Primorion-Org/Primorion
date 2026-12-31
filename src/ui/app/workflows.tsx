/** Montar: the board of the Estúdio. The pieces at the left, the drawing in the middle and the panel at the right are one frame, and nothing stays over the drawing. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Agent, type WorkflowProblem } from "./api.ts";
import { skillTitle } from "./catalog.tsx";
import { nameOf, W, OFF_NOTES, WORKERS, EXITS, WHEN, addStep, alignAll, beside, FREE, GRID, boundsOf, boxOf, freeExit, handsOf, high, keepHands, place, vacant, told, withHand, type Asking, type Thing, type View } from "./nova/board/model.ts";
import type { Bench, Pane } from "./nova/board/bench.ts";
import { Ask } from "./nova/board/ask.tsx";
import { BoardMenu, type Spot } from "./nova/board/menu.tsx";
import { Canvas, FAR } from "./nova/board/canvas.tsx";
import { Dock, type Picture, type Tool } from "./nova/board/dock.tsx";
import { fileOf, picture } from "./nova/board/picture.ts";
import { freeName, useFlowDraft } from "./nova/board/draft.ts";
import { held, useGestures, type Stage } from "./nova/board/gestures.ts";
import { Panel } from "./nova/board/panel.tsx";
import { Pieces } from "./nova/board/pieces.tsx";
import { roleOf } from "./nova/piece.tsx";
import type { Point } from "./nova/lines.ts";
import { Icon } from "./nova/icons.tsx";
import { FlowBox, type FlowItem } from "./nova/flows.tsx";
import { own, sealOf } from "./nova/own.tsx";
import { ExportButton } from "./nova/installer.tsx";
import { LeaveButton, StudioHead } from "./nova/studio.tsx";
import { USE, UseInProject, wantMissing } from "./nova/flows-use.tsx";
import { documentsOnly, type Workflow, type WorkflowFix, type WorkflowNode } from "../../workflows/definition.ts";
import { addLimit, connect, cutLine, FIRST_LIMIT, foldLimits, keyOf, limitOf, moveLine, ownLimit, pieceOf, putPiece, type Piece, removeSteps, setLimit, withPause } from "../../workflows/limits.ts";
import { Card, Dialog, Empty, Input, plural, useApp, Go } from "./ui.tsx";
import "./nova/board/board.css";

/** A choice of this computer, that holds when the page opens again. */
function useKept(key: string, first: boolean) {
  const [on, setOn] = useState(() => { try { return (localStorage.getItem(key) ?? (first ? "sim" : "nao")) === "sim"; } catch { return first; } });
  return [on, (to: boolean) => { setOn(to); try { localStorage.setItem(key, to ? "sim" : "nao"); } catch { /* holds until the page closes */ } }] as const;
}
/** What was copied. It goes from one flow to another, until the program closes. */
const clip: { piece: Piece | null; times: number } = { piece: null, times: 0 };
/** The flow that was left with changes: the next one says that they are kept, once. */
const parted: { id: string; name: string } = { id: "", name: "" };
const LEFT = 236, RIGHT = 300, STRIP = 46;
/** With less than this for the drawing, the pieces give their place to the panel while it is open. */
const ENOUGH = 700;

/** The board takes the whole window, and stays so from one flow to another. */
const wide = { on: false };
export function Workflows({ id }: { id?: string }) {
  const { state, go, busy, act } = useApp(), flow = useFlowDraft(state, id), { draft, change, undo, redo, past, next, dirty, creating, current, exists } = flow;
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set()), [lineKey, setLineKey] = useState(""), [pane, setPane] = useState<Pane>("");
  const [view, setViewRaw] = useState<View>({ x: 0, y: 0, z: 1 }), [size, setSize] = useState({ w: 900, h: 480 }), [across, setAcross] = useState(1200);
  const [piecesOn, setPiecesOn] = useKept("harness-board-pecas", true), [panelOn, setPanelOn] = useKept("harness-board-painel", true), [map, setMap] = useKept("harness-board-mapa", false), [gridOn, setGridOn] = useKept("harness-board-grade", true), grid = gridOn ? GRID : FREE, /** In a narrow window the pieces cover the drawing, so they wait to be called. */ [called, setCalled] = useState(false);
  const [problems, setProblems] = useState<readonly WorkflowProblem[] | null>(null), [saving, setSaving] = useState<"" | "menu" | "copy" | "official" | "discard">(""), [error, setError] = useState(""), [full, setFull] = useState(wide.on), [history, setHistory] = useState(false), /** A piece was just brought: the list stays open, so that the next one can come. */ [adding, setAdding] = useState(false), [spot, setSpot] = useState<Spot | null>(null), [asking, setAsking] = useState<Asking | null>(null), [tool, setTool] = useState<Tool>("select");
  const withReviewNow = useRef((): string => "");
  const [said, setSaid] = useState<Readonly<{ text: string; /** The button takes back the last change. */ last?: boolean; undo?: () => void; /** Something else that the person may want now. */ offer?: Readonly<{ label: string; run: () => void }> }> | null>(null), [flows, setFlows] = useState<"" | "open" | "start">(""), [using, setUsing] = useState(false), [everywhere, setEverywhere] = useState<Readonly<{ agent: string; skill: string }> | null>(null);
  const area = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), /** Nobody moved the drawing: it goes on fitting in the window. */ fitted = useRef(true), now = useRef(draft), /** What the person used last: the mouse, or Tab. */ byMouse = useRef(false), /** The space bar is down. */ space = useRef<{ step: string; used: boolean } | null>(null);
  const setView = (to: (v: View) => View) => setViewNow(to), touched = () => { fitted.current = false; };

  const { nodes, lines } = useMemo(() => foldLimits(draft), [draft]), hands = useMemo(() => handsOf(draft), [draft.routes]);
  const chosen = useMemo(() => new Set([...sel].filter(x => nodes.some(n => n.id === x))), [sel, nodes]), one = chosen.size === 1 ? nodes.find(n => chosen.has(n.id)) : undefined, line = lines.find(l => l.key === lineKey);
  const content = !!pane || !!line || chosen.size > 0, phone = across < 700, narrow = across - LEFT - RIGHT < ENOUGH, right = panelOn && content && !(adding && (phone ? called : piecesOn) && narrow), slim = across < (full ? 1300 : 880), left = phone ? called && !right : piecesOn && (!right || !narrow);

  const fit = (at = false) => {
    const box = area.current; if (!box) return; const w = box.clientWidth, /* The bar that floats takes the bottom of the board: the drawing fits over it. */ h = box.clientHeight - (box.clientHeight >= 520 ? 56 : 0), o = boundsOf(nodes), far = nodes.length ? stage.current?.reach() : null, b = far ? { x: Math.min(o.x, far[0]), y: Math.min(o.y, far[1]), w: Math.max(o.x + o.w, far[2]) - Math.min(o.x, far[0]), h: Math.max(o.y + o.h, far[3]) - Math.min(o.y, far[1]) } : o; fitted.current = true;
    // The lines and labels that go beyond the steps are in sight too, with less room around. They never make the letters of the steps go away: that only the steps do.
    const most = box.clientWidth >= 1500 ? 1.5 : 1, /* A very wide board shows a small flow larger, so that it does not sit in the middle of empty sides. */ size = (of: typeof o, mx: number, my: number) => Math.min(most, Math.max(.3, Math.floor(Math.min((w - mx) / of.w, (h - my) / of.h) * 100) / 100)), alone = size(o, 48, 76), whole = size(b, 20, 34), /* As it was before the bar and the lines counted: if the letters could be read then, they still can. */ before = Math.min(most, Math.max(.3, Math.floor(Math.min((w - 48) / o.w, (box.clientHeight - 76) / o.h) * 100) / 100)), tight = before >= FAR && alone < FAR, z = tight ? FAR : before >= FAR ? Math.max(FAR, Math.min(alone, whole)) : Math.min(alone, whole);
    // The steps are always whole in sight. The lines and labels around them too, when they fit at this size.
    const fits = b.w * z <= w - 16 && b.h * z <= h - 16, c = fits ? b : o, room = tight ? box.clientHeight : h;
    setSize({ w, h: box.clientHeight }); (at ? setViewNow : glide)({ z, x: (w - c.w * z) / 2 - c.x * z, y: (room - c.h * z) / 2 - c.y * z + (fits ? 0 : 6) });
  };
  now.current = draft;
  /** Where the camera is, where it is going, and the drawing of the screen that takes it there. */
  const eye = useRef(view), goal = useRef(view), ride = useRef(0), stage = useRef<Stage | null>(null), calm = useRef(0), quiet = useRef(0), seen = useRef(view), percent = useRef<HTMLOutputElement>(null), lens = useRef<SVGRectElement>(null);
  /** The camera goes straight to the screen, at each drawing of it. React only hears where it is when it stops, or when the drawing changes of look: the whole board is not made again for each step of the way. */
  const look = (next: View, stop = false) => {
    eye.current = next; stage.current?.view(next); // The number is changed inside its own text: putting another text in its place would make the browser look at the style of the whole page again, because of the rules with :has().
    const shown = percent.current?.firstChild, now = `${Math.round(next.z * 100)}%`; if (shown && shown.nodeValue !== now) shown.nodeValue = now;
    const r = lens.current; if (r) { r.setAttribute("x", String(-next.x / next.z)); r.setAttribute("y", String(-next.y / next.z)); r.setAttribute("width", String(size.w / next.z)); r.setAttribute("height", String(size.h / next.z)); }
    clearTimeout(calm.current); cancelAnimationFrame(quiet.current); const tell = () => { seen.current = eye.current; setViewRaw(eye.current); };
    // It stopped when some time went by and the screen was drawn a few times with nothing new: on a slow computer the time alone goes by between two movements.
    const wait = (left: number) => { quiet.current = requestAnimationFrame(() => left ? wait(left - 1) : tell()); };
    if (stop || next.z < FAR !== seen.current.z < FAR) tell(); else calm.current = window.setTimeout(() => wait(3), 140);
  };
  useEffect(() => () => { clearTimeout(calm.current); cancelAnimationFrame(quiet.current); }, []);
  const setViewNow = (to: View | ((v: View) => View)) => { cancelAnimationFrame(ride.current); const next = typeof to === "function" ? to(eye.current) : to; goal.current = next; look(next); };
  /** It slides, so that the person sees where everything went. Any gesture stops it where it is. */
  const glide = (to: View) => {
    const from = eye.current; if (document.documentElement.hasAttribute("data-still") || document.hidden) { cancelAnimationFrame(ride.current); goal.current = to; return look(to, true); }
    cancelAnimationFrame(ride.current); goal.current = to; const began = performance.now();
    const go = () => { const t = Math.min(1, (performance.now() - began) / 200), k = 1 - (1 - t) ** 3; look(t === 1 ? to : { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k }, t === 1); if (t < 1) ride.current = requestAnimationFrame(go); }; go();
  };
  useEffect(() => () => cancelAnimationFrame(ride.current), []);
  const fitNow = useRef(fit); fitNow.current = fit;
  /** Only as much as needed for these steps to be in sight, and nothing if they are. */
  const reveal = (...some: readonly WorkflowNode[]) => {
    const box = area.current; if (!box || !some.length) return; const b = boundsOf(some), v = eye.current, m = 20, x = b.x * v.z + v.x, y = b.y * v.z + v.y, w = b.w * v.z, h = b.h * v.z, W = box.clientWidth, H = box.clientHeight;
    const dx = x < m ? m - x : x + w > W - m ? Math.max(m - x, W - m - x - w) : 0, dy = y < m + 16 ? m + 16 - y : y + h > H - m ? Math.max(m + 16 - y, H - m - y - h) : 0; if (!dx && !dy) return;
    if (fitted.current) return fitNow.current(); glide({ ...v, x: v.x + dx, y: v.y + dy });
  };
  const zoom = (by: number, x = size.w / 2, y = size.h / 2, slide = false) => { touched(); const to = (v: View) => { const z = Math.min(2, Math.max(.3, Math.round((v.z * by) * 100) / 100)); return held({ z, x: x - (x - v.x) * z / v.z, y: y - (y - v.y) * z / v.z }, nodes, size); }; if (slide) glide(to(goal.current)); else setViewNow(to); };

  /** The board takes what is left of the window, whatever is above it. */
  
  useLayoutEffect(() => {
    const measure = () => { const el = frame.current; if (!el) return; setAcross(el.clientWidth); const page = el.closest<HTMLElement>(".mold-page"); if (page && !el.classList.contains("full")) page.style.setProperty("--brd-top", `${Math.max(40, Math.round(el.getBoundingClientRect().top - page.getBoundingClientRect().top + 16))}px`); if (innerWidth > 760) el.style.height = `${Math.max(460, innerHeight - el.getBoundingClientRect().top - 22)}px`; else el.style.removeProperty("height"); };
    const watch = new ResizeObserver(measure), room = frame.current?.closest("main"); if (room) watch.observe(room); if (frame.current) watch.observe(frame.current); measure(); addEventListener("resize", measure); return () => { watch.disconnect(); removeEventListener("resize", measure); document.querySelector<HTMLElement>(".mold-page")?.style.removeProperty("--brd-top"); };
  }, [exists, full]);
  useLayoutEffect(() => { setSel(new Set()); setLineKey(""); setPane(""); setHistory(false); fit(true); const { id: was, name } = parted; parted.id = ""; setSaid(was && was !== current?.id && was !== flow.keptAs() ? { text: `“${name}” ficou guardado como rascunho.`, offer: { label: "Voltar para ele", run: () => void leave(was) } } : null); }, [flow.turn]);
  // Who came to see what is missing finds the list open.
  useLayoutEffect(() => { if (wantMissing.id && wantMissing.id === (current?.id ?? flow.draftId)) { wantMissing.id = ""; setPane("problems"); setPanelOn(true); } }, [flow.turn]);
  useLayoutEffect(() => { const box = area.current; if (!box) return; const see = () => setSize(s => s.w === box.clientWidth && s.h === box.clientHeight ? s : { w: box.clientWidth, h: box.clientHeight }), watch = new ResizeObserver(see); watch.observe(box); return () => watch.disconnect(); }, [exists]);
  useLayoutEffect(() => { if (fitted.current) fit(); else if (one) reveal(one); }, [size.w, size.h, one?.id]);
  // What is behind the full screen is not reached by the keyboard.
  // Another flow opens as large as this one was. Only leaving the Estúdio ends it.
  useEffect(() => { wide.on = full; }, [full]);
  useEffect(() => () => { setTimeout(() => { if (!/^#\/workflows(\/|$)/.test(location.hash)) wide.on = false; }); }, []);
  useEffect(() => { const behind = document.querySelectorAll(".mold-menu, .bench > .page-head, .bench > .studio-tabs"); behind.forEach(e => e.toggleAttribute("inert", full)); return () => behind.forEach(e => e.removeAttribute("inert")); }, [full]);

  /** Two things that are missing have a way out of one click, that the board knows how to make. */
  const helped = (p: WorkflowProblem): WorkflowProblem => p.fix ? p : p.nodeId && / não diz para onde ir quando passa\.$/.test(p.message) ? { ...p, todo: "Ligue em “Concluir”, se o trabalho termina aqui, ou puxe uma bolinha dela até a próxima etapa.", fix: { label: "Ligar em Concluir", kind: "finish", from: p.nodeId, on: "success" } } : p.message.startsWith("Dá para chegar ao fim sem outra IA conferir") && withReviewNow.current() ? { ...p, fix: { label: `Colocar Revisão antes de ${withReviewNow.current()}`, kind: "review", from: p.nodeId ?? "", on: "success" } } : p;
  const serialized = JSON.stringify(draft);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => api<{ problems: WorkflowProblem[] }>("workflows/check", draft).then(r => { if (live) { setProblems(r.problems.map(helped)); setError(""); } }, e => { if (live) { setProblems([]); setError(e.message); } }), 250);
    return () => { live = false; clearTimeout(timer); };
  }, [serialized]);

  const agentOf = (n: WorkflowNode): Agent | undefined => WORKERS.includes(n.kind) ? state.agents.find(a => a.id === n.agentId)?.body : undefined;
  const titleOf = (skill: string) => { const s = state.skills.find(x => x.id === skill); return s ? skillTitle(s.body) : skill; };
  /** The skills of a place: the ones of the agent, in every flow, and the ones only of here. */
  const skillsOf = (n: WorkflowNode) => { const own = agentOf(n)?.skills ?? []; return [...own.map(s => ({ id: s, here: false })), ...(agentOf(n) ? n.skills ?? [] : []).filter(s => !own.includes(s)).map(s => ({ id: s, here: true }))]; };
  const says = (n: WorkflowNode) => n.off ? "Desligada: passa direto" : n.kind === "retry" ? `Até ${plural(n.retries, "vez", "vezes")}` : WORKERS.includes(n.kind) ? (agentOf(n)?.name === n.name ? "Agente" : agentOf(n)?.name) ?? "Escolha quem faz" : n.kind === "approval" ? "Espera você decidir" : n.kind === "pause" ? "Guarda o motivo" : "Fim do caminho";
  // Whatever changes the flow, what the person arranged in a line only stays while the line is the same.
  const say = (text: string, last = false) => setSaid({ text, last }), edit: Bench["change"] = (to, key) => { setSaid(null); change(w => keepHands(typeof to === "function" ? to(w) : to), key); };
  /** The panel receives the focus when the person asked for it with the keyboard. */
  const focusPanel = () => requestAnimationFrame(() => document.querySelector<HTMLElement>(".fb-panel h2")?.focus());
  /** The step that is not here any more leaves the focus with another, or with the board. */
  const focusBoard = (near = "") => requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-step="${near}"] .fb-open`) ?? area.current)?.focus({ preventScroll: true }));
  /** What the new line does, in one sentence. */
  const went = (w: Workflow, key: string) => { const f = foldLimits(w), l = f.lines.find(x => x.key === key), from = f.nodes.find(n => n.id === l?.from), to = f.nodes.find(n => n.id === l?.to); return l && from && to ? `“${nameOf(from)}” vai para “${nameOf(to)}”${EXITS[from.kind].length > 1 ? ` ${WHEN[l.on]}` : ""}.${l.limit && !limitOf(draft, key) ? ` Como volta atrás, ganhou o limite de ${plural(l.limit.times, "vez", "vezes")}.` : ""}` : "Mudou a ligação."; };
  const choose = (ids: ReadonlySet<string>, key = "") => { setPane(""); setHistory(false); setAsking(null); setSpot(null); setAdding(false); setSel(ids); setLineKey(key); };
  const bringPiece = (piece: Piece, at: Point | undefined, times: number) => {
    const view = eye.current, o = boundsOf(piece.nodes), here = piece.nodes.some(n => nodes.some(x => x.id === n.id)), [px, py] = at ?? (here ? [o.x + 40 * times, o.y + 40 * times] : [(size.w / 2 - view.x) / view.z - o.w / 2, (size.h / 2 - view.y) / view.z - o.h / 2]), dx = place(px, grid) - place(o.x, grid), dy = place(py, grid) - place(o.y, grid);
    const [ax, ay] = vacant(piece.nodes.map(boxOf).map(x => ({ ...x, x: x.x + dx, y: x.y + dy })), nodes.map(boxOf), grid), [next, ids] = putPiece(draft, piece, dx + ax, dy + ay);
    if (next.nodes.length > 40) return say("Um fluxo tem no máximo 40 etapas."); edit(next); choose(ids); say(`Colocou ${ids.size === 1 ? `“${nameOf(piece.nodes[0]!)}”` : `${ids.size} etapas`}.`, true); requestAnimationFrame(() => reveal(...next.nodes.filter(n => ids.has(n.id))));
  };
  /** Another AI in the way, right before the person approves, or before the end: who came there goes to the review, and the review goes on. In one change. */
  const withReview = (w: Workflow): readonly [Workflow, string, string] | null => {
    const f = foldLimits(w), end = f.nodes.find(n => n.kind === "approval" && f.lines.some(l => l.from === n.id && l.on === "success" && f.nodes.find(x => x.id === l.to)?.kind === "finish")) ?? f.nodes.find(n => n.kind === "approval") ?? f.nodes.find(n => n.kind === "finish"), into = end && w.edges.filter(e => e.to === end.id && e.on === "success" && f.nodes.find(n => n.id === e.from)?.kind !== "review");
    if (!end || !into?.length) return null;
    const [added, made] = addStep(w, state.agents, { what: "stop", id: "review", name: "Revisão independente" }, [end.x, end.y - 180], "", grid), [paused, pause] = withPause(added, made);
    let next: Workflow = { ...paused, edges: paused.edges.map(e => into.includes(e) ? { ...e, to: made.id } : e) }; next = connect(next, made.id, "success", end.id); next = connect(next, made.id, "failure", pause); if (end.kind === "approval") next = connect(next, made.id, "human", end.id);
    return [next, made.id, nameOf(end)];
  };
  /** The step that still does not say where the work goes when it passes: the selected one, or the last that was put. */
  const openEnd = () => (one && EXITS[one.kind].includes("success") && !lines.some(l => l.from === one.id && l.on === "success") ? one : undefined) ?? nodes.findLast(n => EXITS[n.kind].includes("success") && !lines.some(l => l.from === n.id && l.on === "success"));
  withReviewNow.current = () => withReview(now.current)?.[2] ?? "";
  const b: Bench = {
    grid, state, flowId: current?.id ?? "", draft, nodes, lines, hands, setHand: (key, hand, said, undoKey) => { edit(w => withHand(w, key, hand), undoKey); if (said) say(said, true); }, change: edit, problems, sel: chosen, one, line, agentOf, titleOf, skillsOf, says, say,
    pick: (n, how = "only") => { const more = new Set(chosen); if (!more.delete(n)) more.add(n); choose(how === "more" ? more : new Set([n])); if (how === "open") { setPanelOn(true); focusPanel(); } },
    pickLine: (key, open) => { choose(new Set(), key); if (open) { setPanelOn(true); focusPanel(); } }, clear: () => { choose(new Set()); },
    setNode: (n, patch, key) => edit(w => ({ ...w, nodes: w.nodes.map(x => x.id === n ? { ...x, ...patch } : x) }), key),
    link: (from, on, to, stay) => { const next = connect(draft, from, on, to), key = keyOf({ from, on }); edit(next); if (!stay) choose(new Set(), key); say(went(next, key), true); },
    cut: key => { edit(cutLine(draft, key)); if (lineKey === key) { setLineKey(""); focusBoard(); } say("Tirou a ligação.", true); },
    move: (key, to) => {
      const old = lines.find(l => l.key === key)!, from = nodes.find(n => n.id === (to.from ?? old.from))!, exits = to.from ? EXITS[from.kind].filter(on => !lines.some(l => l.from === from.id && l.on === on)) : EXITS[from.kind];
      if (!exits.length) return say(`“${nameOf(from)}” já tem todas as saídas ligadas. Mude por ela.`);
      const next = moveLine(draft, key, to, () => exits), now = keyOf({ from: from.id, on: exits.includes(old.on) ? old.on : exits[0]! }); edit(next); choose(new Set(), now); say(went(next, now), true);
    },
    when: (key, on) => { const old = lines.find(l => l.key === key)!, next = connect(cutLine(draft, key), old.from, on, old.to), now = keyOf({ from: old.from, on }); edit(next); choose(new Set(), now); say(went(next, now), true); },
    limit: (key, to) => { edit(to === "own" ? ownLimit(draft, key) : setLimit(draft, key, to), to !== "own" && to.times ? `limit ${key}` : ""); if (to === "own") say("Agora esta linha tem as próprias tentativas.", true); },
    wire: (from, to, ask) => { const on = freeExit(nodes.find(n => n.id === from)!, lines); if (on) b.link(from, on, to); else { choose(new Set()); setAsking({ ...ask, to }); } }, ask: at => { choose(new Set()); setAsking(at); },
    follow: (from, on, thing, [x, y]) => {
      const before = nodes.find(n => n.id === from)!, kind = thing.what === "agent" ? "agent" : thing.id as WorkflowNode["kind"], [to, made] = addStep(draft, state.agents, thing, [x < before.x ? x - W : x, y - high({ kind }) / 2], "", grid), old = lines.find(l => l.from === from && l.on === on), joined = connect(to, from, on, made.id);
      // What came next still comes, after the new one.
      const next = old && EXITS[kind].length ? connect(joined, made.id, "success", old.to) : joined;
      edit(next); choose(new Set([made.id])); say(`Colocou “${nameOf(made)}” depois de “${nameOf(before)}”${old && EXITS[kind].length ? `, no meio do caminho` : ""}.`, true); requestAnimationFrame(() => reveal(made)); focusBoard(made.id);
    },
    turn: key => { const old = lines.find(l => l.key === key)!, to = nodes.find(n => n.id === old.to)!, rest = lines.filter(l => l.key !== key), on = EXITS[to.kind].includes(old.on) && !rest.some(l => l.from === to.id && l.on === old.on) ? old.on : freeExit(to, rest); if (!on) return say(`“${nameOf(to)}” não tem saída livre para isso.`); const next = connect(cutLine(draft, key), to.id, on, old.from), k = keyOf({ from: to.id, on }); edit(next); choose(new Set(), k); say(went(next, k), true); },
    canPaste: !!clip.piece, pickAll: ids => choose(ids),
    copy: ids => { clip.piece = pieceOf(draft, ids); clip.times = 0; say(`${plural(clip.piece.nodes.length, "etapa copiada", "etapas copiadas")}. Ctrl+V coloca aqui ou em outro fluxo.`); },
    paste: at => { if (clip.piece) { clip.times++; bringPiece(clip.piece, at, clip.times); } }, repeat: ids => { if (ids.size) bringPiece(pieceOf(draft, ids), undefined, 1); },
    reveal: n => reveal(n),
    remove: ids => {
      if (!ids.size) return; const names = nodes.filter(n => ids.has(n.id)).map(n => `“${nameOf(n)}”`), next = removeSteps(draft, ids), seen = foldLimits(next), mended = seen.lines.find(l => foldLimits(draft).lines.some(o => o.key === l.key && o.to !== l.to)), at = nodes.findIndex(n => ids.has(n.id)), near = nodes.slice(0, at).findLast(n => !ids.has(n.id));
      edit(next); choose(new Set()); focusBoard(near?.id);
      say(`Tirou ${names.length > 3 ? `${names.length} etapas` : names.join(", ")}.${mended ? ` “${nameOf(seen.nodes.find(n => n.id === mended.from)!)}” agora vai para “${nameOf(seen.nodes.find(n => n.id === mended.to)!)}”.` : ""}`, true);
    },
    giveSkill: (skill, n) => {
      if (!n || !agentOf(n)) return say("Selecione antes a etapa que vai usar a skill, ou solte a skill em cima dela."); if (skillsOf(n).some(s => s.id === skill)) return say(`${agentOf(n)!.name} já usa “${titleOf(skill)}”.`);
      b.setNode(n.id, { skills: [...n.skills ?? [], skill] }); say(`“${titleOf(skill)}” vale para ${agentOf(n)!.name} só neste fluxo.`, true);
    },
    bring: (thing: Thing, spot?: Point, on = "") => {
      if (thing.what === "skill") return b.giveSkill(thing.id, one); const view = eye.current;
      // Where the person dropped it, it stays.
      if (spot) touched();
      // By the button, the end of the way goes after the step that still has nowhere to go, and the review goes before the person approves: neither is left loose.
      if (!spot && thing.what === "stop" && thing.id === "finish" && !(one && freeExit(one, lines))) { const last = openEnd(); if (last) { b.follow(last.id, "success", thing, [last.x + W + 60, last.y + 30]); return setAdding(true); } }
      if (!spot && thing.what === "stop" && thing.id === "review" && !one) { const put = withReview(draft); if (put) { edit(put[0]); choose(new Set([put[1]])); setAdding(true); say(`Colocou “Revisão independente” antes de “${put[2]}”, já ligada.`, true); return void requestAnimationFrame(() => { const n = foldLimits(put[0]).nodes.find(x => x.id === put[1]); if (n) reveal(n); }); } }
      // By the button: after the step that is chosen, when it has where to go.
      const on1 = !spot && one ? freeExit(one, lines) : undefined;
      if (on1 && one) { b.follow(one.id, on1, thing, [one.x + W + 60, one.y + high({ kind: thing.what === "agent" ? "agent" : thing.id as WorkflowNode["kind"] }) / 2]); return setAdding(true); }
      const [to, made] = addStep(draft, state.agents, thing, spot ?? [(size.w / 2 - view.x) / view.z - W / 2, (size.h / 2 - view.y) / view.z - 40], on, grid), between = to.edges.length > draft.edges.length;
      edit(to); choose(new Set([made.id])); setAdding(true); say(between ? `“${nameOf(made)}” entrou no meio do caminho.` : `Colocou “${nameOf(made)}”. Puxe uma bolinha dela para ligar.`, true); requestAnimationFrame(() => reveal(made));
    },
  };
  const g = useGestures(b, area, eye, setView, touched, stage);

  useEffect(() => { const mouse = () => { byMouse.current = true; }, tab = (e: KeyboardEvent) => { if (e.key === "Tab") byMouse.current = false; }; addEventListener("pointerdown", mouse, { capture: true }); addEventListener("keydown", tab, { capture: true }); return () => { removeEventListener("pointerdown", mouse, { capture: true }); removeEventListener("keydown", tab, { capture: true }); }; }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const onBoard = (k: KeyboardEvent) => { const t = k.target as Element; return !!area.current && (area.current.contains(t) || (t === document.body || !t.closest?.(".fb-side, .fb-bar, .fb-foot, .mold-menu, .page-head, .studio-tabs, .title-bar")) && area.current.matches(":hover")); };
      const typing = (e.target as Element).closest?.("input, textarea, select, dialog"), ctrl = e.ctrlKey || e.metaKey, letter = e.key.toLowerCase(); if (document.querySelector("dialog[open]")) return;
      if (ctrl && letter === "s") { e.preventDefault(); if (dirty && !busy) void saveNow.current(); return; }
      if (ctrl && ["z", "y"].includes(letter) && !typing) { e.preventDefault(); setSaid(null); if (letter === "y" || e.shiftKey) redo(); else undo(); }
      else if (ctrl && !typing && ["c", "x", "d", "a", "v"].includes(letter) && !e.shiftKey && (letter === "a" || !getSelection()?.toString())) {
        if (letter === "a") { /* Only with the hand on the drawing. In the panel, in the list of pieces or anywhere else, Ctrl+A is of the browser, and the Delete that comes after it removes nothing here. */ if (!onBoard(e)) return; e.preventDefault(); b.pickAll(new Set(nodes.map(n => n.id))); } else if (letter === "v") { if (clip.piece) { e.preventDefault(); b.paste(); } } else if (chosen.size) { e.preventDefault(); if (letter === "d") b.repeat(chosen); else { b.copy(chosen); if (letter === "x") b.remove(chosen); } }
      }
      else if ((e.key === "F10" && e.shiftKey || e.key === "ContextMenu") && area.current!.contains(e.target as Node)) { e.preventDefault(); const t = e.target as Element, r = t.getBoundingClientRect(), whole = t === area.current; openMenu(t, whole ? r.left + r.width / 2 : r.left + Math.min(40, r.width / 2), whole ? r.top + r.height / 2 : r.top + Math.min(40, r.height / 2)); }
      else if (e.altKey && !ctrl && one && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key) && !typing && area.current!.contains(e.target as Node) && EXITS[one.kind].length) { e.preventDefault(); const side = ({ ArrowRight: "right", ArrowLeft: "left", ArrowUp: "up", ArrowDown: "down" } as const)[e.key as "ArrowUp"], at = beside(one, side), view = eye.current; setAsking({ from: one.id, at, x: at[0] * view.z + view.x, y: at[1] * view.z + view.y - 40 }); }
      else if (letter === "f" && !ctrl && !e.altKey && !typing) { e.preventDefault(); setFull(on => !on); }
      // The tools of the floating bar, with the hand on the board.
      else if (!ctrl && !e.altKey && !typing && ["v", "h", "n", "l", "+", "=", "-", "1"].includes(letter) && onBoard(e)) { e.preventDefault(); if (letter === "v") setTool("select"); else if (letter === "h") setTool("hand"); else if (letter === "n") addHere(); else if (letter === "l") { if (one && freeExit(one, lines)) linkOn(); else say("Selecione antes uma etapa que ainda tenha saída."); } else if (letter === "1") fit(); else zoom(letter === "-" ? 1 / 1.15 : 1.15, undefined, undefined, true); }
      else if ((e.key === "Delete" || e.key === "Backspace") && (line || chosen.size) && !typing) { e.preventDefault(); if (line) b.cut(line.key); else b.remove(chosen); }
      else if (e.key === " " && !ctrl && !typing) { const at = e.target as Element, here = at === document.body || area.current!.contains(at), other = at.closest?.("button, a, [role=button]"); if (!here && !area.current!.matches(":hover") || other && !other.matches(".fb-open") && (here || !byMouse.current)) return; e.preventDefault(); if (!e.repeat) space.current = { step: other?.closest<HTMLElement>("[data-step]")?.dataset.step ?? "", used: false }, area.current!.toggleAttribute("data-space", true); }
      else if (e.key === "Escape") {
        const inPanel = (e.target as Element).closest?.(".fb-panel"), was = one?.id ?? "";
        if (asking) { setAsking(null); focusBoard(asking.from); } else if (history) setHistory(false); else if (content) { choose(new Set()); if (inPanel) requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-step="${was}"] .fb-open`) ?? area.current)?.focus()); }
      }
    };
    // A step with the focus opens when the space bar goes up, if it was not used to move the drawing.
    const up = (e: KeyboardEvent) => { if (e.key !== " " || !space.current) return; e.preventDefault(); const { step, used } = space.current; lose(); if (step && !used) b.pick(step, "open"); }, lose = () => { space.current = null; area.current?.removeAttribute("data-space"); };
    addEventListener("keydown", key); addEventListener("keyup", up); addEventListener("blur", lose); return () => { removeEventListener("keydown", key); removeEventListener("keyup", up); removeEventListener("blur", lose); };
  });
  /** To another flow. What is on the board is kept before, and the next one says it. */
  const leave = async (to: string) => {
    if (dirty) { await flow.keep(); parted.id = flow.keptAs(); parted.name = now.current.name || "Sem nome"; }
    if (to !== "novo" || id !== "novo") return go(`workflows/${to}`); await flow.fresh();
  };
  const another = () => { setFlows(""); if (creating && !nodes.length && !past.length) return say(`“${draft.name || "Sem nome"}” já é um fluxo novo, e ainda está vazio.`); void leave("novo"); };
  /** The steps of a ready one, in this one. The other does not change. */
  const beginFrom = (f: FlowItem) => { setFlows(""); edit(w => ({ ...f.body, name: w.name, description: w.description || f.body.description })); fitted.current = true; say(`As etapas vieram de “${f.name}”, que continua como era.`, true); requestAnimationFrame(() => requestAnimationFrame(() => fitNow.current())); };
  const saveNow = useRef(async () => {}), official = useOfficial(current?.id ?? "", draft);
  /** All to the grid at once, in one change. */
  const tidyUp = () => { const to = alignAll(now.current), many = to.nodes.filter((n, i) => n !== now.current.nodes[i]).length; if (!many) return say("As etapas já estão na grade."); edit(to); say(`${plural(many, "etapa foi", "etapas foram")} para a grade.`, true); };
  /** From the bar: a step in the middle of what is in sight, and what comes after the selected one. */
  const addHere = () => { const v = eye.current, r = area.current!.getBoundingClientRect(); choose(new Set()); setAsking({ from: "", at: [(size.w / 2 - v.x) / v.z, (size.h / 2 - v.y) / v.z], x: r.width / 2 - 130, y: r.height / 2 - 180 }); };
  const linkOn = () => { if (!one) return; const v = eye.current, at = beside(one, "right"); setAsking({ from: one.id, at, x: at[0] * v.z + v.x, y: at[1] * v.z + v.y - 40 }); };
  /** The picture of the flow, to a file or to be pasted somewhere. Copying may be refused by the window of the program: then it says so and offers the file. */
  const snap = (how: Picture) => {
    const ids = how.only && chosen.size ? chosen : null, shown = { nodes: ids ? nodes.filter(n => ids.has(n.id)) : nodes, lines: ids ? lines.filter(l => ids.has(l.from) && ids.has(l.to)) : lines, routeOf: (key: string) => stage.current?.lineOf(key), says, start: draft.start, role: (n: WorkflowNode) => { const a = agentOf(n); return a ? roleOf(a.name) : undefined; } }, name = fileOf(draft.name || "fluxo");
    const made = picture(shown, how.ground), save = (blob: Blob) => { const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); setSaid({ text: `Imagem salva como “${name}”, na pasta de downloads.` }); };
    if (!how.copy) return void made.then(save, e => setSaid({ text: (e as Error).message }));
    const asFile = { label: "Salvar como arquivo", run: () => void made.then(save) };
    try { navigator.clipboard.write([new ClipboardItem({ "image/png": made })]).then(() => setSaid({ text: "Imagem copiada. Cole onde quiser, com Ctrl+V." }), () => setSaid({ text: "Aqui não foi possível copiar a imagem.", offer: asFile })); }
    catch { setSaid({ text: "Aqui não dá para copiar imagens.", offer: asFile }); }
  };
  /** The menu of what is under the pointer, or of what has the focus. */
  const closeMenu = () => { const was = spot; setSpot(null); if (was && document.activeElement?.closest(".fb-context")) requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) (was.line ? document.querySelector<HTMLElement>(`[data-line="${was.line}"]`) : document.querySelector<HTMLElement>(`[data-step="${was.step ?? ""}"] .fb-open`) ?? area.current)?.focus({ preventScroll: true }); }); };
  const openMenu = (target: Element, x: number, y: number) => {
    const r = area.current!.getBoundingClientRect(), view = eye.current, id = target.closest<HTMLElement>("[data-step]")?.dataset.step, key = target.closest("[data-line]")?.getAttribute("data-line") ?? undefined; if (id && !chosen.has(id)) choose(new Set([id])); else if (key) choose(new Set(), key);
    setAsking(null); setSaving(""); setSpot({ x, y, bx: x - r.left, by: y - r.top, at: [(x - r.left - view.x) / view.z, (y - r.top - view.y) / view.z], ...(id ? { step: id } : key ? { line: key } : {}) });
  };
  const wheel = useRef((_: WheelEvent) => {}); wheel.current = e => {
    if ((e.target as Element).closest(".fb-ask, .fb-map, .fls-blank")) return; e.preventDefault(); const r = area.current!.getBoundingClientRect(), many = e.deltaMode ? 24 : 1;
    if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * many)) / 500 * (Math.abs(e.deltaY) < 40 ? 4 : 1)), e.clientX - r.left, e.clientY - r.top);
    touched(); setViewNow(v => held({ z: v.z, x: v.x - (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * many, y: v.y - (e.shiftKey ? 0 : e.deltaY) * many }, nodes, size));
  };
  useEffect(() => { const box = area.current?.parentElement; if (!box) return; const turn = (e: WheelEvent) => wheel.current(e); box.addEventListener("wheel", turn, { passive: false }); return () => box.removeEventListener("wheel", turn); }, [exists]);
  if (!exists) return <><StudioHead on="workflows" /><Card><Empty title="Fluxo não encontrado"><Go to="fluxos">Ver os meus fluxos</Go></Empty></Card></>;

  /** What the button beside a problem does: one change, that can be undone. */
  const repair = (fix: WorkflowFix) => {
    if (fix.kind === "finish") { const end = nodes.find(n => n.kind === "finish"), from = nodes.find(n => n.id === fix.from); if (!from) return; if (end) { edit(connect(draft, from.id, "success", end.id)); return say(`“${nameOf(from)}” agora vai para “${nameOf(end)}” quando passa.`, true); } return b.follow(from.id, "success", { what: "stop", id: "finish", name: "Concluir" }, [from.x + W + 60, from.y + 30]); }
    if (fix.kind === "review") { const put = withReview(draft); if (!put) return say("Não achei onde colocar a revisão. Coloque pela lista de peças."); edit(put[0]); return say(`Colocou “Revisão independente” antes de “${put[2]}”, já ligada.`, true); }
    const over = lines.find(l => l.limit?.retry === fix.from), from = nodes.find(n => n.id === (over?.from ?? fix.from))!;
    edit(w => { if (fix.kind === "limit") return addLimit(w, `${fix.from} ${fix.on}`); const pause = withPause(w, from); return { ...pause[0], edges: [...pause[0].edges.filter(e => !(e.from === fix.from && e.on === fix.on)), { from: fix.from, to: pause[1], on: fix.on }] }; });
    say(over ? `Quando as tentativas de “${nameOf(from)}” acabarem, o trabalho pausa e chama você.` : fix.kind === "limit" ? `“${nameOf(from)}” agora volta com limite de ${plural(FIRST_LIMIT, "vez", "vezes")}.` : `Quando não passar, “${nameOf(from)}” agora pausa e chama você.`, true);
  };
  const point = (p: WorkflowProblem) => { const over = lines.find(l => l.limit?.retry === p.nodeId); if (over) return b.pickLine(over.key, true); const n = nodes.find(x => x.id === p.nodeId); if (!n) return; if (p.fix?.kind === "limit") b.pickLine(`${p.fix.from} ${p.fix.on}`); else b.pick(n.id); reveal(n); };
  const gone = OFF_NOTES.filter(([kind]) => nodes.some(n => n.kind === kind && n.off) && !nodes.some(n => n.kind === kind && !n.off)), wrong = problems?.length ?? 0;
  const note = flow.late ? "Este fluxo ganhou outra versão depois do seu rascunho. Salvar coloca a sua no lugar." : gone[0]?.[1] ?? (problems && !wrong && documentsOnly(draft) ? "Sem testes: só entrega documentos." : "Clique em uma etapa para ver os dados. Arraste uma peça para o board.");
  const users = state.projects.filter(p => !p.archived && p.workflowId === current?.id);
  const whole = !!problems && !wrong && !error, lacks = plural(wrong, "ponto", "pontos");
  const save = async () => {
    setSaving(""); if (whole) { if (official) return setSaving("official"); return void flow.publish(); }
    await flow.keep(); if (!flow.trouble) say(current ? `Rascunho guardado. Os pedidos continuam na versão ${current.version} até você resolver ${lacks}.` : `Rascunho guardado, em Fluxos. Os projetos podem usar este fluxo depois que você resolver ${lacks}.`);
  };
  saveNow.current = save;
  const stands = flow.trouble ? "Não consegui guardar" : dirty ? flow.pending ? "Guardando…" : "Rascunho guardado" : creating ? "" : `Versão ${current!.version}, salva`;
  const acts = <><small className={`save-state ${flow.trouble ? "t-bad" : ""}`} role="status" title={flow.trouble || (dirty && current ? `Os pedidos usam a versão ${current.version} até você salvar outra.` : undefined)}>{dirty && !flow.pending && !flow.trouble && <Icon name="check" />}{stands}</small>
    <button className="secondary" title="Começa outro fluxo. O que está aberto fica guardado." onClick={another}><Icon name="plus" /><span className="fls-word">Novo fluxo</span></button>
    {current && !creating && !dirty && <button className="primary" title="Escolha o projeto. Os próximos pedidos dele passam a seguir este fluxo" onClick={() => setUsing(true)}><Icon name="folder" />{USE}</button>}
    <span className="fb-save"><button className="primary" disabled={busy || !problems || !dirty} title={!dirty ? "Nada mudou desde a última versão" : whole ? "Cria uma versão nova, que os próximos pedidos usam" : `Guarda como está. ${wrong === 1 ? "Falta" : "Faltam"} ${lacks} para virar uma versão.`} onClick={() => void save()}>{whole || !dirty ? "Salvar versão" : "Salvar rascunho"}</button><button className="primary" aria-label="Outras formas de salvar" title="Outras formas de salvar" aria-expanded={saving === "menu"} disabled={busy || !nodes.length && !dirty} onClick={() => setSaving(saving === "menu" ? "" : "menu")}><Icon name="down" /></button>
      {saving === "menu" && <SaveMenu onClose={() => setSaving(s => s === "menu" ? "" : s)}><button disabled={!nodes.length} onClick={() => setSaving("copy")}><Icon name="copy" /><span><b>Salvar como novo</b><small>Cria outro fluxo. O que está aberto continua como na última versão.</small></span></button><button disabled={!dirty} onClick={() => setSaving("discard")}><Icon name="undo" /><span><b>Descartar as mudanças</b><small>{creating ? "O rascunho é apagado." : `Volta para a versão ${current!.version}.`}</small></span></button></SaveMenu>}</span></>;
  const chart = (() => { const o = boundsOf(nodes), p = 60, x = Math.min(o.x, -view.x / view.z) - p, y = Math.min(o.y, -view.y / view.z) - p; return { x, y, w: Math.max(o.x + o.w, (size.w - view.x) / view.z) + p - x, h: Math.max(o.y + o.h, (size.h - view.y) / view.z) + p - y }; })();
  const first = state.agents.find(a => a.id === "planejamento") ?? state.agents[0], openId = current?.id ?? (flow.draftId || "novo");
  const flowTools = <div className="fb-tools-flow"><button className="secondary" disabled={!nodes.length} onClick={() => setSaving("copy")}><Icon name="copy" />Salvar como novo</button>{current && !creating ? <>{!dirty && <ExportButton kind="workflow" id={current.id} name={current.body.name} />}<LeaveButton kind="workflow" id={current.id} onDone={() => { void flow.discard(); go("fluxos"); }} /></> : <button className="ghost bad" disabled={!dirty} onClick={() => setSaving("discard")}><Icon name="trash" />Excluir rascunho</button>}</div>;
  // In a low board the bar would cover the last row of steps: there it stays in the foot, with the same buttons.
  const low = size.h < 520, dock = <Dock tool={tool} onTool={setTool} percent={percent} z={view.z} empty={!nodes.length} chosen={chosen.size} picture={snap} fit={() => fit()} zoom={by => zoom(by, undefined, undefined, true)} add={addHere} link={one && freeExit(one, lines) ? linkOn : null} tidy={nodes.length ? tidyUp : null}
          undo={[past.length ? `Desfazer: ${told(past.at(-1)!, draft)} (Ctrl+Z)` : "Nada para desfazer", past.length ? () => { undo(); setSaid(null); } : null]} redo={[next.length ? `Refazer: ${told(draft, next[0]!)} (Ctrl+Y)` : "Nada para refazer", next.length ? () => { redo(); setSaid(null); } : null]} />;
  return <div className="bench"><StudioHead on="workflows">{!full && acts}</StudioHead>
    <section ref={frame} onContextMenu={e => { const t = e.target as Element; if (t.closest("input, textarea, select")) return; e.preventDefault(); if (t.closest(".fb-canvas, .fb-blank")) openMenu(t, e.clientX, e.clientY); }} className={`fb ${full ? "full" : ""} ${low ? "brd-low" : ""} ${phone ? "phone" : ""} ${slim ? "fls-slim" : ""}`} aria-label="Board" style={{ "--left": `${left && !phone ? LEFT : STRIP}px`, "--right": phone ? "0px" : `${right ? RIGHT : STRIP}px` } as object}>
      <div className="fb-bar"><button className="fls-open" aria-haspopup="dialog" aria-label={`Fluxo aberto: ${draft.name || "Sem nome"}. Meus fluxos`} title="Veja todos os seus fluxos e troque de um para outro" onClick={() => { if (dirty) void flow.keep(); setSpot(null); setFlows("open"); }}><Icon name="flow" /><b>{draft.name || "Sem nome"}</b><span><span className="fls-word">Meus fluxos</span><Icon name="down" /></span></button>
        <button className="fb-b words" aria-pressed={right && pane === "flow"} title="Nome, descrição, exportar e excluir" onClick={() => { if (right && pane === "flow") return setPane(""); setAdding(false); setPane("flow"); setPanelOn(true); }}><Icon name="pen" /><span className="fls-word">Dados do fluxo</span></button><i className="fb-sep" />
        <span className="fb-past"><button className="fb-b words" aria-label="O que você mexeu" aria-expanded={history} disabled={!past.length} title="Tudo o que você mexeu desde que abriu, para voltar a qualquer ponto" onClick={() => setHistory(!history)}><Icon name="clock" /><span className="fls-word">Histórico</span><Icon name={history ? "up" : "down"} /></button>
          {history && past.length > 0 && <ol aria-label="O que você mexeu">{past.map((w, i) => ({ i, text: told(w, past[i + 1] ?? draft) })).reverse().slice(0, 12).map(({ i, text }, n) => <li key={i}><button title="Voltar para antes disto" onClick={() => { undo(past.length - i); setHistory(false); setSaid(null); }}><span>{text}</span><small>{n ? "Voltar até aqui" : "Desfazer"}</small></button></li>)}</ol>}</span>
        <i className="fb-sep" /><button className="fb-b words" aria-pressed={gridOn} title={gridOn ? "As etapas grudam nos pontos do board. Segure Alt para soltar em qualquer lugar." : "As etapas passam a grudar nos pontos do board"} onClick={() => { setGridOn(!gridOn); if (gridOn) return setSaid({ text: "A grade não prende mais as etapas." }); setSaid(alignAll(draft).nodes.some((n, i) => n !== draft.nodes[i]) ? { text: "As etapas agora grudam na grade.", offer: { label: "Alinhar tudo agora", run: tidyUp } } : { text: "As etapas agora grudam na grade. Todas já estão nela." }); }}><Icon name="icons" /><span className="fls-word">Alinhar à grade</span></button>
        <span className="grow" />{full && acts}<button className="fb-b words" title={full ? "Volta ao tamanho de antes (F)" : "O board ocupa a janela inteira (F)"} onClick={() => setFull(!full)}><Icon name={full ? "shrink" : "expand"} /><span className="fls-word">{full ? "Sair da tela cheia" : "Tela cheia"}</span></button></div>
      <Pieces b={b} g={g} open={left} onOpen={on => { if (phone) setCalled(on); else setPiecesOn(on); if (on && right && narrow) choose(new Set()); }} />
      <div className="fb-middle"><Canvas holds={tool === "hand"} b={b} g={g} area={area} view={view} eye={eye} stage={stage} hand={() => { if (space.current) space.current.used = true; return !!space.current || tool === "hand"; }} onStop={() => setViewNow(v => v)} onView={to => { touched(); setViewNow(v => held(to(v), nodes, size)); }} />
        {!nodes.length && <div className="fb-blank"><div className="fls-blank"><h2>{creating ? "Primeiro passo: escolha como começar" : "Este fluxo ficou sem etapas"}</h2>{creating && <Input label="Como ele vai se chamar?" value={draft.name} max={80} onChange={name => edit(w => ({ ...w, name }), "name")} />}
          <div className="fls-ways"><section><h3>Comece de um fluxo pronto</h3><p>As etapas vêm para cá e você muda o que quiser. O pronto continua como era.</p><button className="primary" onClick={() => setFlows("start")}><Icon name="flow" />Escolher um pronto</button></section>
            <section><h3>Comece por uma etapa</h3><p>Coloque quem começa o trabalho. As outras etapas vêm da lista de peças{phone ? "" : ", à esquerda"}.</p>{first && <button className="secondary" onClick={() => b.bring({ what: "agent", id: first.id, name: first.body.name })}><Icon name="plus" />Colocar {first.body.name}</button>}</section></div></div></div>}
        {asking && <Ask key={`${asking.from} ${asking.to ?? ""} ${asking.x} ${asking.y}`} b={b} ask={asking} size={size} onClose={() => setAsking(null)} />}
        {!low && dock}
        {map && nodes.length > 0 && <div className="fb-map"><svg viewBox={`${chart.x} ${chart.y} ${chart.w} ${chart.h}`} role="img" aria-label="Mapa do fluxo" onPointerDown={e => { const r = e.currentTarget.getBoundingClientRect(), s = Math.min(r.width / chart.w, r.height / chart.h), x = (e.clientX - r.left - (r.width - chart.w * s) / 2) / s + chart.x, y = (e.clientY - r.top - (r.height - chart.h * s) / 2) / s + chart.y; touched(); const v = eye.current; glide(held({ ...v, x: size.w / 2 - x * v.z, y: size.h / 2 - y * v.z }, nodes, size)); }}>
          {nodes.map(n => <rect key={n.id} className={`m-${n.kind}`} x={n.x} y={n.y} width={W} height={high(n)} rx="14" />)}<rect ref={lens} className="m-view" x={-view.x / view.z} y={-view.y / view.z} width={size.w / view.z} height={size.h / view.z} rx="18" vectorEffect="non-scaling-stroke" /></svg></div>}</div>
      <Panel b={b} pane={pane} open={right} onOpen={on => { setPanelOn(on); if (on) setAdding(false); if (on && !content) setPane(wrong ? "problems" : "flow"); }} onPane={p => { setAdding(false); setPane(p); setPanelOn(true); }} error={error} repair={repair} point={point} everywhere={(agent, skill) => setEverywhere({ agent, skill })} flowTools={flowTools} />
      <div className="fb-foot">{low && dock}<button className="fb-b words" aria-pressed={map} title="Mostra ou esconde o mapa pequeno" onClick={() => setMap(!map)}><Icon name="panel" />Mapa</button>
        <span className={`fb-say ${!said && gone.length ? "t-warn" : ""}`} role="status"><span title={said?.text ?? note}>{said?.text ?? note}</span>{said?.offer && <button className="secondary" onClick={said.offer.run}>{said.offer.label}</button>}{said && (said.last || said.undo) && <button className="secondary" onClick={() => { if (said.undo) return said.undo(); undo(); setSaid(null); }}>Desfazer</button>}</span>
        {error || wrong ? <button className="fb-verdict warn" aria-expanded={right && pane === "problems"} onClick={() => { if (right && pane === "problems") return setPane(""); setAdding(false); setPane("problems"); setPanelOn(true); }}><Icon name="alert" />{error ? "Não consegui conferir" : wrong === 1 ? "Falta 1 ponto" : `Faltam ${wrong} pontos`}</button> : !problems ? <span className="fb-verdict">Conferindo…</span> : <span className="fb-verdict ok"><Icon name="check" />{dirty ? "Completo, falta salvar" : creating ? "" : "Pronto para usar"}</span>}</div>
      {spot && <BoardMenu key={`${spot.x} ${spot.y} ${spot.step ?? spot.line ?? ""}`} b={b} spot={spot} onClose={closeMenu} board={{ picture: snap, fit: () => fit(), tidy: tidyUp, full: () => setFull(on => !on), isFull: full, gridOn, grid: () => setGridOn(!gridOn) }} />}</section>
    {using && current && <UseInProject id={current.id} onClose={() => setUsing(false)} />}
    {flows === "open" && <FlowBox title="Meus fluxos" open={{ id: openId, body: draft }} onNew={another} onClose={() => setFlows("")} onPick={f => { setFlows(""); if (f.id !== openId) void leave(f.id); }} note={dirty && (flow.trouble ? `Não consegui guardar o que você mudou em “${draft.name || "Sem nome"}”: ${flow.trouble}` : `O que você fez em “${draft.name || "Sem nome"}” fica guardado como rascunho. Pode trocar sem perder nada.`)} bad={!!flow.trouble} />}
    {flows === "start" && <FlowBox title="Começar de um fluxo pronto" start open={{ id: openId, body: draft }} onClose={() => setFlows("")} onPick={beginFrom} />}
    {saving === "copy" && <CopyBox name={freeName(state, `${(current?.body.name ?? draft.name) || "Fluxo"} (cópia)`.slice(0, 74))} whole={whole} lacks={lacks} old={current?.body.name ?? ""} onClose={() => setSaving("")} onSave={name => { setSaving(""); void (whole ? flow.publish(name) : flow.copy(name)); }} />}
    {saving === "official" && <Dialog title={`Mudar “${current!.body.name}”?`} onClose={() => setSaving("")}><div className="stack"><p>Este fluxo veio pronto e testado. Para experimentar sem mexer nele, salve a sua versão como um fluxo novo.</p>{users.length > 0 ? <p className="notice warn">{users.length === 1 ? "O projeto" : "Os projetos"} {users.map(p => p.name).join(", ")} {users.length === 1 ? "usa" : "usam"} este fluxo. Se você mudar o original, os próximos pedidos seguem a mudança.</p> : <p className="muted">Nenhum projeto usa este fluxo agora.</p>}
      <footer className="row end"><button className="secondary" disabled={busy} onClick={() => { setSaving(""); void flow.publish(); }}>Mudar o original</button><button className="primary" data-first onClick={() => setSaving("copy")}>Salvar como novo</button></footer></div></Dialog>}
    {saving === "discard" && <Dialog title={creating ? `Excluir o rascunho “${draft.name || "Sem nome"}”?` : "Descartar as mudanças?"} onClose={() => setSaving("")}><div className="stack"><p className={creating ? "" : "notice warn"}>{creating ? "Ele nunca foi salvo como versão, então não dá para recuperar depois." : `O board volta para a versão ${current!.version}. O que você mexeu desde então sai, e não dá para refazer.`}</p><footer className="row end"><button className="secondary" onClick={() => setSaving("")}>Voltar</button><button className={creating ? "danger" : "primary"} disabled={busy} onClick={() => { setSaving(""); setSaid(null); choose(new Set()); void flow.discard(); }}>{creating ? "Excluir rascunho" : "Descartar"}</button></footer></div></Dialog>}
    {everywhere && <Everywhere {...everywhere} title={titleOf(everywhere.skill)} here={current?.id ?? ""} hereName={draft.name || "Sem nome"} onClose={() => setEverywhere(null)} onDone={undoIt => { setEverywhere(null); setSaid({ text: `“${titleOf(everywhere.skill)}” vale agora em todos os fluxos deste agente.`, undo: () => { undoIt(); setSaid(null); } }); }} act={act} />}</div>;
}

/** Whether saving would change, for the first time, a flow that came ready and tested. Only moving the steps does not. */
function useOfficial(id: string, draft: Workflow): boolean {
  const { state } = useApp();
  return useMemo(() => { const it = own(state).find(o => o.kind === "workflow" && o.id === id); if (!it || it.from === "voce" || it.from === "arquivo" || sealOf(it, state) !== "oficial") return false; return sealOf(it, { ...state, workflows: state.workflows.map(w => w.id === id ? { ...w, body: draft } : w) }) !== "oficial"; }, [state, id, draft]);
}
/** What opens beside the button that saves. A click anywhere else closes it. */
function SaveMenu({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("button:enabled")?.focus(); const out = (e: Event) => { if (!box.current?.parentElement?.contains(e.target as Node)) onClose(); }, key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; e.stopImmediatePropagation(); onClose(); box.current?.parentElement?.querySelector<HTMLElement>("[aria-expanded]")?.focus(); };
    addEventListener("pointerdown", out); addEventListener("focusin", out); addEventListener("keydown", key, { capture: true }); return () => { removeEventListener("pointerdown", out); removeEventListener("focusin", out); removeEventListener("keydown", key, { capture: true }); };
  }, []);
  return <div className="fb-menu" ref={box}>{children}</div>;
}
function CopyBox({ name: first, whole, lacks, old, onClose, onSave }: { name: string; whole: boolean; lacks: string; old: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(first), good = name.trim();
  return <Dialog title="Salvar como novo" onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); if (good) onSave(good); }}><Input label="Nome do fluxo novo" value={name} onChange={setName} max={80} /><p className="muted">{old && `“${old}” continua como na última versão. `}{whole ? "Nenhum projeto usa o fluxo novo ainda: depois de salvar, clique em “Usar em um projeto”." : `Fica como rascunho até você resolver ${lacks}.`}</p>
    <footer className="row end"><button type="button" className="secondary" onClick={onClose}>Voltar</button><button className="primary" disabled={!good}>Salvar como novo</button></footer></form></Dialog>;
}

/** Giving the skill to the agent itself changes every flow where it works, so the person sees which ones before. */
function Everywhere({ agent, skill, title, here, hereName, onClose, onDone, act }: { agent: string; skill: string; title: string; here: string; hereName: string; onClose: () => void; onDone: (undo: () => void) => void; act: (work: () => Promise<unknown>, done?: string) => Promise<boolean> }) {
  const { state, busy } = useApp(), of = state.agents.find(a => a.id === agent)!;
  const flows = [...state.workflows.filter(w => w.id !== here && w.body.nodes.some(n => n.agentId === agent)).map(w => [w.id, w.body.name] as const), [here, hereName] as const], projects = state.projects.filter(p => !p.archived && flows.some(([id]) => id === p.workflowId));
  const give = async (skills: (own: readonly string[]) => readonly string[], done?: string) => {
    let ok = false;
    // The version of now is asked again: undoing comes after another version was made.
    await act(async () => { const now = (await api<Readonly<{ version: number; body: Agent }>[]>(`agents/${agent}/history`))[0]!; await api("agents", { id: agent, expectedVersion: now.version, body: { ...now.body, skills: skills(now.body.skills) } }); ok = true; }, done); return ok;
  };
  return <Dialog title={`Usar “${title}” em todos os fluxos?`} onClose={onClose}><div className="stack everywhere"><p>O agente <b>{of.body.name}</b> passa a seguir esta skill sempre, em {flows.length === 1 ? "todo fluxo onde você o colocar. Hoje ele só trabalha neste:" : `${flows.length} fluxos:`}</p>
    <ul className="bullets">{flows.map(([id, name]) => <li key={id}>{name}{id === here && " (este)"}</li>)}</ul>
    <p>{projects.length ? <>{projects.length === 1 ? "O projeto" : "Os projetos"} <b>{projects.map(p => p.name).join(", ")}</b> {projects.length === 1 ? "usa um desses fluxos" : "usam esses fluxos"}. </> : "Nenhum projeto usa esses fluxos agora. "}Os pedidos que já começaram não mudam.</p>
    <footer className="row end"><button className="secondary" disabled={busy} onClick={() => void give(own => [...new Set([...own, skill])]).then(ok => { if (ok) onDone(() => void give(own => own.filter(s => s !== skill), "Voltou a valer só neste fluxo.")); })}>{flows.length === 1 ? "Mudar o agente" : `Mudar nos ${flows.length} fluxos`}</button><button className="primary" autoFocus onClick={onClose}>Só neste fluxo</button></footer></div></Dialog>;
}
