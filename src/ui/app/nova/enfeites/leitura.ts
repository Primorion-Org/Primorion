/** Reads a drawing of the page, with the colours, places and motion that the style gives it, into numbers that the worker can draw. The SVG and the style stay the only ones that know how each piece looks. */
import { times, type Frame, type Matrix, type Mover, type Part, type Shape, type Step } from "./reel.ts";

const ONE: Matrix = [1, 0, 0, 1, 0, 0], num = (s: string | null | undefined) => Number.parseFloat(s ?? "") || 0;
const angle = (s: string) => num(s) * (s.endsWith("turn") ? Math.PI * 2 : s.endsWith("grad") ? Math.PI / 200 : s.endsWith("rad") ? 1 : Math.PI / 180);
/** Null when there is something here that the worker does not know how to do: that drawing goes on as it was. */
export function stepsOf(text: string): readonly Step[] | null {
  if (!text || text === "none") return [];
  const steps: Step[] = [];
  for (const [, name, inside] of text.matchAll(/([a-zA-Z]+)\(([^)]*)\)/g)) {
    const [a = "0", b] = inside!.split(",").map(s => s.trim()); if (/%|calc/.test(inside!)) return null;
    if (name === "translate") steps.push(["t", num(a), num(b)]); else if (name === "translateX") steps.push(["t", num(a), 0]); else if (name === "translateY") steps.push(["t", 0, num(a)]);
    else if (name === "scale") steps.push(["s", num(a), num(b ?? a)]); else if (name === "scaleX") steps.push(["s", num(a), 1]); else if (name === "scaleY") steps.push(["s", 1, num(a)]);
    else if (name === "rotate") steps.push(["r", angle(a), 0]); else if (name === "skewX") steps.push(["k", angle(a), 0]); else if (name === "skewY") steps.push(["k", 0, angle(a)]); else if (name === "skew") steps.push(["k", angle(a), angle(b ?? "0")]); else return null;
  }
  return steps;
}
const matrixOf = (text: string): Matrix => { const m = /^matrix\(([^)]+)\)$/.exec(text); return m ? m[1]!.split(",").map(Number) as unknown as Matrix : ONE; };
const round = (x: number, y: number, rx: number, ry: number) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
function pathOf(e: Element): string | null {
  const n = (name: string) => num(e.getAttribute(name));
  switch (e.localName) {
    case "path": return e.getAttribute("d");
    case "circle": return round(n("cx"), n("cy"), n("r"), n("r"));
    case "ellipse": return round(n("cx"), n("cy"), n("rx"), n("ry"));
    case "rect": { const x = n("x"), y = n("y"), w = n("width"), h = n("height"), r = Math.min(n("rx") || n("ry"), w / 2, h / 2); return r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`; }
    default: return null;
  }
}
const KNOWN = ["g", "path", "circle", "ellipse", "rect"];
export type Read = Readonly<{ movers: readonly Mover[]; parts: readonly Part[]; svgs: readonly SVGSVGElement[]; /** How long ago it began to move, in ms. */ since: number }>;
/** Every drawing inside `host` that has a piece moving by itself, in the pixels of a box that begins at `left` and `top` of it. Null: nothing for the worker to do. Without parts: there are pieces that move, and none of them is in sight. */
export function read(host: HTMLElement, left: number, top: number): Read | null {
  type Motion = { frames: ComputedKeyframe[]; timing: ComputedEffectTiming };
  const moves = new Map<Element, Motion[]>(); let since = 0;
  for (const a of host.getAnimations({ subtree: true })) {
    const effect = a.effect as KeyframeEffect | null, target = effect?.target, timing = effect?.getComputedTiming(); if (!target || !timing || effect.pseudoElement || timing.iterations !== Infinity) continue;
    since = Math.max(since, Number(a.currentTime ?? 0)); moves.set(target, [...moves.get(target) ?? [], { frames: effect.getKeyframes(), timing }]);
  }
  const svgs = [...host.querySelectorAll<SVGSVGElement>("svg")].filter(s => !s.parentElement!.closest("svg") && [...moves.keys()].some(e => e !== s && s.contains(e))); if (!svgs.length) return null;
  const box = host.getBoundingClientRect(), size = box.width / host.offsetWidth || 1, movers: Mover[] = [], parts: Part[] = []; let lost = false;
  /** The motion of one piece. Two at once, one for the place and one for the light, become one after the other. */
  const moved = (e: Element, up: number, before: Matrix, origin: readonly [number, number], base: Matrix, opacity: number): number | null => {
    const mine = moves.get(e); if (!mine) return null;
    mine.forEach(({ frames, timing }, i) => {
      const turns: Frame<readonly Step[]>[] = [], fades: Frame<number>[] = [];
      for (const f of frames) { const at = f.computedOffset ?? 0, ease = f.easing ?? "linear"; if (typeof f.transform === "string") { const steps = stepsOf(f.transform); if (steps) turns.push({ at, ease, value: steps }); else lost = true; } if (f.opacity !== undefined) fades.push({ at, ease, value: Number(f.opacity) }); }
      const last = i === mine.length - 1, own = turns.length > 0; if (i && own) lost = true;
      movers.push({ up, before: i ? ONE : own ? times(before, [1, 0, 0, 1, ...origin]) : times(before, base), origin: own ? origin : [0, 0], opacity: last && !fades.length && !mine.some(m => m.frames.some(f => f.opacity !== undefined)) ? opacity : 1, duration: Number(timing.duration), delay: Number(timing.delay ?? 0), way: timing.direction ?? "normal", ...(own ? { turns } : {}), ...(fades.length ? { fades } : {}) });
      up = movers.length - 1;
    });
    return up;
  };
  const walk = (e: SVGGraphicsElement, m: Matrix, under: number, opacity: number, shapes: Shape[]) => {
    const s = getComputedStyle(e); if (s.display === "none") return;
    // A drawing inside another: only its place counts, and both carry the same motion at this moment.
    if (e.localName === "svg") { const mine = e.getScreenCTM(), over = (e.parentElement as unknown as SVGGraphicsElement).getScreenCTM(); if (!mine || !over || moves.has(e)) { lost = true; return; } const n = over.inverse().multiply(mine); for (const c of e.children) walk(c as SVGGraphicsElement, times(m, [n.a, n.b, n.c, n.d, n.e, n.f]), under, opacity * num(s.opacity), shapes); return; }
    if (!KNOWN.includes(e.localName)) { lost = true; return; }
    let [ox = 0, oy = 0] = s.transformOrigin.split(" ").map(num); if (s.transformBox === "fill-box") { const b = e.getBBox(); ox += b.x; oy += b.y; }
    const own = s.transform === "none" ? ONE : times(times([1, 0, 0, 1, ox, oy], matrixOf(s.transform)), [1, 0, 0, 1, -ox, -oy]), by = moved(e, under, m, [ox, oy], own, opacity * num(s.opacity));
    if (by === null) { m = times(m, own); opacity *= num(s.opacity); } else { under = by; m = ONE; opacity = 1; }
    if (e.localName === "g") { for (const c of e.children) walk(c as SVGGraphicsElement, m, under, opacity, shapes); return; }
    const d = pathOf(e), fill = s.fill === "none" ? "" : s.fill, stroke = s.stroke === "none" ? "" : s.stroke; if (/url\(/.test(fill + stroke)) lost = true; if (!d || s.visibility !== "visible" || (!fill && !stroke)) return;
    shapes.push({ d, m, under, opacity, fill, fillOpacity: num(s.fillOpacity), rule: s.fillRule === "evenodd" ? "evenodd" : "nonzero", stroke, strokeOpacity: num(s.strokeOpacity), width: num(s.strokeWidth), cap: s.strokeLinecap as CanvasLineCap, join: (s.strokeLinejoin === "round" || s.strokeLinejoin === "bevel" ? s.strokeLinejoin : "miter"), dash: s.strokeDasharray === "none" ? [] : s.strokeDasharray.split(",").map(num) });
  };
  for (const svg of svgs) {
    // Where the drawing is at rest: its own motion is put back by the worker.
    const own = moves.has(svg); if (own) svg.style.animation = "none";
    const at = svg.getScreenCTM(), r = svg.getBoundingClientRect(), s = getComputedStyle(svg), x = (r.left - box.left) / size - left, y = (r.top - box.top) / size - top, w = r.width / size, h = r.height / size, [ox = 0, oy = 0] = s.transformOrigin.split(" ").map(num);
    let opacity = num(s.opacity); for (let e = svg.parentElement; e && e !== host; e = e.parentElement) opacity *= num(getComputedStyle(e).opacity);
    if (own) svg.style.animation = ""; if (!at || !w || !h || s.display === "none") continue;
    const m: Matrix = [at.a / size, at.b / size, at.c / size, at.d / size, (at.e - box.left) / size - left, (at.f - box.top) / size - top], shapes: Shape[] = [];
    const by = moved(svg, -1, ONE, [x + ox, y + oy], ONE, opacity), under = by ?? -1; for (const c of svg.children) walk(c as SVGGraphicsElement, m, under, by === null ? opacity : 1, shapes);
    if (shapes.length) parts.push({ clip: s.overflowX === "visible" ? null : [x, y, w, h], under, shapes });
  }
  return lost ? null : { movers, parts, svgs, since };
}
