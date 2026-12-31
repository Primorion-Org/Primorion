/** The gestures of the board: which one is happening now, what it would do, and what it did when the button goes up. Until then nothing changes in the flow, so giving up is only forgetting. */
import { useRef, type PointerEvent as Down, type RefObject } from "react";
import type { WorkflowNode } from "../../../../workflows/definition.ts";
import { hits, nearLine, type Line as Drawn, type Point } from "../lines.ts";
import type { Bench } from "./bench.ts";
import { boundsOf, boxOf, EXITS, beside, FREE, moveSteps, place, stepAt, stick, vacant, type Guide, W, type Thing, type View } from "./model.ts";
import { partNear, pullStretch, sideNear, type Hand, type Routed } from "./route.ts";
import { press as pressed, type Press } from "./press.ts";

/** What is drawn by React in the middle of a gesture. Moving a step, a stretch of a line, a label or the whole drawing is not here: it goes straight to the screen, through the `Stage`. */
export type Gesture = /** One end of a line. `own`: the side of its own step where it would stay. */ Readonly<{ kind: "end"; key: string; side: "from" | "to"; start: Point; at: Point; over: string; own: string }>
  | /** The area that chooses, in the drawing. */ Readonly<{ kind: "area"; a: Point; z: Point }>
  | Readonly<{ kind: "pull"; from: string; start: Point; at: Point; over: string }>
  | Readonly<{ kind: "carry"; thing: Thing; x: number; y: number; inside: boolean; /** The step under the pointer, or the line. */ over: string; line: string }>;
/** Part of the drawing is always in sight. */
export const held = (v: View, nodes: readonly WorkflowNode[], size: Readonly<{ w: number; h: number }>, keep = 80): View => { const b = boundsOf(nodes); return { z: v.z, x: Math.min(size.w - keep - b.x * v.z, Math.max(keep - (b.x + b.w) * v.z, v.x)), y: Math.min(size.h - keep - b.y * v.z, Math.max(keep - (b.y + b.h) * v.z, v.y)) }; };

/** What the drawing does without React, at each movement of the mouse. */
export type Stage = Readonly<{
  /** The steps that go with the hand, by how much, and the lines as they would be. Nothing of this is in the flow yet. */ live: (to: Readonly<{ ids?: ReadonlySet<string>; dx?: number; dy?: number; guides?: readonly Guide[]; hands?: ReadonlyMap<string, Hand> }>) => void;
  /** Everything back to what the flow says. `kept`: the flow is about to say the same as the screen. */ rest: (kept: boolean) => void;
  /** Where the camera is. */ view: (v: View) => void; /** A word for the look of the whole board, while something goes on. */ mood: (name: string, on: boolean) => void;
  /** The line as it is drawn now. */ lineOf: (key: string) => Routed | undefined;
  /** How far the lines and their labels go beyond the steps: left, top, right, bottom of all that is drawn. */ reach: () => readonly [number, number, number, number] | null;
}>;
export function useGestures(b: Bench, area: RefObject<HTMLDivElement | null>, eye: RefObject<View>, setView: (to: (v: View) => View) => void, touched: () => void, stage: RefObject<Stage | null>) {
  // What React draws of a gesture is kept apart, so that only the small parts that show it are drawn again.
  const store = useRef({ now: null as Gesture | null, heard: new Set<() => void>() }).current, setNow = (to: Gesture | null) => { if (store.now === to) return; store.now = to; for (const tell of store.heard) tell(); };
  const watch = (tell: () => void) => { store.heard.add(tell); return () => { store.heard.delete(tell); }; };
  // A gesture lasts for many drawings of the screen: it reads what is there at that moment.
  const live = useRef({ b, lines: new Map<string, Drawn>() as ReadonlyMap<string, Drawn> }); live.current = { ...live.current, b };
  // Where the board is in the window is asked once for each gesture. Asking at each movement makes the browser work out the whole page before it answers.
  const frozen = { box: null as DOMRect | null }, box = () => frozen.box ?? area.current!.getBoundingClientRect(), size = () => ({ w: area.current!.clientWidth, h: area.current!.clientHeight });
  const at = (e: Readonly<{ clientX: number; clientY: number }>): Point => { const r = box(), v = eye.current; return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z]; };
  const isIn = (e: PointerEvent) => { const r = box(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  const stop = () => setNow(null);
  const press = (first: Parameters<typeof pressed>[0], room: number, on: Press) => { frozen.box = area.current!.getBoundingClientRect(); pressed(first, room, { move: on.move, end: (e, moved) => { try { on.end(e, moved); } finally { frozen.box = null; } }, cancel: () => { frozen.box = null; on.cancel(); } }); };

  /** `clears`: a click there, without moving, leaves nothing chosen. */
  const pan = (e: Down, clears = true) => {
    const v0 = eye.current, mood = (on: boolean) => stage.current?.mood("panning", on);
    press(e, 4, { move: m => { touched(); mood(true); setView(v => held({ z: v.z, x: v0.x + m.clientX - e.clientX, y: v0.y + m.clientY - e.clientY }, live.current.b.nodes, size())); }, end: (_, moved) => { mood(false); if (!moved && clears) live.current.b.clear(); }, cancel: () => { mood(false); setView(() => v0); } });
  };
  const choose = (e: Down) => {
    const adds = "shiftKey" in e && (e.shiftKey || (e as unknown as PointerEvent).ctrlKey), a = at(e), before = adds ? live.current.b.sel : new Set<string>();
    press(e, 4, { move: m => setNow({ kind: "area", a, z: at(m) }), cancel: stop, end: (m, moved) => {
      stop(); if (!moved) { if (!adds) live.current.b.clear(); return; } const z = at(m), { b } = live.current, from: Point = [Math.min(a[0], z[0]), Math.min(a[1], z[1])], to: Point = [Math.max(a[0], z[0]), Math.max(a[1], z[1])];
      b.pickAll(new Set([...before, ...b.nodes.filter(n => hits(from, to, boxOf(n), 0)).map(n => n.id)]));
    } });
  };
  const move = (e: Down, n: WorkflowNode) => {
    const from = at(e), ids = live.current.b.sel.has(n.id) ? new Set(live.current.b.sel) : new Set([n.id]);
    /** With Alt or Ctrl it goes anywhere, for a moment. */
    const loose = (m: PointerEvent) => m.altKey || m.ctrlKey || live.current.b.grid === FREE;
    const by = (m: PointerEvent) => { const [px, py] = at(m), x = n.x + px - from[0], y = n.y + py - from[1], to = loose(m) ? { x: place(x), y: place(y), guides: [] } : stick(n, x, y, others, 8 / eye.current.z); return { dx: to.x - n.x, dy: to.y - n.y, guides: to.guides }; }, others = live.current.b.nodes.filter(o => !ids.has(o.id));
    press(e, 4, {
      // Only what moves is touched, and React draws nothing until the hand lets go.
      move: m => { touched(); stage.current?.live({ ids, ...by(m) }); },
      end: (m, moved) => {
        if (!moved) return; const { dx, dy } = by(m), { nodes, change } = live.current.b, mine = nodes.filter(x => ids.has(x.id)).map(boxOf).map(o => ({ ...o, x: o.x + dx, y: o.y + dy })), [ax, ay] = vacant(mine, nodes.filter(x => !ids.has(x.id)).map(boxOf), loose(m) ? FREE : live.current.b.grid);
        // Where it had to leave room for another, the lines are shown there before the flow changes: nothing jumps when the hand lets go.
        if (ax || ay) stage.current?.live({ ids, dx: dx + ax, dy: dy + ay }); stage.current?.rest(true);
        change(w => moveSteps(w, ids, dx + ax, dy + ay));
      }, cancel: () => stage.current?.rest(false),
    });
  };
  const pull = (e: Down, n: WorkflowNode, start: Point) => {
    const over = (m: PointerEvent) => { const o = stepAt(live.current.b.nodes, at(m), 8); return o && o.id !== n.id ? o.id : ""; };
    press(e, 4, {
      move: m => setNow({ kind: "pull", from: n.id, start, at: at(m), over: over(m) }), cancel: stop,
      end: (m, moved) => {
        stop(); 
        // Only a click: what comes next, beside this one. A short line may be under the place where one pulls.
        if (!moved) { const hold = (e.target as Element).getBoundingClientRect(), centre = Math.hypot(m.clientX - hold.left - hold.width / 2, m.clientY - hold.top - hold.height / 2) < 10, line = centre ? undefined : document.elementsFromPoint(m.clientX, m.clientY).find(x => x.matches(".fb-hit"))?.getAttribute("data-line"); if (line) return live.current.b.pickLine(line); const side = start[0] === n.x + W ? "right" : start[0] === n.x ? "left" : start[1] === n.y ? "up" : "down", r = box(); return live.current.b.ask({ from: n.id, at: beside(n, side), x: m.clientX - r.left + 14, y: m.clientY - r.top - 20 }); }
        const p = at(m), to = over(m), r = box(), { b } = live.current, view = eye.current, ask = { from: n.id, at: p, x: m.clientX - r.left + 6, y: m.clientY - r.top - 16 };
        if (to) b.wire(n.id, to, ask); else if (isIn(m) && !(stepAt(b.nodes, p, 8)?.id === n.id) && Math.hypot(p[0] - start[0], p[1] - start[1]) * view.z > 24) b.ask(ask);
      },
    });
  };
  /** `fixed`: where the other end is. */
  const end = (e: Down, key: string, side: "from" | "to", fixed: Point) => {
    const line = live.current.b.lines.find(l => l.key === key)!, other = side === "from" ? line.to : line.from;
    const over = (m: PointerEvent) => { const o = stepAt(live.current.b.nodes, at(m), 14); return o && o.id !== other && (side === "to" || EXITS[o.kind].length) ? o.id : ""; };
    /** Over its own step, the end chooses the side that it stays on. */
    const own = (m: PointerEvent) => { const me = live.current.b.nodes.find(n => n.id === line[side]); return me && over(m) === me.id ? sideNear(boxOf(me), at(m)) : ""; };
    press(e, 4, { move: m => setNow({ kind: "end", key, side, start: fixed, at: at(m), over: over(m), own: own(m) }), cancel: stop, end: (m, moved) => {
      stop(); const to = moved ? over(m) : "", mine = moved ? own(m) : "", { b } = live.current;
      if (mine) { const was = stage.current?.lineOf(key), { bends: _, ...old } = b.hands.get(key) ?? {}; if (was && (side === "from" ? was.out : was.in) === mine && !b.hands.get(key)?.bends) return; b.setHand(key, { ...old, [side === "from" ? "out" : "in"]: mine }, side === "from" ? "A linha agora sai por esse lado." : "A linha agora chega por esse lado."); }
      else if (to && to !== line[side]) b.move(key, { [side]: to });
    } });
  };
  /** A stretch of a line goes with the hand, across itself. */
  const stretch = (e: Down, key: string, part: number) => {
    const was = stage.current?.lineOf(key); if (!was) return; const a = was.points[part - 1]!, level = a[1] === was.points[part]![1], from = at(e), start = level ? a[1] : a[0];
    const hand = (m: PointerEvent): Hand => { const p = at(m), to = start + (level ? p[1] - from[1] : p[0] - from[0]), grid = m.altKey || m.ctrlKey ? 1 : 10; return { ...live.current.b.hands.get(key), out: was.out, in: was.in, bends: pullStretch(was, part, Math.round(to / grid) * grid) }; };
    press(e, 3, { move: m => stage.current?.live({ hands: new Map([[key, hand(m)]]) }), cancel: () => stage.current?.rest(false), end: (m, moved) => { if (!moved) return; const to = hand(m); stage.current?.rest(true); live.current.b.setHand(key, to, "Você mudou o caminho da linha."); } });
  };
  /** The label of a line goes along it. Only a click chooses the line. */
  const tag = (e: Down, key: string) => {
    if (e.button !== 0) return; const hand = (m: PointerEvent): Hand => { const r = stage.current?.lineOf(key); return { ...live.current.b.hands.get(key), tag: r ? Math.min(960, Math.max(40, partNear(r.points, at(m)))) : 500 }; };
    press(e, 4, { move: m => stage.current?.live({ hands: new Map([[key, hand(m)]]) }), cancel: () => stage.current?.rest(false), end: (m, moved) => { if (!moved) return live.current.b.pickLine(key); const to = hand(m); stage.current?.rest(true); live.current.b.setHand(key, to, "Você mudou o lugar da etiqueta."); } });
  };
  /** From the list of pieces. With a finger the list scrolls. */
  const carry = (e: Down, thing: Thing) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const see = (m: PointerEvent) => {
      const { b, lines } = live.current, inside = isIn(m), p = at(m), under = inside ? stepAt(b.nodes, p) : undefined;
      return { inside, over: under && thing.what === "skill" && b.agentOf(under) ? under.id : "", line: inside && thing.what !== "skill" && !under ? b.lines.find(l => { const d = lines.get(l.key); return d && nearLine(d.points, p, 16); })?.key ?? "" : "" };
    };
    press(e, 6, {
      move: m => setNow({ kind: "carry", thing, x: m.clientX, y: m.clientY, ...see(m) }), cancel: stop,
      end: (m, moved) => {
        stop(); const { b } = live.current; if (!moved) return b.say(thing.what === "skill" ? "Arraste a skill para cima de uma etapa, ou clique no + dela." : "Arraste a peça para o board, ou clique no + dela.");
        const s = see(m), [x, y] = at(m); if (!s.inside) return;
        if (thing.what === "skill") return b.giveSkill(thing.id, b.nodes.find(n => n.id === s.over)); b.bring(thing, [x - W / 2, y - 30], s.line);
      },
    });
  };
  return { get: () => store.now, watch, pan, choose, move, pull, end, stretch, tag, carry, drawn: (lines: ReadonlyMap<string, Drawn>) => { live.current.lines = lines; } };
}
export type Gestures = ReturnType<typeof useGestures>;
