/** The pieces of the left: what can go to the board. Closed, it is a strip with one icon for each part. */
import { useState, type ReactNode } from "react";
import { skillTitle } from "../../catalog.tsx";
import { plural } from "../../ui.tsx";
import { Icon, type IconName } from "../icons.tsx";
import { pieceOf, PieceTile, roleOf } from "../piece.tsx";
import type { Bench } from "./bench.ts";
import type { Gestures } from "./gestures.ts";
import { plain, STOPS, type Thing } from "./model.ts";

const PARTS: readonly (readonly [string, IconName])[] = [["Agentes", "people"], ["Paradas e conferências", "check"], ["Skills", "book"]];
const SHUT = "harness-board-grupos";
export function Pieces({ b, g, open, onOpen }: { b: Bench; g: Gestures; open: boolean; onOpen: (open: boolean) => void }) {
  const [shut, setShut] = useState<readonly string[]>(() => { try { return JSON.parse(localStorage.getItem(SHUT) ?? "[]"); } catch { return []; } });
  const fold = (title: string, close: boolean) => { const next = [...shut.filter(x => x !== title), ...(close ? [title] : [])]; setShut(next); try { localStorage.setItem(SHUT, JSON.stringify(next)); } catch { /* holds until the page closes */ } };
  const [search, setSearch] = useState(""), words = plain(search.trim()), fits = (...t: string[]) => plain(t.join(" ")).includes(words);
  if (!open) return <div role="complementary" className="fb-side fb-pieces" aria-label="Peças para montar"><div className="fb-strip"><button className="fb-b" aria-expanded={false} aria-label="Abrir as peças" title="Abrir as peças" onClick={() => onOpen(true)}><Icon name="right" /></button>
    {PARTS.map(([name, icon]) => <button key={name} className="fb-b" aria-label={`Abrir as peças: ${name}`} title={name} onClick={() => { onOpen(true); fold(name, false); requestAnimationFrame(() => document.querySelector(`.fb-pieces [data-part="${name}"]`)?.scrollIntoView({ block: "start" })); }}><Icon name={icon} /></button>)}</div></div>;
  const piece = (thing: Thing, face: ReactNode, about: string) => <li key={`${thing.what} ${thing.id}`} className="fb-piece" title={`${about} Arraste para o board.`.trim()} onPointerDown={e => g.carry(e, thing)}>{face}<b>{thing.name}</b><button className="fb-add" aria-label={`${thing.name}. ${thing.what === "skill" ? "Dar à etapa selecionada" : "Colocar no board"}`} title={thing.what === "skill" ? "Dar à etapa selecionada" : "Colocar no board"} onClick={() => b.bring(thing)}><Icon name="plus" /></button></li>;
  /** What is being looked for is always in sight. The choice of the person comes back when the search is empty. */
  const group = (title: string, kind: string, rows: readonly ReactNode[]) => { const on = !!words || !shut.includes(title); return rows.length > 0 && <section className={kind} data-part={title}><h3><button aria-expanded={on} disabled={!!words} title={on ? `Recolher ${title}` : `Abrir ${title}`} onClick={() => fold(title, on)}><span>{title}</span><small aria-label={plural(rows.length, "item", "itens")}>{rows.length}</small><Icon name={on ? "up" : "down"} /></button></h3>{on && <ul>{rows}</ul>}</section>; };
  const about = (s: string) => s && !/[.!?]$/.test(s) ? `${s}.` : s;
  return <div role="complementary" className="fb-side fb-pieces" aria-label="Peças para montar"><header><h2>Peças</h2><button className="fb-b" aria-expanded aria-label="Recolher as peças" title="Recolher as peças" onClick={() => onOpen(false)}><Icon name="left" /></button></header>
    <label className="search"><Icon name="search" /><input type="search" aria-label="Buscar peças" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} /></label>
    <div className="fb-in">{group("Agentes", "k-agent", b.state.agents.filter(a => fits(a.body.name, a.body.role)).map(a => piece({ what: "agent", id: a.id, name: a.body.name }, <PieceTile kind="agent" role={roleOf(a.body.name)} size={30} />, about(a.body.role))))}
      {group("Paradas e conferências", "k-you", STOPS.filter(s => fits(s[1], s[2])).map(([kind, name, says]) => piece({ what: "stop", id: kind, name }, <PieceTile kind={pieceOf(kind)} size={30} />, about(says))))}
      {group("Skills", "k-skill", b.state.skills.filter(s => fits(skillTitle(s.body), s.body.description)).map(s => piece({ what: "skill", id: s.id, name: skillTitle(s.body) }, <PieceTile kind="skill" size={30} />, about(s.body.description))))}
      <a className="fb-store" href="#/loja" title="Abre a Loja"><Icon name="store" />Buscar mais na Loja</a></div></div>;
}
