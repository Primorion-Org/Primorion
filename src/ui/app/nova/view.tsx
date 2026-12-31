/** The way of seeing a list: one switch, the same in every screen, and the choice is remembered on this computer. */
import { useState } from "react";
import { Icon } from "./icons.tsx";

const VIEWS = { cards: ["icons", "Cartões"], list: ["list", "Lista"], details: ["details", "Detalhes"] } as const;
export type View = keyof typeof VIEWS;
/** `const [view, choose] = useView("loja", ["cards", "list"])`. The first one is the way it opens. */
export function useView<T extends View>(key: string, views: readonly [T, ...T[]]): readonly [T, (next: T) => void] {
  const name = `harness-ver-${key}`;
  const [view, setView] = useState<T>(() => { try { return views.find(v => v === localStorage.getItem(name)) ?? views[0]; } catch { return views[0]; } });
  return [view, next => { setView(next); try { localStorage.setItem(name, next); } catch { /* the choice holds until the page closes */ } }];
}
export const ViewSwitch = <T extends View>({ views, view, onChange }: { views: readonly T[]; view: T; onChange: (next: T) => void }) =>
  <div className="seg right" role="group" aria-label="Forma de ver">{views.map(v => <button key={v} aria-pressed={view === v} title={`Ver em ${VIEWS[v][1].toLowerCase()}`} onClick={() => onChange(v)}><Icon name={VIEWS[v][0]} />{VIEWS[v][1]}</button>)}</div>;

/** A filter that says what it filters and what is chosen, with the same face as the ones beside it. */
export function Pick<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return <label className={`pill ${value ? "on" : ""}`}>{label}: <select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>;
}
