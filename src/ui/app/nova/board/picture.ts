/** The flow as a picture: the same steps, lines and labels of the board, drawn again on a sheet, sharp and with the letters of the program. Nothing here reads the screen. */
import type { EdgeCondition, WorkflowNode } from "../../../../workflows/definition.ts";
import { iconPath, type IconName } from "../icons.tsx";
import { LINES, pieceOf, type PieceKind } from "../piece.tsx";
import { CONDITION, high, nameOf, W, type Line } from "./model.ts";
import type { Routed } from "./route.ts";

export type Ground = "light" | "dark" | "none";
export const GROUNDS: readonly (readonly [Ground, string])[] = [["light", "Fundo claro"], ["dark", "Fundo escuro"], ["none", "Sem fundo"]];
type Paints = Readonly<{ ground: string; card: string; box: string; title: string; muted: string; edge: string; ok: readonly [string, string]; bad: readonly [string, string]; warn: readonly [string, string]; brand: string }>;
const LIGHT: Paints = { ground: "#f4f6fa", card: "#ffffff", box: "#b9c2d0", title: "#111827", muted: "#4b5565", edge: "#6f7b91", ok: ["#dff3e6", "#17663a"], bad: ["#fde4e1", "#a3261b"], warn: ["#fdf0cf", "#7a4d00"], brand: "#2563eb" };
const DARK: Paints = { ground: "#1d1f23", card: "#26282d", box: "#5b6068", title: "#f3f4f6", muted: "#b6bcc6", edge: "#8b9097", ok: ["#1f3a2b", "#8fdcae"], bad: ["#472723", "#ffb4a8"], warn: ["#43371a", "#f5cf7a"], brand: "#6b9bff" };
export type Shown = Readonly<{ nodes: readonly WorkflowNode[]; lines: readonly Line[]; routeOf: (key: string) => Routed | undefined; says: (n: WorkflowNode) => string; start: string; /** What an agent is for, in the corner of its drawing. */ role?: (n: WorkflowNode) => IconName | undefined }>;
/** The colours of each kind of piece, the same of the screen: the drawing and its ground. */
const KINDS: Readonly<Record<"light" | "dark", Readonly<Partial<Record<PieceKind, readonly [string, string]>>>>> = {
  light: { agent: ["#1d4ed8", "#e4ecfd"], flow: ["#b45309", "#fdeed8"], you: ["#855108", "#fff0c9"], test: ["#0f6b52", "#dcf3ea"], stop: ["#586174", "#e9ecf1"], end: ["#17693f", "#dff5e7"] },
  dark: { agent: ["#9dbcff", "#263553"], flow: ["#f5b971", "#46331c"], you: ["#f0bd6a", "#3f331d"], test: ["#86d6b5", "#1d3f35"], stop: ["#b4b8be", "#383b40"], end: ["#7fd3a5", "#213a2d"] },
};
/** One drawing of 24 by 24, as on the screen. */
const stroke = (pen: CanvasRenderingContext2D, d: string, x: number, y: number, size: number, colour: string, width: number) => { pen.save(); pen.translate(x, y); pen.scale(size / 24, size / 24); pen.strokeStyle = colour; pen.lineWidth = width; pen.lineCap = pen.lineJoin = "round"; pen.setLineDash([]); pen.stroke(new Path2D(d)); pen.restore(); };
const tone = (p: Paints, on: EdgeCondition) => on === "success" ? p.ok : on === "failure" ? p.bad : p.warn;
/** A name for the file, from the name of the flow. */
export const fileOf = (name: string) => `${name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "fluxo"}.png`;

export async function picture(s: Shown, ground: Ground, scale = 2): Promise<Blob> {
  // The letters of the program have to be ready, or the picture comes with the ones of the system.
  await Promise.all(["650 14px Sora", "400 12px Inter", "650 12px Inter", "700 11px Inter"].map(f => document.fonts.load(f).catch(() => [])));
  const p = ground === "dark" ? DARK : LIGHT, many = (l: Line) => !!l.limit || s.lines.filter(o => o.from === l.from).length > 1, text = (l: Line) => `${CONDITION[l.on]}${l.limit ? ` · até ${l.limit.times}×` : ""}`;
  const pen0 = document.createElement("canvas").getContext("2d")!; pen0.font = "650 12px Inter, sans-serif"; const wide = (l: Line) => pen0.measureText(text(l)).width + 22;
  const drawn = s.lines.flatMap(l => { const r = s.routeOf(l.key); return r ? [[l, r] as const] : []; });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const see = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const n of s.nodes) { see(n.x, n.y - (n.id === s.start ? 12 : 0)); see(n.x + W, n.y + high(n)); } for (const [l, r] of drawn) { for (const q of r.points) see(q[0], q[1]); if (many(l)) { see(r.label[0] - wide(l) / 2, r.label[1] - 12); see(r.label[0] + wide(l) / 2, r.label[1] + 12); } }
  if (x0 === Infinity) { x0 = y0 = 0; x1 = W; y1 = 100; }
  const pad = 32, w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, k = Math.min(scale, 8000 / Math.max(w, h)), canvas = document.createElement("canvas"); canvas.width = Math.ceil(w * k); canvas.height = Math.ceil(h * k);
  const pen = canvas.getContext("2d")!; pen.scale(k, k); if (ground !== "none") { pen.fillStyle = p.ground; pen.fillRect(0, 0, w, h); } pen.translate(pad - x0, pad - y0); pen.lineJoin = "round";
  for (const [l, r] of drawn) {
    const colour = l.on === "success" ? p.edge : tone(p, l.on)[1]; pen.strokeStyle = pen.fillStyle = colour; pen.lineWidth = 2; pen.setLineDash(l.on === "failure" ? [6, 5] : []); pen.stroke(new Path2D(r.d)); pen.setLineDash([]);
    const a = r.points.at(-2)!, z = r.points.at(-1)!, turn = Math.atan2(z[1] - a[1], z[0] - a[0]); pen.save(); pen.translate(z[0], z[1]); pen.rotate(turn); pen.beginPath(); pen.moveTo(1, 0); pen.lineTo(-11, -6); pen.lineTo(-11, 6); pen.closePath(); pen.fill(); pen.restore();
  }
  for (const n of s.nodes) {
    const tall = high(n); pen.beginPath(); pen.roundRect(n.x, n.y, W, tall, 13); pen.fillStyle = n.kind === "approval" ? mix(p.card, p.warn[0]) : n.kind === "finish" ? mix(p.card, p.ok[0]) : p.card; pen.fill(); pen.lineWidth = 1.5; pen.strokeStyle = p.box; pen.setLineDash(n.off ? [6, 4] : []); pen.stroke(); pen.setLineDash([]);
    const kind = pieceOf(n.kind), [ink, back] = KINDS[ground === "dark" ? "dark" : "light"][kind]!, role = s.role?.(n), tx = n.x + 12, ty = n.y + tall / 2 - 18;
    pen.beginPath(); pen.roundRect(tx, ty, 36, 36, 10); pen.fillStyle = back; pen.fill(); stroke(pen, LINES[kind], tx + 7, ty + 7, 22, ink, 1.7);
    if (role) { pen.beginPath(); pen.roundRect(tx + 23, ty + 23, 18, 18, 6); pen.fillStyle = ink; pen.fill(); pen.lineWidth = 2; pen.strokeStyle = p.card; pen.stroke(); stroke(pen, iconPath(role), tx + 26, ty + 26, 12, back, 2.2); }
    pen.textBaseline = "middle"; pen.fillStyle = p.title; pen.font = "650 14px Sora, Inter, sans-serif"; const rows = wrap(pen, nameOf(n), W - 70), said = s.says(n), top = n.y + tall / 2 - (rows.length * 17.5 + 15) / 2 + 9;
    rows.forEach((row, i) => pen.fillText(row, n.x + 58, top + i * 17.5)); pen.fillStyle = p.muted; pen.font = "400 12px Inter, sans-serif"; pen.fillText(fit(pen, said, W - 70), n.x + 58, top + rows.length * 17.5 + 1);
    if (n.id === s.start) { pen.font = "700 11px Inter, sans-serif"; const wide = pen.measureText("Começo").width + 16; pen.beginPath(); pen.roundRect(n.x + 10, n.y - 10, wide, 19, 9); pen.fillStyle = p.brand; pen.fill(); pen.fillStyle = "#fff"; pen.fillText("Começo", n.x + 18, n.y); }
  }
  pen.font = "650 12px Inter, sans-serif"; pen.textAlign = "center";
  for (const [l, r] of drawn) if (many(l)) { const [bg, ink] = tone(p, l.on), wd = wide(l); pen.beginPath(); pen.roundRect(r.label[0] - wd / 2, r.label[1] - 11, wd, 22, 11); pen.fillStyle = bg; pen.fill(); if (l.limit) { pen.lineWidth = 1.5; pen.strokeStyle = ink; pen.stroke(); } pen.fillStyle = ink; pen.fillText(text(l), r.label[0], r.label[1] + .5); }
  return new Promise((done, fail) => canvas.toBlob(b => b ? done(b) : fail(new Error("Não consegui desenhar a imagem.")), "image/png"));
}
const mix = (a: string, b: string) => { const v = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), [x, y] = [v(a), v(b)]; return `rgb(${x.map((n, i) => Math.round(n * .5 + y[i]! * .5)).join(" ")})`; };
const fit = (pen: CanvasRenderingContext2D, text: string, room: number) => { if (pen.measureText(text).width <= room) return text; let t = text; while (t.length > 1 && pen.measureText(`${t}…`).width > room) t = t.slice(0, -1); return `${t}…`; };
function wrap(pen: CanvasRenderingContext2D, text: string, room: number): string[] {
  const rows: string[] = []; let row = ""; for (const word of text.split(" ")) { const next = row ? `${row} ${word}` : word; if (row && pen.measureText(next).width > room) { rows.push(row); row = word; } else row = next; }
  rows.push(row); return rows.length > 2 ? [rows[0]!, fit(pen, rows.slice(1).join(" "), room)] : rows.map(r => fit(pen, r, room));
}
