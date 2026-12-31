/** What the pieces of a theme are made of: how a particle moves, and the frame of each place. */
import type { CSSProperties, ReactElement } from "react";
import { Stage, type Drawn } from "./enfeites/palco.tsx";

export type Draw = (props: Drawn) => ReactElement;
export const at = (s: number, more: Record<string, string> = {}) => ({ "--at": `${s}s`, ...more }) as CSSProperties;

export const top = (name: string, view: string, inside: ReactElement): Draw => () => <svg className={`topper ${name}`} viewBox={view} aria-hidden="true">{inside}</svg>;

export const STRING = "M0 4 Q14 9 28 11 T76 14 T138 6 T200 14 L214 11", KNOTS = [[14, 8.2], [45, 12.6], [76, 14], [107, 12.7], [138, 6], [169, 3.7], [200, 14]] as const;
export const across = (name: string, one: (i: number) => ReactElement): Draw => ({ still }) => <Stage still={still} className={`lights worn-line ${name}`}><svg viewBox="0 0 214 34"><path d={STRING} />{KNOTS.map(([x, y], i) => <g key={x} transform={`translate(${x} ${y})`}><g className="hangs" style={at(i * -.6)}>{one(i)}</g></g>)}</svg></Stage>;

export const place = (name: string, inside: ReactElement): Draw => ({ still }) => <Stage still={still} className={`side-scene worn-scene ${name}`}><svg viewBox="0 0 212 150" preserveAspectRatio="xMidYMax meet">{inside}</svg></Stage>;
export const tree = (x: number, y: number, s: number, deep = false) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><g className="leans" style={at(x * -.05)}><path className="trunk" d="M-2 0h4v7h-4z" /><path className={`t ${deep ? "deep" : ""}`} d="M0-40l10 17h-5l9 13h-5l7 11h-32l7-11h-5l9-13h-5z" /></g></g>;
export const cloud = (x: number, y: number, s: number, late: number) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><path className="cloud" style={at(late)} d="M-16 6a6 6 0 011-12 9 9 0 0117-3 7 7 0 0112 5 5 5 0 011 10z" /></g>;

export const flower = (x: number, y: number, s: number, tone: string, late: number) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><g className="leans" style={at(late)}><path className="stem" d="M0 0q-2-16 0-32M0-10q-8-1-11-8M0-15q7-1 10-7" /><g transform="translate(0 -36)">{[0, 72, 144, 216, 288].map(a => <ellipse key={a} className={`t ${tone}`} cy="-6" rx="4.200" ry="6.200" transform={`rotate(${a})`} />)}<circle r="3.600" fill="#ffd561" /></g></g></g>;

export const floor = (name: string, inside: ReactElement): Draw => ({ still }) => <Stage still={still} className={`snowmen worn-floor ${name}`}>{inside}</Stage>;
