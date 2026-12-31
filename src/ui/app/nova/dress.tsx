import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { calendar, hiddenAt, noticeOf, ownShow, seasonOf, showAt, showOf, SPOTS, type Occasion, type Season, type Show, type Spot } from "../../../catalog/seasons.ts";
import { api, type State } from "../api.ts";
import { Fold, useApp } from "../ui.tsx";
import { themeInUse } from "../../../catalog/themes.ts";
import { miniOf, type Slot, type Worn } from "../../../catalog/wear.ts";
import { TimeArt, TIMES } from "./times.tsx";
import { LOOKS } from "./looks.tsx";
import { Piece } from "./wear.tsx";
import { Stage } from "./enfeites/palco.tsx";
import { isStill, windowsStill } from "./still.ts";

export const seasonNow = (state: State | null): Season | null => state && state.settings.season !== "off" ? seasonOf(new Date(state.now)) : null;
/** The same component for the same choice: a new one at each answer of the server would start the drawing again. */
const kept = new Map<string, (p: { still: boolean }) => ReactElement | null>();
function ownDraw(slot: Slot, worn: Worn) {
  const key = `${slot} ${JSON.stringify(worn)}`, old = kept.get(key);
  if (old) return old;
  const Draw = ({ still }: { still: boolean }) => <Piece slot={slot} worn={worn} still={still} />;
  kept.set(key, Draw); return Draw;
}
/** The edge of the card is drawn by the style: this says which one. */
export const edgeOf = (it: Readonly<{ piece: string; colour: string }> | null | undefined) => !it ? { className: "", style: {} } : { className: ["cartao", "neve", "serpentina"].includes(it.piece) ? `snow-card e-${it.piece}` : `edged e-${it.piece}`, style: it.colour ? { "--edge-ink": it.colour } as CSSProperties : {} };
/** What goes in a place, ready to draw: the piece of the time of the year, or the one of the theme in use where that one is hidden. Null when there is nothing. */
export function dressed(state: State | null) {
  const season = seasonNow(state), own = state ? themeInUse(state.settings)?.body.wear : undefined;
  return (slot: Slot): Readonly<{ piece: string; colour: string; Draw: (p: { still: boolean }) => ReactElement | null; still: boolean }> | null => {
    // The choice of the place is worth for any theme: hidden there, nobody shows.
    const spot = slot === "mini" ? "side" : slot; // The one of the closed menu is part of the landscape: hidden or still, they go together.
    if (state && hiddenAt(state.settings, spot)) return null;
    if (season) { const [piece, Draw] = LOOKS[season.id]![slot], show = showOf(state!.settings, season.id, piece); if (show !== "off") return { piece, colour: "", Draw, still: show === "still" }; }
    const worn = slot === "mini" ? miniOf(own) : own?.[slot];
    return worn ? { piece: worn.piece, colour: worn.colour, Draw: ownDraw(slot, worn), still: ownShow(state!.settings, spot, worn.still) === "still" } : null;
  };
}
/** The notice of the theme of now, in the corner. Decided once, when the program opens, so turning the themes off does not bring it at once. */
export function SeasonNotice() {
  const { state, act, busy, go } = useApp();
  const [notice, setNotice] = useState(() => {
    try {
      const n = noticeOf(state.settings, new Date(state.now), localStorage.getItem("harness-epoca") ?? "");
      return n;
    } catch { return null; }
  });
  const box = useRef<HTMLDivElement>(null), [free, setFree] = useState(false);
  // It waits for a corner where it covers nothing that can be used. Shown for a while, it goes away by itself, and it is told only once.
  useEffect(() => {
    if (!notice) return;
    let seen = 0; const every = 1000, look = () => {
      const mine = box.current?.getBoundingClientRect(); if (!mine?.width || document.hidden) return;
      const open = ![...document.querySelectorAll("main :is(button, a, input, textarea, select, summary, .cm-line, [role=button], [role=tab]), .toast, .doing")].some(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.left < mine.right + 8 && b.right > mine.left - 8 && b.top < mine.bottom + 8 && b.bottom > mine.top - 8; });
      setFree(open); if (!open) return; if (!seen) try { localStorage.setItem("harness-epoca", notice.key); } catch { /* it holds until the page closes */ }
      seen += every; if (seen > 20_000 && !box.current!.matches(":hover, :focus-within")) setNotice(null);
    };
    look(); const timer = setInterval(look, every); addEventListener("resize", look); return () => { clearInterval(timer); removeEventListener("resize", look); };
  }, [notice]);
  // Whoever begins to write has seen it: it gives back the place of the buttons under it.
  useEffect(() => { if (!notice) return; const wrote = (e: Event) => { if ((e.target as Element).matches?.("main :is(input, textarea, select, [contenteditable])")) setNotice(null); }; if (document.activeElement?.matches("main :is(input, textarea, select, [contenteditable])")) { setNotice(null); return; } addEventListener("focusin", wrote); addEventListener("input", wrote); return () => { removeEventListener("focusin", wrote); removeEventListener("input", wrote); }; }, [notice]);
  if (!notice) return null;
  const { season, off } = notice, Guest = LOOKS[season.id]!.guest, close = () => setNotice(null);
  return <div ref={box} className={`season-pop ${free ? "" : "season-waits"}`} role="status"><Stage still={isStill(state.settings.motion)} className="season-guest"><Guest /></Stage><div><b>{off ? `Você ainda não viu o tema de ${season.name}` : `O tema de ${season.name} chegou`}</b>
    <p>{off ? `Ele veste o Primorion por cima do seu tema, só até ${season.until}. Os temas de época estão desligados, mas você ainda pode ativar.` : `Ele fica por cima do seu tema até ${season.until}. Depois, tudo volta como estava.`}</p>
    <div className="row">{off ? <button className="primary" disabled={busy} onClick={() => void act(() => api("settings", { season: "on" }), `Tema de ${season.name} ativado.`).then(ok => { if (ok) close(); })}>Ativar</button> : <button className="secondary" onClick={() => { close(); go("configuracoes/aparencia"); }}>Ajustar</button>}<button className="ghost" onClick={close}>{off ? "Agora não" : "Entendi"}</button></div></div></div>;
}
const SAID: Readonly<Record<Show, string>> = { on: "Animado", still: "Parado", off: "Escondido" };
const day = (d: Date) => `${d.getDate() === 1 ? "1º" : d.getDate()} de ${d.toLocaleDateString("pt-BR", { month: "long" })}`;
const span = ({ from, to }: Occasion) => +from === +to ? day(from) : from.getMonth() === to.getMonth() ? `${from.getDate() === 1 ? "1º" : from.getDate()} a ${day(to)}` : `${day(from)} a ${day(to)}`;
const WHEN: Readonly<Record<Occasion["state"], string>> = { now: "Agora", next: "Próximo", later: "", soon: "" };
/** Aparência: whether the Primorion dresses for the time of the year, and the year ahead. */
export function SeasonSettings() {
  const { state, act, busy } = useApp(), on = state.settings.season !== "off", all = calendar(new Date(state.now));
  return <Fold id="conf-epoca" title="Temas de época" note="Aparecem sozinhos na data, por cima do seu tema, e depois o seu volta igual. O desenho é surpresa. Os próximos chegam nas atualizações.">
    <div className="line"><div className="told"><b>Usar os temas de época</b><small className="muted">{on ? "O Primorion se veste para cada ocasião." : "O seu tema fica o ano inteiro."}</small></div><label className="switch"><input type="checkbox" aria-label="Tema de época" checked={on} disabled={busy} onChange={e => { const season = e.target.checked ? "on" : "off"; void act(() => api("settings", { season }), season === "on" ? "Temas de época ligados." : "Temas de época desligados."); }} />{on ? "Ligado" : "Desligado"}</label></div>
    <details className="more-part"><summary><span><b>Ver as datas do ano</b><small>{(o => o ? `${WHEN[o.state]}: ${o.name}, ${span(o)}.` : "Quando cada um aparece.")(all.find(o => o.state === "now") ?? all.find(o => o.state === "next"))}</small></span></summary><ul className={`times ${on ? "" : "resting"}`} aria-label="Calendário dos temas de época">{all.map(o => <li key={o.id} className={o.state} style={{ "--t": TIMES[o.id]?.[0] } as CSSProperties}><span><TimeArt of={o.id} />{WHEN[o.state] && <em>{WHEN[o.state]}</em>}</span><b>{o.name}</b><small>{span(o)}</small><small className="told-day">{o.told}{o.day && `: ${day(o.day)}`}</small></li>)}</ul></details></Fold>;
}
/** Aparência: the motion of the whole program, and then each place, whatever the theme that dresses it. */
export function MotionSettings() {
  const { state, act, busy } = useApp(), { settings } = state, all = settings.motion ?? "on", stopped = isStill(settings.motion);
  const save = (body: object, done?: string) => void act(() => api("settings", body), done);
  return <Fold id="conf-movimento" title="Animações" note="Valem para qualquer tema: os de época, os da Loja e os seus.">
    <div className="places pace" role="radiogroup" aria-label="Movimento na tela">{([["on", "Ligadas", "Tudo se mexe."], ["system", "Igual ao Windows", windowsStill() ? "Neste computador, estão desligadas." : "Neste computador, estão ligadas."], ["off", "Desligadas", "Nada se mexe."]] as const).map(([value, name, about]) => <label key={value} className={all === value ? "on" : ""}><input type="radio" name="movimento" checked={all === value} disabled={busy} onChange={() => save({ motion: value }, "Escolha salva.")} /><span><b>{name}</b><small>{about}</small></span></label>)}</div>
    <details className="more-part"><summary><span><b>Escolher em cada lugar</b><small>Início, menu, Loja e outros: animado, parado ou sem desenho.</small></span></summary><div className="spots">{stopped && <p className="notice info">As animações estão desligadas acima. Por isso, o que está “Animado” aparece parado.</p>}
      <ul>{(Object.entries(SPOTS) as [Spot, readonly [string, string]][]).map(([id, [name, about]]) => { const show = showAt(settings, id); return <li key={id}><div className="grow"><b>{name}</b><small>{about}</small></div>
        <span className="seg" role="group" aria-label={`${name}: como aparece`}>{(["on", "still", "off"] as const).map(v => <button key={v} type="button" aria-pressed={show === v} disabled={busy} onClick={() => save({ place: { id, show: v } })}>{SAID[v]}</button>)}</span></li>; })}</ul></div></details></Fold>;
}
