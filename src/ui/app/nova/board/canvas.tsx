/** The drawing: the steps, the lines and what appears in the middle of a gesture. */
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { plural } from "../../ui.tsx";
import { activeWorkflow, canSwitchOff, type EdgeCondition, type WorkflowNode } from "../../../../workflows/definition.ts";
import { foldLimits } from "../../../../workflows/limits.ts";
import { pathOf, type Box, type Point } from "../lines.ts";
import { memory, pullStretch, route, type Memory, type Routed, type Wanted } from "./route.ts";
import { Icon, type IconName } from "../icons.tsx";
import { PieceLine, pieceOf, PieceTile, roleOf } from "../piece.tsx";
import type { Bench } from "./bench.ts";
import type { Gestures, Stage } from "./gestures.ts";
import { boxOf, CONDITION, EXITS, FREE, GRID, high, isLineWrong, isWrong, nameOf, place, W, WHEN, WORKERS, type Line, type View } from "./model.ts";

/** From here down the letters of a step would be too small: only the name stays, larger, and each line says how it goes with a drawing. */
export const FAR = .8;
const MARK: Readonly<Record<EdgeCondition, IconName>> = { success: "check", failure: "close", human: "people" };
/** One pulls from any side. The line itself takes the best way, whatever the side. */
const PORTS: readonly (readonly [string, number, number])[] = [["direita", 1, .5], ["esquerda", 0, .5], ["cima", .5, 0], ["baixo", .5, 1]];

export function Canvas({ b, g, area, view, eye, stage, onView, onStop, hand, holds }: { /** The hand is the tool: the mouse shows it. */ holds: boolean; /** Where the camera really is, at each drawing of the screen. `view` is where it was when it last stopped. */ eye: RefObject<View>; stage: RefObject<Stage | null>; /** A hand on the board stops the camera. */ onStop: () => void; /** The space bar is down: anywhere moves the drawing. */ hand: () => boolean; b: Bench; g: Gestures; area: RefObject<HTMLDivElement | null>; view: View; onView: (to: (v: View) => View) => void }) {
  // Of a gesture, this part is only drawn again when what is under the hand changes, never at each movement.
  useSyncExternalStore(g.watch, () => { const n = g.get(); return !n ? "" : n.kind === "area" ? "area" : n.kind === "carry" ? `carry ${n.inside} ${n.over} ${n.line} ${n.thing.what}` : `${n.kind} ${n.over} ${n.kind === "end" ? n.own : ""}`; });
  const now = g.get(), far = view.z < FAR, inv = 1 / view.z, nodes = b.nodes, nodeOf = (id: string) => nodes.find(n => n.id === id);
  // With a step switched off, the way that the work really takes is drawn too: straight from who comes before to who comes after.
  const real = useMemo(() => b.draft.nodes.some(n => n.off) ? activeWorkflow(b.draft) : null, [b.draft]), inUse = real && new Set(real.nodes.map(n => n.id));
  const detours = real ? foldLimits(real).lines.flatMap((l): Line[] => { const own = b.lines.find(o => o.key === l.key); return own && own.to !== l.to ? [{ key: `direto ${l.key}`, from: l.from, to: l.to, on: l.on }] : []; }) : [];
  const many = (l: Line) => !!l.limit || b.lines.filter(o => o.from === l.from).length > 1;
  const wide = (l: Line) => !many(l) ? 0 : far ? l.limit ? 78 : 40 : (l.on === "human" ? 116 : l.on === "failure" ? 90 : 64) + (l.limit ? 70 : 0);
  const boxes = nodes.map(boxOf), tall = far ? 40 : 24, wanted: Wanted[] = [...[...b.lines].sort((x, y) => Number(x.on !== "success") - Number(y.on !== "success")).map(l => ({ key: l.key, from: l.from, to: l.to, label: wide(l), tall, hand: b.hands.get(l.key) })), ...detours.map(l => ({ key: l.key, from: l.from, to: l.to, label: far ? 40 : 104, tall }))];
  const shape = JSON.stringify([far, boxes, wanted]), mem = useRef<Memory>(memory());
  // Every line is thought again when the flow changes, from nothing: the same flow is always drawn the same, also after closing and opening.
  const lines = useMemo(() => route(boxes, wanted, mem.current), [shape]);
  // Where it goes when the attempts are over is only drawn if nothing else goes there: a step never looks loose without being.
  const ends = useMemo(() => { const loose = b.lines.filter((l, i, all) => l.limit?.then && !all.some(o => o.to === l.limit!.then) && all.findIndex(o => o.limit?.retry === l.limit!.retry) === i), tags = loose.flatMap(l => { const at = lines.get(l.key)?.label; return at ? [{ id: `selo ${l.key}`, x: at[0] - wide(l) / 2, y: at[1] - 12, w: wide(l), h: 24 }] : []; }); return route([...boxes, ...tags], loose.map(l => ({ key: l.key, from: `selo ${l.key}`, to: l.limit!.then!, label: 0 }))); }, [lines]);
  g.drawn(lines);
  const aside = (id: string) => !!nodeOf(id)?.off || !!inUse && !inUse.has(id), lit = (key: string) => b.line?.key === key || now?.kind === "carry" && now.line === key;
  const pathFor = (key: string) => lines.get(key)?.d;
  const drawing = useRef<HTMLDivElement>(null), dotted = useRef<HTMLElement>(null), guide = useRef<SVGGElement>(null), told = useRef({ boxes, wanted, lines }); told.current = { boxes, wanted, lines };
  /** The middle of a gesture: what is on the screen and is not in the flow. */
  const act = useRef<{ before: Memory; shown: Map<string, Routed>; lines: Map<string, { line?: Element; hit?: Element; tag?: HTMLElement }>; steps: Map<string, HTMLElement>; moved: Set<HTMLElement>; calm: number } | null>(null), settle = useRef(0);
  stage.current = useMemo((): Stage => ({
    live: ({ ids, dx = 0, dy = 0, guides = [], hands }) => {
      const root = area.current; if (!root) return; const { boxes, wanted, lines } = told.current;
      let a = act.current; if (!a) {
        a = act.current = { before: { boxes: new Map(mem.current.boxes), lines: new Map(mem.current.lines), labels: new Map(mem.current.labels), made: 0 }, shown: new Map(lines), lines: new Map(), steps: new Map(), moved: new Set(), calm: 0 }; root.toggleAttribute("data-busy", true);
        const part = (key: string) => { let p = a!.lines.get(key); if (!p) a!.lines.set(key, p = {}); return p; };
        for (const e of root.querySelectorAll(".fb-line[data-l]")) part(e.getAttribute("data-l")!).line = e; for (const e of root.querySelectorAll(".fb-hit")) part(e.getAttribute("data-line")!).hit = e; for (const e of root.querySelectorAll<HTMLElement>(".fb-tag[data-line]")) part(e.dataset.line!).tag = e; for (const e of root.querySelectorAll<HTMLElement>("[data-step]")) a.steps.set(e.dataset.step!, e);
      }
      const drawn = route(ids ? boxes.map(o => ids.has(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o) : boxes, hands ? wanted.map(w => hands.has(w.key) ? { ...w, hand: hands.get(w.key) } : w) : wanted, mem.current, false);
      if (ids) for (const id of ids) { const e = a.steps.get(id); if (e) { e.style.translate = `${dx}px ${dy}px`; if (!a.moved.has(e)) { a.moved.add(e); e.toggleAttribute("data-moving", true); } } }
      for (const [key, r] of drawn) { const was = a.shown.get(key), p = a.lines.get(key); if (was === r || !p) continue; if (was?.d !== r.d) { p.line?.setAttribute("d", r.d); p.hit?.setAttribute("d", r.d); } if (p.tag && (was?.label[0] !== r.label[0] || was?.label[1] !== r.label[1])) p.tag.style.translate = `${r.label[0]}px ${r.label[1]}px`; a.shown.set(key, r); }
      const g = guide.current; if (g) { const [up, level] = [guides.find(l => l.up), guides.find(l => !l.up)]; const show = (e: Element, d: string) => { e.setAttribute("d", d); e.setAttribute("class", d ? "fb-guide" : ""); }; show(g.children[0]!, up ? `M${up.at} ${up.from - 24}V${up.to + 24}` : ""); show(g.children[1]!, level ? `M${level.from - 24} ${level.at}H${level.to + 24}` : ""); }
    },
    rest: kept => {
      const a = act.current, root = area.current; if (!a) return; act.current = null; const { lines } = told.current;
      // The screen goes back to what React knows. If the flow changes now, React writes the new places in this same moment, and nothing blinks.
      for (const e of a.moved) { e.style.translate = ""; e.removeAttribute("data-moving"); }
      for (const [key, r] of a.shown) { const was = lines.get(key), p = a.lines.get(key); if (!was || was === r || !p) continue; p.line?.setAttribute("d", was.d); p.hit?.setAttribute("d", was.d); if (p.tag) p.tag.style.translate = `${was.label[0]}px ${was.label[1]}px`; }
      if (guide.current) for (const e of guide.current.children) { e.setAttribute("d", ""); e.setAttribute("class", ""); } root?.removeAttribute("data-busy"); if (!kept) mem.current = a.before;
    },
    view: v => {
      const el = drawing.current, dots = dotted.current, root = area.current; if (!el || !dots || !root) return;
      el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
      // The dots are a layer that only slides: moving the drawing paints nothing again. From far, only some of them, always where a step sticks.
      const size = GRID * v.z * (v.z < .45 ? 4 : v.z < .75 ? 2 : 1), at = (n: number) => ((n - size / 2 + 96) % size + size) % size - size;
      if (dots.dataset.size !== String(size)) { dots.dataset.size = String(size); dots.style.backgroundSize = `${size}px ${size}px`; }
      dots.style.transform = `translate(${at(v.x)}px, ${at(v.y)}px)`;
      // While the camera moves the drawing is one layer, and it is drawn sharp again when the camera stops.
      root.toggleAttribute("data-camera", true); clearTimeout(settle.current); settle.current = window.setTimeout(() => root.removeAttribute("data-camera"), 220);
    },
    mood: (name, on) => { area.current?.toggleAttribute(`data-${name}`, on); },
    lineOf: key => act.current?.shown.get(key) ?? told.current.lines.get(key),
    reach: () => { const { lines, wanted } = told.current; let all: [number, number, number, number] | null = null; for (const w of wanted) { const r = lines.get(w.key); if (!r) continue; for (const [x, y, rx, ry] of [...r.points.map(p => [p[0], p[1], 6, 6] as const), ...(w.label ? [[r.label[0], r.label[1], w.label / 2 + 4, (w.tall ?? 24) / 2 + 4] as const] : [])]) all = all ? [Math.min(all[0], x - rx), Math.min(all[1], y - ry), Math.max(all[2], x + rx), Math.max(all[3], y + ry)] : [x - rx, y - ry, x + rx, y + ry]; } return all; },
  }), []);
  useLayoutEffect(() => { stage.current?.view(eye.current); });
  useLayoutEffect(() => () => clearTimeout(settle.current), []);

  const keys = (e: KeyboardEvent, n: WorkflowNode) => {
    if (e.altKey) return;
    const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (!by) return;
    e.preventDefault(); const ids = b.sel.has(n.id) ? b.sel : new Set([n.id]); b.change(w => ({ ...w, nodes: w.nodes.map(x => ids.has(x.id) ? { ...x, x: place(x.x + (b.grid > FREE ? 2 : 1) * by[0]!, b.grid), y: place(x.y + (b.grid > FREE ? 2 : 1) * by[1]!, b.grid) } : x) }), `keys ${n.id}`);
  };
  /** Where a chosen line can be taken by a stretch and passed somewhere else. A short stretch in the middle has none, and none stays under the label. */
  const grips = (key: string) => {
    const r = lines.get(key); if (!r) return null; const n = r.points.length - 1, name = `${nameOf(nodeOf(b.line!.from) ?? { name: "" })} para ${nameOf(nodeOf(b.line!.to) ?? { name: "" })}`;
    return r.points.slice(1).map((p, i) => {
      const a = r.points[i]!, level = a[1] === p[1], long = Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]), part = i + 1; if (long < 34 && n > 1) return null;
      const under = (k: number) => Math.abs(a[0] + (p[0] - a[0]) * k - r.label[0]) < 60 && Math.abs(a[1] + (p[1] - a[1]) * k - r.label[1]) < 22, k = !under(.5) ? .5 : long > 150 ? .2 : -1; if (k < 0) return null;
      const to = (by: number) => b.setHand(key, { ...b.hands.get(key), out: r.out, in: r.in, bends: pullStretch(r, part, (level ? a[1] : a[0]) + by) }, "", `trecho ${key} ${part}`);
      return <button key={part} className={`brd-grip ${level ? "level" : ""}`} style={{ left: a[0] + (p[0] - a[0]) * k, top: a[1] + (p[1] - a[1]) * k }} aria-label={`Trecho ${part} de ${n} da linha de ${name}. As setas ${level ? "para cima e para baixo" : "para os lados"} mudam por onde ele passa.`} title="Arraste para passar a linha por outro lugar"
        onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); g.stretch(e, key, part); } }} onKeyDown={e => { const by = level ? { ArrowUp: -10, ArrowDown: 10 }[e.key] : { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); to(by); } }} />;
    });
  };
  const grab = (e: PointerEvent) => { onStop(); if (e.button === 1 || e.button === 0 && hand()) { e.preventDefault(); e.stopPropagation(); g.pan(e, false); } };
  const down = (e: PointerEvent) => { if (e.button === 0 && !(e.target as Element).closest(".fb-step, .fb-hit, .fb-tag, .fb-float, .fb-end, .brd-grip")) { /* The mouse draws the box that chooses. The hand, the wheel, the space bar and the middle button move the drawing, and so does a finger. */ if (e.pointerType === "touch" && !e.shiftKey) g.pan(e); else g.choose(e); } };
  return <div ref={area} data-hand={holds || undefined} className={`fb-canvas ${b.grid > FREE ? "grid" : ""} ${now?.kind === "carry" && now.inside ? "receiving" : ""} ${now?.kind === "pull" || now?.kind === "end" ? "pulling" : ""}`} tabIndex={0} role="group" aria-label="Desenho do fluxo. Arraste no vazio para selecionar. As setas movem o desenho."
      style={{ "--inv": Math.min(2, inv), "--read": far ? inv : Math.min(1.15, inv) } as object} onPointerDownCapture={grab} onPointerDown={down} onScroll={e => { e.currentTarget.scrollTo(0, 0); }}
      onKeyDown={e => { const by = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key]; if (by && e.target === e.currentTarget) { e.preventDefault(); onView(v => ({ ...v, x: v.x + by[0]!, y: v.y + by[1]! })); } }}>
    <i className="brd-dots" ref={dotted} aria-hidden="true" />
    <div ref={drawing} className={`fb-drawing ${far ? "far" : ""}`}>
      <svg aria-hidden="true"><defs>{["success", "failure", "human", "detour"].map(on => <marker key={on} id={`tip-${on}`} className={`fb-tip ${on}`} viewBox="0 0 10 10" refX="8.500" refY="5" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" orient="auto"><path d="M0 0l10 5-10 5z" /></marker>)}</defs>
        {b.lines.map(l => <path key={l.key} data-l={l.key} className={`fb-line ${l.on} ${lit(l.key) ? "picked" : ""} ${aside(l.from) || aside(l.to) ? "faint" : ""}`} d={pathFor(l.key)} markerEnd={`url(#tip-${lit(l.key) ? "detour" : l.on})`} />)}
        {[...ends].map(([key, l]) => <path key={`fim ${key}`} className="fb-line failure stops" d={pathOf(l.points)} markerEnd="url(#tip-failure)" />)}
        {detours.map(l => <path key={l.key} data-l={l.key} className="fb-line detour" d={pathFor(l.key)} markerEnd="url(#tip-detour)" />)}
        <g ref={guide}><path fill="none" /><path fill="none" /></g><Pulled g={g} boxes={() => told.current.boxes} /></svg>
      {nodes.map(n => { const agent = b.agentOf(n), all = b.skillsOf(n), seen = all.length > 2 ? all.slice(-1) : all, chosen = b.sel.has(n.id); return <div key={n.id} data-step={n.id} style={{ left: n.x, top: n.y, width: W, height: high(n) }}
          className={`fb-step k-${n.kind} ${n.off ? "off" : inUse && !inUse.has(n.id) ? "aside" : ""} ${isWrong(b.problems, n.id) ? "wrong" : ""} ${chosen ? "chosen" : ""} ${(now?.kind === "pull" || now?.kind === "end") && now.over === n.id || now?.kind === "carry" && now.over === n.id ? "target" : ""}`}>
        {b.draft.start === n.id && <span className="fb-start">Começo</span>}
        <button className="fb-open" aria-label={`${nameOf(n)}. ${b.says(n)}${all.length ? `. ${plural(all.length, "skill", "skills")}` : ""}${isWrong(b.problems, n.id) ? ". Falta algo aqui" : ""}`} aria-pressed={chosen} onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); g.move(e, n); } }} onKeyDown={e => keys(e, n)} onFocus={e => { if (e.currentTarget.matches(":focus-visible")) b.reveal(n); }}
          onClick={e => b.pick(n.id, e.detail ? e.shiftKey || e.ctrlKey || e.metaKey ? "more" : "only" : "open")} onDoubleClick={() => b.pick(n.id, "open")} />
        <span className="fb-top"><PieceTile kind={pieceOf(n.kind)} role={agent && !far ? roleOf(agent.name) : undefined} size={far ? 22 : 36} /><span><b>{nameOf(n)}</b><small>{b.says(n)}</small></span></span>
        {WORKERS.includes(n.kind) && (now?.kind === "carry" && now.thing.what === "skill" && agent ? <span className="fb-skills"><span className="fb-drop">Solte a skill aqui</span></span> : all.length > 0 && <span className="fb-skills">{seen.map(s => <span key={s.id} className={`fb-skill ${s.here ? "here" : ""}`} title={`${b.titleOf(s.id)}. ${s.here ? "Só neste fluxo" : "Do agente, em todos os fluxos"}`}><PieceLine kind="skill" /><em>{b.titleOf(s.id)}</em>{s.here && <button aria-label={`Tirar ${b.titleOf(s.id)} de ${nameOf(n)}`} onClick={() => b.setNode(n.id, { skills: (n.skills ?? []).filter(x => x !== s.id) })}><Icon name="close" /></button>}</span>)}{all.length > seen.length && <span className="fb-skill more" title={all.filter(s => !seen.includes(s)).map(s => b.titleOf(s.id)).join(", ")}>+{all.length - seen.length}</span>}</span>)}
        {EXITS[n.kind].length > 0 && PORTS.map(([side, x, y]) => <span key={side} className={`fb-port ${side}`} title="Clique para escolher a próxima etapa, ou puxe até onde quiser" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); g.pull(e, n, [n.x + W * x, n.y + high(n) * y] as Point); } }} />)}
        {b.one?.id === n.id && !now && <span className={`fb-tools ${toolsAt(n, nodes, view)}`} role="group" aria-label={`O que fazer com ${nameOf(n)}`}><button className="fb-b" aria-label="Duplicar" title="Duplicar (Ctrl+D)" onClick={() => b.repeat(new Set([n.id]))}><Icon name="copy" /></button>{canSwitchOff(n) && <button className="fb-b" aria-pressed={!!n.off} aria-label={n.off ? "Ligar" : "Desligar"} title={n.off ? "Ligar de novo" : "Desligar: o trabalho passa direto"} onClick={() => b.setNode(n.id, { off: !n.off })}><Icon name="off" /></button>}<button className="fb-b t-bad" aria-label="Remover" title="Remover esta etapa (Delete). Dá para desfazer." onClick={() => b.remove(new Set([n.id]))}><Icon name="trash" /></button></span>}</div>; })}
      <svg className="fb-hits">{b.lines.map(l => <path key={l.key} className="fb-hit" data-line={l.key} d={pathFor(l.key)} role="button" tabIndex={0} aria-pressed={b.line?.key === l.key} aria-label={`Ligação de ${nameOf(nodeOf(l.from) ?? { name: "" })} para ${nameOf(nodeOf(l.to) ?? { name: "" })}, ${WHEN[l.on]}${l.limit ? `, até ${plural(l.limit.times, "vez", "vezes")}` : ""}${isLineWrong(b.problems, l) ? ". Falta algo aqui" : ""}`} onClick={() => b.pickLine(l.key)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); b.pickLine(l.key, true); } }}><title>Clique para mudar esta ligação</title></path>)}</svg>
      {b.lines.filter(many).map(l => { const at = lines.get(l.key)?.label; return at && <span key={l.key} data-line={l.key} className={`fb-tag ${l.on} ${l.limit ? "limit" : ""} ${isLineWrong(b.problems, l) ? "wrong" : ""} ${aside(l.from) || aside(l.to) ? "faint" : ""}`} style={{ translate: `${at[0]}px ${at[1]}px` }} onPointerDown={e => { e.stopPropagation(); g.tag(e, l.key); }} title={l.limit ? `${CONDITION[l.on]}: volta até ${plural(l.limit.times, "vez", "vezes")}. Depois, ${l.limit.then ? `“${nameOf(nodeOf(l.limit.then) ?? { name: "" })}”` : "falta escolher"}. Arraste para mudar de lugar.` : `${CONDITION[l.on]}. Arraste para mudar de lugar.`}>{l.limit && <Icon name="loop" />}{far ? l.limit ? `${l.limit.times}×` : <Icon name={MARK[l.on]} /> : `${CONDITION[l.on]}${l.limit ? ` · até ${l.limit.times}×` : ""}`}</span>; })}
      {detours.map(l => { const at = lines.get(l.key)?.label; return at && <span key={l.key} data-line={l.key} className="fb-tag detour" style={{ translate: `${at[0]}px ${at[1]}px` }}>{far ? <Icon name="forward" /> : "Passa direto"}</span>; })}
      {b.line && (!now || now.kind === "end") && (["from", "to"] as const).map(side => { const all = lines.get(b.line!.key)?.points, at = all?.at(side === "from" ? 0 : -1), fixed = all?.at(side === "from" ? -1 : 0); return at && fixed && <span key={side} data-line={b.line!.key} className="fb-end" title={side === "from" ? "Arraste para sair de outra etapa, ou por outro lado desta" : "Arraste para ir a outra etapa, ou chegar por outro lado desta"} style={{ left: at[0], top: at[1] }} onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); g.end(e, b.line!.key, side, fixed); } }} />; })}
      {b.line && !now && grips(b.line.key)}</div>
    <Carried g={g} eye={eye} /></div>;
}
/** The line that is being pulled, and the side of the step where an end would stay. It is drawn again at each movement, alone. */
function Pulled({ g, boxes }: { g: Gestures; boxes: () => readonly Box[] }) {
  const now = useSyncExternalStore(g.watch, g.get); if (now?.kind !== "pull" && now?.kind !== "end") return null;
  const o = now.kind === "end" && now.own ? boxes().find(x => x.id === now.over) : undefined, side = o && now.kind === "end" ? { r: `M${o.x + o.w} ${o.y + 8}V${o.y + o.h - 8}`, l: `M${o.x} ${o.y + 8}V${o.y + o.h - 8}`, t: `M${o.x + 8} ${o.y}H${o.x + o.w - 8}`, b: `M${o.x + 8} ${o.y + o.h}H${o.x + o.w - 8}` }[now.own] : "";
  return <>{side && <path className="brd-side" d={side} />}<path className="fb-line pulled" d={now.kind === "end" && now.side === "from" ? `M${now.at[0]} ${now.at[1]}L${now.start[0]} ${now.start[1]}` : `M${now.start[0]} ${now.start[1]}L${now.at[0]} ${now.at[1]}`} markerEnd="url(#tip-detour)" /></>;
}
/** The area that chooses, and the piece that comes from the list. */
function Carried({ g, eye }: { g: Gestures; eye: RefObject<View> }) {
  const now = useSyncExternalStore(g.watch, g.get), view = eye.current;
  if (now?.kind === "area") return <i className="fb-area" style={{ left: Math.min(now.a[0], now.z[0]) * view.z + view.x, top: Math.min(now.a[1], now.z[1]) * view.z + view.y, width: Math.abs(now.a[0] - now.z[0]) * view.z, height: Math.abs(now.a[1] - now.z[1]) * view.z }} />;
  return now?.kind === "carry" ? createPortal(<span className={`fb-carried ${now.thing.what === "skill" ? "k-skill" : now.thing.what === "agent" ? "k-agent" : "k-you"}`} style={{ left: now.x, top: now.y }} aria-hidden="true"><PieceTile kind={now.thing.what === "stop" ? pieceOf(now.thing.id as WorkflowNode["kind"]) : now.thing.what} role={now.thing.what === "agent" ? roleOf(now.thing.name) : undefined} size={28} />{now.thing.name}</span>, document.body) : null;
}
/** The buttons of a step go where they cover no other: over it, or under it, or beside it. */
function toolsAt(n: WorkflowNode, nodes: readonly WorkflowNode[], view: View): string {
  const wide = 122 / view.z, tall = 60 / view.z, x = n.x + W / 2, up = { x0: x - wide / 2, x1: x + wide / 2, y0: n.y - tall, y1: n.y - 4 }, under = { ...up, y0: n.y + high(n) + 4, y1: n.y + high(n) + tall };
  const free = (r: typeof up) => r.y0 * view.z + view.y > 0 && !nodes.some(o => o !== n && r.x0 < o.x + W && r.x1 > o.x && r.y0 < o.y + high(o) && r.y1 > o.y);
  return free(up) ? "" : free(under) ? "under" : "within";
}
