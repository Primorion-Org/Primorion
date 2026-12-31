/** The cover of each item, from one family of pieces: the same tile, the same line and the same board behind. A flow shows its real steps. */
import type { CSSProperties, ReactNode } from "react";
import type { StoreItem } from "../../../catalog/store.ts";
import type { Agent } from "../../../catalog/registry.ts";
import type { ColourTheme } from "../../../catalog/themes.ts";
import type { Workflow, WorkflowNode } from "../../../workflows/definition.ts";
import type { IconName } from "./icons.tsx";
import type { Kind } from "./installer.tsx";
import { PieceTile, pieceOf, roleOf, type PieceKind } from "./piece.tsx";
import { isDark, Sample } from "./themes.tsx";

export type CoverKind = Kind | "mcp";
/** The piece of each kind of item. */
export const PIECE: Readonly<Record<CoverKind, PieceKind>> = { theme: "theme", agent: "agent", skill: "skill", workflow: "flow", mcp: "mcp" };
/** The way when everything goes well, up to the person. */
export function wayOf(of: Workflow): readonly WorkflowNode[] {
  const way: WorkflowNode[] = [], seen = new Set<string>();
  for (let at: string | undefined = of.start; at && !seen.has(at) && way.length < 12;) {
    seen.add(at); const node = of.nodes.find(n => n.id === at); if (!node || node.kind === "finish" || node.kind === "pause") break;
    if (!node.off) way.push(node);
    at = (of.edges.find(e => e.from === at && e.on === "human") ?? of.edges.find(e => e.from === at && e.on === "success"))?.to;
  }
  return way;
}
/** The name of a step in one word or two, for a small card. */
export function shortOf(n: Pick<WorkflowNode, "kind" | "name">): string {
  if (n.kind === "approval") return "Você";
  const name = n.name.replace(/^Revisão (de|do|da) /, "").replace(/^Pronto para /, "").replace(/^Achar (a|o) /, "").replace(/ independente$/, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}
const W = 300, H = 138, TALL = 49, TOP = 9, LOW = H - TOP - TALL;
/** A small board: white cards in two lines, an arrow from each one to the next, the person in yellow and the end in green. */
function FlowArt({ of }: { of: Workflow }) {
  const way = wayOf(of), shown: readonly { kind: PieceKind; name: string; full: string }[] = [...way.map(n => ({ kind: pieceOf(n.kind), name: shortOf(n), full: n.name })), { kind: "end" as const, name: "Pronto", full: "" }];
  // A very long flow shows how it begins and how it ends.
  const cards = shown.length > 7 ? [...shown.slice(0, 4), { kind: "flow" as const, name: `+${shown.length - 6}`, full: "" }, ...shown.slice(-2)] : shown;
  const n = cards.length, width = Math.min(78, (W - 18 - (n - 1) * 3.5) / (1 + (n - 1) / 2)), step = n > 1 ? Math.min((W - 18 - width) / (n - 1), width) : 0, first = (W - width - step * (n - 1)) / 2;
  const x = (i: number) => first + step * i + width / 2, down = (i: number) => i % 2 === 1;
  return <svg className="art-draw" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    {cards.slice(1).map((_, i) => { const from = down(i) ? LOW : TOP + TALL, to = down(i) ? TOP + TALL + 1.5 : LOW - 1.5, a = x(i) + 9, b = x(i + 1) - 9, s = down(i) ? 1 : -1; return <path key={i} className="a-link" d={`M${a} ${from}C${a} ${(from + to) / 2} ${b} ${(from + to) / 2} ${b} ${to}M${b - 3.2} ${to + s * 3.4}L${b} ${to}L${b + 3.2} ${to + s * 3.4}`} />; })}
    {cards.map((c, i) => <foreignObject key={i} x={x(i) - width / 2 - 3} y={(down(i) ? LOW : TOP) - 3} width={width + 6} height={TALL + 6}><div className={`flow-card ${c.kind === "you" ? "k-you mine" : c.kind === "end" ? "k-end mine" : ""}`} data-step={c.kind}><PieceTile kind={c.kind} size={24} {...(c.kind === "agent" ? { role: roleOf(c.full) } : {})} /><b>{c.name}</b></div></foreignObject>)}
  </svg>;
}
/** One piece in the middle of the board, with the places at its sides where others join. */
const OneArt = ({ kind, role }: { kind: PieceKind; role?: IconName | undefined }) => <span className="art-one"><i /><PieceTile kind={kind} role={role} size={72} /><i /></span>;
type Body = ColourTheme | Agent | Workflow | object;
const Board = ({ kind, children, style }: { kind: string; children: ReactNode; style?: CSSProperties }) => <span className={`art ${kind}`} style={style} aria-hidden="true">{children}</span>;
/** A theme shows itself in its own main colour, and not in the pink of the kind. */
export const themeTone = (body: Body): CSSProperties => { const { light, dark } = body as ColourTheme, brand = (isDark() ? dark : light).brand; return { "--k": `color-mix(in srgb, ${brand} 78%, var(--title))`, "--k-bg": `color-mix(in srgb, ${brand} 30%, var(--card))` } as CSSProperties; };
/** The cover of anything the person has: `body` is what is saved. */
export function ArtOf({ kind, id, body, icon }: { kind: CoverKind; id: string; body: Body; icon?: IconName }) {
  if (kind === "theme") return <Board kind="k-theme" style={themeTone(body)}><span className="art-window"><Sample body={body as ColourTheme} dark={isDark()} /></span></Board>;
  if (kind === "workflow") return <Board kind="k-flow"><FlowArt of={body as Workflow} /></Board>;
  const name = (body as { name?: string }).name ?? id;
  return <Board kind={kind === "agent" ? "k-agent" : kind === "skill" ? "k-skill" : "k-mcp"}><OneArt kind={PIECE[kind]} role={kind === "mcp" ? undefined : kind === "agent" ? roleOf(name) : icon ?? roleOf(name)} /></Board>;
}
export const Art = ({ item }: { item: StoreItem }) => <ArtOf kind={item.kind} id={item.id} body={item.body} icon={item.icon} />;
/** Something small to go beside the name, in a list. A theme comes in its own colours. */
export function ArtLine({ kind, id, body, icon }: { kind: CoverKind; id: string; body: Body; icon?: IconName }) {
  if (kind === "theme" || kind === "workflow") return <span className="row-art"><ArtOf kind={kind} id={id} body={body} /></span>;
  return <PieceTile kind={PIECE[kind]} role={kind === "mcp" ? undefined : kind === "agent" ? roleOf((body as Agent).name) : icon ?? roleOf((body as { name?: string }).name ?? id)} size={34} />;
}
