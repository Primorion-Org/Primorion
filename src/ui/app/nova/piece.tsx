/**
 * The parts of a flow, drawn as one family: the same tile, the same line and one drawing for each kind. An agent is a small machine and not a
 * face, so that nobody takes it for the photo of a profile. What an agent does goes as a second, small tile.
 */
import type { CSSProperties } from "react";
import type { NodeKind } from "../../../workflows/definition.ts";
import { Icon, type IconName } from "./icons.tsx";

export type PieceKind = "agent" | "skill" | "mcp" | "flow" | "theme" | "you" | "test" | "stop" | "end";
/** One drawing for each kind, all in the same square, with the same corners and the same weight. */
export const LINES: Readonly<Record<PieceKind, string>> = {
  agent: "M7.500 8h9a3 3 0 013 3v5a3 3 0 01-3 3h-9a3 3 0 01-3-3v-5a3 3 0 013-3zM12 8V5M12 4.900v.1M9.300 12.500v1.600M14.700 12.500v1.600M2.500 12.500v2.500M21.500 12.500v2.500",
  skill: "M7.500 4h9a3 3 0 013 3v10a3 3 0 01-3 3h-9a3 3 0 01-3-3V7a3 3 0 013-3zM8 9.300l1.200 1.200 2-2.200M14 9.500h2M8 14.800l1.200 1.200 2-2.200M14 15h2",
  mcp: "M8.500 4v4M15.500 4v4M7.500 8h9a2 2 0 012 2v1.500a5.500 5.500 0 01-5.500 5.500h-2a5.500 5.500 0 01-5.500-5.500V10a2 2 0 012-2zM12 17v3.500",
  flow: "M5.500 4h3a2 2 0 012 2v2a2 2 0 01-2 2h-3a2 2 0 01-2-2V6a2 2 0 012-2zM15.500 14h3a2 2 0 012 2v2a2 2 0 01-2 2h-3a2 2 0 01-2-2v-2a2 2 0 012-2zM10.500 7h3.500a3 3 0 013 3v4",
  theme: "M7.500 4h9a3 3 0 013 3v10a3 3 0 01-3 3h-9a3 3 0 01-3-3V7a3 3 0 013-3zM4.500 9.500h15M8 6.800v.1M11 6.800v.1M8 13.500h3.500v3H8zM15 13.500h1.500M15 16.500h1.500",
  you: "M12 4a4 4 0 014 4v0a4 4 0 01-8 0v0a4 4 0 014-4zM4.500 20c0-4 3-6 7.500-6 1.200 0 2.300.1 3.200.4M15.500 18.500l2 2 4-4.300",
  test: "M9 4h6M10 4v5.500L5.200 17a2 2 0 001.700 3h10.200a2 2 0 001.700-3L14 9.500V4M7.800 14.500h8.400",
  stop: "M7.500 4h9a3 3 0 013 3v10a3 3 0 01-3 3h-9a3 3 0 01-3-3V7a3 3 0 013-3zM10 9.500v5M14 9.500v5",
  end: "M6 21V4M6 5h11l-2 3.500 2 3.500H6",
};
const COLOUR: Readonly<Record<PieceKind, string>> = { agent: "k-agent", skill: "k-skill", mcp: "k-mcp", flow: "k-flow", theme: "k-theme", you: "k-you", test: "k-test", stop: "k-stop", end: "k-end" };
export const pieceOf = (kind: NodeKind): PieceKind => ({ agent: "agent", review: "agent", gate: "test", retry: "flow", approval: "you", pause: "stop", finish: "end" } as const)[kind];

export const PieceLine = ({ kind }: { kind: PieceKind }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={LINES[kind]} /></svg>;
/** `role`: what this one is for, in the corner. */
export function PieceTile({ kind, role, size = 40 }: { kind: PieceKind; role?: IconName | undefined; size?: number }) {
  return <span className={`piece-tile ${COLOUR[kind]}`} style={{ "--tile": `${size}px` } as CSSProperties} aria-hidden="true"><PieceLine kind={kind} />{role && <i><Icon name={role} /></i>}</span>;
}
/** The drawing that tells one agent from another, from what its name says it does. */
export function roleOf(name: string): IconName {
  const n = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const by: readonly (readonly [RegExp, IconName])[] = [[/seguranc|acesso/, "shield"], [/plan/, "list"], [/design|tela|desenh|acabamento/, "palette"], [/revis|olhar|usabil|acessib/, "eye"], [/qualid|test/, "check"], [/banco|dado/, "data"], [/desempenho|rapid|lentid/, "speed"], [/doc|texto|escrit/, "book"], [/public|entrega/, "rocket"], [/causa|procur|pesquis/, "search"], [/engenh|codig|corrig|front|back|program|implement/, "pen"]];
  return by.find(([r]) => r.test(n))?.[1] ?? "spark";
}
