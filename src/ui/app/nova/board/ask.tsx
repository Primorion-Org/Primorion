/** The small box that opens where a line was dropped: what comes next, or when to go that way. */
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { pieceOf, PieceTile, roleOf } from "../piece.tsx";
import type { Bench } from "./bench.ts";
import { CONDITION, EXITS, freeExit, nameOf, plain, STOPS, W, type Asking, type Thing } from "./model.ts";
import type { EdgeCondition } from "../../../../workflows/definition.ts";

export function Ask({ b, ask, size, onClose }: { b: Bench; ask: Asking; size: Readonly<{ w: number; h: number }>; onClose: () => void }) {
  const from = b.nodes.find(n => n.id === ask.from), exits = from ? EXITS[from.kind] : [], lineOf = (on: EdgeCondition) => b.lines.find(l => l.from === ask.from && l.on === on);
  const [on, setOn] = useState<EdgeCondition>(ask.on ?? (from && freeExit(from, b.lines)) ?? exits[0]!), [search, setSearch] = useState(""), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null; box.current?.querySelector<HTMLElement>("input, .primary")?.focus({ preventScroll: true });
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); }; addEventListener("pointerdown", out, { capture: true });
    return () => { removeEventListener("pointerdown", out, { capture: true }); if (!document.activeElement || document.activeElement === document.body) before?.focus({ preventScroll: true }); };
  }, []);
  if (ask.from && !from) return null;
  const to = b.nodes.find(n => n.id === ask.to), now = lineOf(on), target = now && b.nodes.find(n => n.id === now.to), words = plain(search.trim());
  const all: Thing[] = [...b.state.agents.map((a): Thing => ({ what: "agent", id: a.id, name: a.body.name })), ...STOPS.map(([id, name]): Thing => ({ what: "stop", id, name }))].filter(t => plain(t.name).includes(words));
  const next = (t: Thing) => { onClose(); if (from) b.follow(ask.from, on, t, ask.at); else b.bring(t, [ask.at[0] - W / 2, ask.at[1] - 40]); }, tall = to ? 176 : 352;
  return <div ref={box} className="fb-ask fb-float" role="dialog" aria-label={!from ? "Colocar etapa aqui" : to ? "Quando seguir por aqui" : "Próxima etapa"} style={{ left: Math.max(8, Math.min(ask.x, size.w - 268)), top: Math.max(8, Math.min(ask.y, size.h - tall)) }}>
    <header><b>{!from ? "Colocar etapa aqui" : to ? `Quando ir de “${nameOf(from)}” para “${nameOf(to)}”?` : `Depois de “${nameOf(from)}”`}</b><button className="fb-b" aria-label="Cancelar" title="Cancelar (Esc)" onClick={onClose}><Icon name="close" /></button></header>
    {exits.length > 1 && <span className="seg" role="group" aria-label="Quando">{exits.map(x => <button key={x} aria-pressed={x === on} onClick={() => setOn(x)}>{CONDITION[x]}</button>)}</span>}
    {target && <small>{to && target.id === to.id ? "Já é assim hoje." : `Hoje vai para “${nameOf(target)}”. ${to ? "Passa a vir para cá." : "A nova etapa entra no meio."}`}</small>}
    {to ? <button className="primary" onClick={() => { onClose(); b.link(ask.from, on, to.id); }}>Ligar</button>
      : <><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar a próxima etapa" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && all[0]) next(all[0]); }} /></label>
        <ul>{all.map(t => <li key={`${t.what} ${t.id}`}><button onClick={() => next(t)}><PieceTile kind={t.what === "agent" ? "agent" : pieceOf(t.id as "gate")} role={t.what === "agent" ? roleOf(t.name) : undefined} size={26} />{t.name}</button></li>)}{!all.length && <li><small>Nada com esse nome.</small></li>}</ul></>}</div>;
}
