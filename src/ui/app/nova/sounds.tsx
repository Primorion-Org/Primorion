/** The sounds: the choices, in Configurações, and the page that plays them when the Primorion is only in a browser. With the program open, it is the program that plays, so that the sound comes with the window hidden too. */
import { useEffect, useRef } from "react";
import { samples, soundChoice, SOUNDS, VOLUMES, type Sound, type Volume } from "../../../catalog/sounds.ts";
import { api, type State } from "../api.ts";
import { Fold, useApp } from "../ui.tsx";
import { isAway } from "./away.ts";
import { Icon } from "./icons.tsx";
import { inWindow } from "./titlebar.tsx";
import "./sounds.css";

const ringing = new Map<Sound, AudioContext>();
/** False when the browser does not let the page make a sound yet: before the first click, it does not. What was refused does not wait to play later. */
async function play(sound: Sound, volume: Volume): Promise<boolean> {
  let desk: AudioContext | undefined;
  try {
    desk = new AudioContext();
    if (desk.state !== "running") await Promise.race([desk.resume(), new Promise(done => setTimeout(done, 400))]);
    if (desk.state !== "running") { void desk.close(); return false; }
    void ringing.get(sound)?.close().catch(() => {}); ringing.set(sound, desk);
    const all = samples(sound, desk.sampleRate), tape = desk.createBuffer(1, all.length, desk.sampleRate), from = desk.createBufferSource(), loud = desk.createGain(), own = desk;
    tape.copyToChannel(all, 0); from.buffer = tape; loud.gain.value = VOLUMES[volume]; from.connect(loud).connect(desk.destination);
    from.onended = () => { if (ringing.get(sound) === own) { ringing.delete(sound); void own.close().catch(() => {}); } };
    from.start(); return true;
  } catch { void desk?.close().catch(() => {}); return false; }
}

/** Without the program: one of the pages open takes the sound that waits, and plays it. In the program, this only says when the person leaves a page of the browser. */
export function useSounds(state: State | null, refresh: () => Promise<void>): void {
  const waiting = state?.sound, last = useRef(0), working = !!state && !state.program && soundChoice(state.settings).on && state.runs.some(r => r.working);
  useEffect(() => {
    if (!waiting || waiting.id === last.current || waiting.at < performance.timeOrigin) return;
    last.current = waiting.id;
    void api<{ play: boolean }>("sounds/take", { id: waiting.id }).then(({ play: mine }) => mine && play(waiting.sound, soundChoice(state!.settings).volume), () => {});
  }, [waiting?.id]);
  // Behind another window the page asks less, or nothing. While an AI works, it keeps asking, or the sound would come late.
  useEffect(() => { if (!working) return; const t = setInterval(() => { if (document.hidden || isAway()) void refresh(); }, 6000); return () => clearInterval(t); }, [working]);
  useEffect(() => { if (inWindow()) return; const left = () => void api("sounds/away", {}).catch(() => {}); addEventListener("blur", left); return () => removeEventListener("blur", left); }, []);
}

const LEVEL: Readonly<Record<Volume, string>> = { baixo: "Baixo", medio: "Médio", alto: "Alto" };
export function SoundSettings() {
  const { state, act, busy } = useApp(), now = soundChoice(state.settings), save = (body: object, done: string) => void act(() => api("settings", body), done);
  const hear = (sound: Sound) => void act(async () => { const { played } = await api<{ played: boolean }>("sounds/hear", { sound }); if (!played && !await play(sound, now.volume)) throw new Error("O navegador não deixou tocar. Clique em “Ouvir” de novo, ou veja se a aba está sem som."); });
  return <Fold id="conf-sons" title="Sons" note="Um toque curto, para você saber sem olhar. Funciona também com a janela fechada, perto do relógio.">
    <div className="line"><div className="told"><b>Tocar sons</b><small className="muted">{now.on ? "O Primorion avisa com um toque." : "O Primorion fica em silêncio. Os avisos na tela continuam."}</small></div><label className="switch"><input type="checkbox" aria-label="Tocar sons" checked={now.on} disabled={busy} onChange={e => save({ sounds: e.target.checked ? "on" : "off" }, e.target.checked ? "Sons ligados." : "Sons desligados.")} />{now.on ? "Ligado" : "Desligado"}</label></div>
    <ul className="som-list" aria-label="Quando tocar">{(Object.entries(SOUNDS) as [Sound, readonly [string, string]][]).map(([id, [name, about]]) => { const on = !now.off.includes(id); return <li key={id}><div className="told"><b>{name}</b><small className="muted">{about}</small></div>
      <button className="secondary" aria-label={`Ouvir: ${name}`} onClick={() => hear(id)}><Icon name="play" />Ouvir</button><label className="switch"><input type="checkbox" aria-label={`Som: ${name}`} checked={on} disabled={busy || !now.on} onChange={e => save({ sound: { id, on: e.target.checked } }, e.target.checked ? `Som ligado: ${name}.` : `Som desligado: ${name}.`)} />{on ? "Ligado" : "Desligado"}</label></li>; })}</ul>
    <div className="line"><div className="told"><b>Volume</b><small className="muted">Soma com o volume do computador.</small></div><span className="seg" role="group" aria-label="Volume dos sons">{(Object.keys(VOLUMES) as Volume[]).map(v => <button key={v} type="button" aria-pressed={now.volume === v} disabled={busy || !now.on} onClick={() => save({ soundsVolume: v }, `Volume: ${LEVEL[v].toLowerCase()}.`)}>{LEVEL[v]}</button>)}</span></div>
    <div className="line"><div className="told"><b>Não tocar enquanto o Primorion estiver na frente</b><small className="muted">Só toca quando você está em outro programa.</small></div><label className="switch"><input type="checkbox" aria-label="Não tocar enquanto o Primorion estiver na frente" checked={now.quiet} disabled={busy || !now.on} onChange={e => save({ soundsFront: e.target.checked ? "off" : "on" }, "Escolha salva.")} />{now.quiet ? "Ligado" : "Desligado"}</label></div>
    <p className="muted">Várias coisas ao mesmo tempo tocam uma vez só. A resposta de uma conversa toca quando demorou mais de 15 segundos ou quando você está em outro programa.</p></Fold>;
}
