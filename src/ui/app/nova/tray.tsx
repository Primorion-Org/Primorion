/** The small window beside the clock: what is happening and what is done most. It only appears when asked for and leaves when the person clicks elsewhere. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../api.ts";
import { plural, useApp } from "../ui.tsx";
import { versionName } from "./releases.tsx";
import { waitOf } from "./common.tsx";
import { Icon, Symbol, type IconName } from "./icons.tsx";
import { ask } from "./titlebar.tsx";
import "./tray.css";

export const TRAY = location.hash === "#/bandeja";
export function Tray() {
  const { state, act, busy } = useApp(), box = useRef<HTMLDivElement>(null), [along, setAlong] = useState(false);
  // The program tells whether it starts with Windows, each time this window is asked for.
  useEffect(() => { const told = (e: Event) => { const d = (e as CustomEvent<{ junto?: boolean }>).detail; if (d) setAlong(!!d.junto); box.current?.querySelector<HTMLElement>("button")?.focus(); }; addEventListener("primorion-bandeja", told); return () => removeEventListener("primorion-bandeja", told); }, []);
  // The window has the height of what is in it. It is told by the title, that no blocking of new windows can hold back.
  useLayoutEffect(() => { void document.fonts.ready.then(() => { if (box.current) document.title = `bandeja ${Math.ceil(box.current.getBoundingClientRect().height)}`; }); });
  const working = state.runs.filter(r => r.working), waiting = state.runs.filter(waitOf).length, paused = !!state.settings.paused;
  const next = state.update?.latest && ["newer", "downloading", "ready"].includes(state.update.state) ? state.update.latest : "";
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") return ask("bandeja/fechar");
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault(); const all = [...box.current!.querySelectorAll<HTMLElement>("button:enabled")], at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1) + all.length) % all.length]?.focus();
  };
  const item = (icon: IconName, label: string, does: () => void, more?: { note?: string; bad?: boolean }) => <button className={more?.bad ? "bad" : ""} disabled={busy} onClick={does}><Icon name={icon} /><span>{label}</span>{more?.note && <small>{more.note}</small>}</button>;
  return <div className="tray" ref={box} onKeyDown={keys}>
    <header><Symbol /><div><b>Primorion</b><small className={paused ? "t-bad" : working.length ? "t-ok" : ""}>{paused ? "Tudo está parado" : working.length ? `${plural(working.length, "pedido trabalhando", "pedidos trabalhando")}` : waiting ? plural(waiting, "pedido espera você", "pedidos esperam você") : "Nenhum agente ativo"}</small></div><small>{versionName(state.version)}</small></header>
    <section>{next && item("download", `Atualizar para a ${next}`, () => ask("bandeja/abrir"))}
      {item("home", "Abrir o Primorion", () => ask("bandeja/abrir"))}{item("leave", "Abrir no navegador", () => ask("bandeja/navegador"))}
      <button role="switch" aria-checked={along} disabled={busy} onClick={() => { setAlong(!along); ask("bandeja/junto"); }}><Icon name="panel" /><span>Iniciar com o Windows</span><em /></button></section>
    <section>{(paused || working.length > 0) && item(paused ? "play" : "stop", paused ? "Voltar a trabalhar" : "Parar os agentes", () => void act(() => api(paused ? "resume-all" : "stop-all", {})))}
      {item("off", "Encerrar o Primorion", () => ask("bandeja/desligar"), { bad: true })}</section></div>;
}
