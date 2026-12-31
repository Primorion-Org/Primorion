/** The tabs of a screen: the same everywhere, always under the header. With `to`, each one is an address; without it, the screen changes what is under them. */
import type { KeyboardEvent, ReactNode } from "react";
import "./head.css";

export type Tab = Readonly<{ id: string; label: string; /** The address of this tab, without `#/`. */ to?: string; /** Waits for the person: yellow. */ count?: number | undefined; /** Only a number: grey. */ quiet?: boolean; tip?: string }>;
export type TabsProps = Readonly<{ label: string; tabs: readonly Tab[]; at: string; onPick?: ((id: string) => void) | undefined }>;
const walk = (e: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key]; if (!step) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("a, button")], now = all.indexOf(document.activeElement as HTMLElement); if (now < 0) return;
  e.preventDefault(); (Math.abs(step) > 1 ? all.at(step < 0 ? 0 : -1) : all[(now + step + all.length) % all.length])?.focus();
};
export function Tabs({ label, tabs, at, onPick }: TabsProps) {
  const inside = (t: Tab): ReactNode => <>{t.label}{!!t.count && <em className={t.quiet ? "mold-number mold-quiet" : "mold-number"}>{t.count}</em>}</>;
  if (tabs.every(t => t.to !== undefined)) return <nav className="mold-tabs" aria-label={label} onKeyDown={walk}>{tabs.map(t => <a key={t.id} href={`#/${t.to}`} title={t.tip} aria-current={t.id === at ? "page" : undefined}>{inside(t)}</a>)}</nav>;
  return <div className="mold-tabs" role="tablist" aria-label={label} onKeyDown={walk}>{tabs.map(t => <button key={t.id} type="button" role="tab" title={t.tip} aria-selected={t.id === at} tabIndex={t.id === at ? 0 : -1} onClick={() => onPick?.(t.id)}>{inside(t)}</button>)}</div>;
}
