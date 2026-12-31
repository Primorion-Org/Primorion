/** What decorates and moves. The page says what is there, and a worker draws it in a canvas: moving pieces inside an SVG are painted again by the line that answers to the person, and that made the whole program heavy. */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { isAway } from "../away.ts";
import type { AirName } from "./airs.ts";
import type { Order, Size } from "./reel.ts";
import { read } from "./leitura.ts";

/** `much`, `pace` and `colour` come only from a theme made by a person, for what moves in the air. */
export type Drawn = Readonly<{ still: boolean; much?: 1 | 2 | 3; pace?: 1 | 2 | 3; colour?: string }>;
export const calm = (still: boolean) => still ? { "data-piece-still": "" } : { "data-piece": "" };

// --- The one who draws ---
const started = new Map<number, () => void>(), waiting: Order[] = []; let send: ((order: Order, moved?: Transferable[]) => void) | undefined, last = 0;
const said = (id: number) => { started.get(id)?.(); started.delete(id); };
const APART = typeof Worker === "function" && typeof OffscreenCanvas === "function" && typeof HTMLCanvasElement !== "undefined" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
function tell(order: Order, moved?: Transferable[]): void {
  if (!send) {
    if (APART) { const worker = new Worker("/parte-enfeites.js", { type: "module" }); worker.addEventListener("message", (e: MessageEvent<number>) => said(e.data)); send = (o, m = []) => worker.postMessage(o, m); }
    // An old browser draws in the page, with the same pencil.
    else { send = o => { waiting.push(o); }; void import("./reel.ts").then(({ reel }) => { const take = reel(said); send = o => take(o); waiting.splice(0).forEach(take); }); }
  }
  send(order, moved);
}
/** A canvas of its own for each drawing: it can only be given away once. */
function blank(host: HTMLElement): { canvas: HTMLCanvasElement; pen: HTMLCanvasElement | OffscreenCanvas; moved: Transferable[] } {
  const canvas = document.createElement("canvas"); canvas.className = "palco"; canvas.setAttribute("aria-hidden", "true"); host.append(canvas);
  if (!APART) return { canvas, pen: canvas, moved: [] };
  const pen = canvas.transferControlToOffscreen(); return { canvas, pen, moved: [pen] };
}

// --- Who is seen ---
type Player = { id: number; host: HTMLElement; canvas: HTMLCanvasElement; near: boolean; on: boolean };
const players = new Set<Player>(), /** Places that were hidden when they were read: they are read again when they show up. */ asleep = new Map<HTMLElement, () => void>(); let timer: ReturnType<typeof setInterval> | undefined;
/** Nobody sees what is in a hidden window, behind an open box or behind the board in the whole screen, nor what is out of the window. */
function seen(p: Player): boolean {
  if (document.hidden || isAway() || !p.near || p.host.closest("[inert]") || (p.host.closest(".body") && document.querySelector(".fb.full"))) return false;
  return !p.canvas.checkVisibility || p.canvas.checkVisibility({ visibilityProperty: true });
}
const shown = (e: HTMLElement) => getComputedStyle(e).visibility === "visible";
function look(): void { for (const [host, wake] of asleep) if (shown(host)) { asleep.delete(host); wake(); } for (const p of players) { const on = seen(p); if (on === p.on) continue; p.on = on; p.canvas.toggleAttribute("data-moving", on); tell({ do: "play", id: p.id, on }); } }
const near = typeof IntersectionObserver === "function" ? new IntersectionObserver(all => { for (const e of all) for (const p of players) if (p.canvas === e.target) p.near = e.isIntersecting; look(); }) : null;
/** While something is being dragged or scrolled, and for a moment after a click, the window belongs to the person. Everything goes on moving, in fewer steps. */
let yielding: ReturnType<typeof setTimeout> | undefined, given = false, pressed = false;
const give = (on: boolean) => { if (on !== given) { given = on; tell({ do: "yield", id: 0, on }); } };
const busy = (e: Event) => { if (e.type === "pointerdown") pressed = true; else if (e.type !== "wheel") pressed = false; give(true); clearTimeout(yielding); if (!pressed) yielding = setTimeout(() => give(false), 500); }, HANDS = ["pointerdown", "pointerup", "pointercancel", "dragend", "wheel"] as const;
function wakeUp(): void {
  if (timer) return; timer = setInterval(look, 700); document.addEventListener("visibilitychange", look); addEventListener("primorion-longe", look); for (const e of HANDS) addEventListener(e, busy, { capture: true, passive: true });
}
function rest(): void {
  if (!timer || players.size || asleep.size) return;
  clearInterval(timer); timer = undefined; document.removeEventListener("visibilitychange", look); removeEventListener("primorion-longe", look); for (const e of HANDS) removeEventListener(e, busy, { capture: true }); clearTimeout(yielding); pressed = false; give(false);
}
function sleep(host: HTMLElement, wake: () => void): void { asleep.set(host, wake); wakeUp(); }
function enter(p: Player): () => void {
  players.add(p); near?.observe(p.canvas); wakeUp(); look();
  return () => { players.delete(p); near?.unobserve(p.canvas); started.delete(p.id); tell({ do: "end", id: p.id }); p.canvas.remove(); rest(); };
}
/** Tells when the colours of the place, or its motion, may have changed: the theme is in the root, and a preview has its own. */
function repainted(host: HTMLElement, again: () => void): () => void {
  let soon = false; const watch = new MutationObserver(() => { if (soon) return; soon = true; queueMicrotask(() => { soon = false; if (host.isConnected) again(); }); }), look = { attributes: true, attributeFilter: ["style", "class", "data-theme", "data-season", "data-still"] };
  watch.observe(document.documentElement, look); for (const s of [".tinted", ".sample"]) { const e = host.closest(s); if (e) watch.observe(e, look); }
  return () => watch.disconnect();
}
const scaleOf = (most: number) => Math.min(devicePixelRatio || 1, most);

/** What moves in the air of every theme: behind the cards, so that nothing to read has something over it. */
export function Air({ still, much = 2, pace = 2, name, className = "snow worn" }: Drawn & Readonly<{ name: AirName; className?: string }>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!, id = ++last, { canvas, pen, moved } = blank(host);
    const colours = () => { const s = getComputedStyle(host); return [s.color, s.getPropertyValue("--paper-1").trim(), s.getPropertyValue("--paper-2").trim()]; }, size = (): Size => ({ width: host.offsetWidth, height: host.offsetHeight, scale: scaleOf(1.5) });
    let now = size(), painted = colours(); tell({ do: "air", id, canvas: pen, name, much, pace, size: now, colours: painted }, moved);
    const watch = new ResizeObserver(() => { const next = size(); if (next.width === now.width && next.height === now.height && next.scale === now.scale) return; now = next; tell({ do: "size", id, size: next }); }); watch.observe(host);
    const other = repainted(host, () => { const next = colours(); if (next.join() === painted.join()) return; painted = next; tell({ do: "colours", id, colours: next }); });
    const leave = still ? () => { tell({ do: "end", id }); canvas.remove(); } : enter({ id, host, canvas, near: true, on: false });
    return () => { watch.disconnect(); other(); leave(); };
  }, [still, much, pace, name]);
  return <div ref={ref} className={className} aria-hidden="true" />;
}

const PAD = 24;
/** A place with drawings that move by their parts. Until the worker shows the first moment, and wherever it cannot, the page draws them. */
export function Stage({ still, className, style, children }: Readonly<{ still: boolean; className: string; style?: CSSProperties; children: ReactNode }>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (still) return;
    const host = ref.current!, id = ++last; let canvas: HTMLCanvasElement | undefined, leave: (() => void) | undefined, held: readonly SVGSVGElement[] = [], born = 0, was = "", later: ReturnType<typeof setTimeout> | undefined;
    const free = () => { for (const s of held) s.removeAttribute("data-palco"); held = []; }, hold = (svgs: readonly SVGSVGElement[]) => { held = svgs; for (const s of svgs) s.setAttribute("data-palco", ""); };
    const measure = () => `${host.offsetWidth} ${host.offsetHeight} ${innerWidth} ${innerHeight} ${devicePixelRatio}`;
    const take = () => {
      was = measure(); free(); if (!host.offsetWidth) return;
      const box = host.getBoundingClientRect(), scale = scaleOf(3), off = (n: number) => { const x = n * scale; return (x - Math.floor(x + .001)) / scale; }, left = -PAD - off(box.left), top = -PAD - off(box.top);
      const all = document.documentElement.hasAttribute("data-still") ? null : read(host, left, top);
      asleep.delete(host); if (!all?.parts.length) { leave?.(); leave = canvas = undefined; if (all) { hold(all.svgs); if (!shown(host)) sleep(host, take); } return; }
      const size: Size = { width: Math.ceil(host.offsetWidth + 2 * PAD + 1), height: Math.ceil(host.offsetHeight + 2 * PAD + 1), scale }; born ||= performance.timeOrigin + performance.now() - all.since;
      const order = { do: "scene", id, size, movers: all.movers, parts: all.parts, born } as const, place = (c: HTMLCanvasElement) => { c.style.cssText = `left:${left}px;top:${top}px;width:${size.width}px;height:${size.height}px`; };
      if (canvas) { place(canvas); hold(all.svgs); tell(order); return; }
      const made = blank(host); canvas = made.canvas; place(canvas); started.set(id, () => { if (canvas === made.canvas && was) hold(all.svgs); });
      tell({ ...order, canvas: made.pen }, made.moved); leave = enter({ id, host, canvas, near: true, on: false });
    };
    // The first time waits for a free moment: opening a screen comes first.
    const idle = typeof requestIdleCallback === "function", wait = idle ? requestIdleCallback(take, { timeout: 1200 }) : setTimeout(take, 200) as unknown as number;
    const moved = () => { if (!was || measure() === was) return; clearTimeout(later); later = setTimeout(take, 90); }, watch = new ResizeObserver(moved); watch.observe(host); addEventListener("resize", moved);
    const other = repainted(host, () => { if (was) take(); });
    return () => { if (idle) cancelIdleCallback(wait); else clearTimeout(wait); clearTimeout(later); watch.disconnect(); removeEventListener("resize", moved); other(); free(); was = ""; asleep.delete(host); leave?.(); rest(); };
  }, [still]);
  return <div ref={ref} className={className} style={style} aria-hidden="true" {...calm(still)}>{children}</div>;
}
