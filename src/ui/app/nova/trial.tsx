/** Trying a theme on the whole program for a few seconds, without the theme of the time of the year. Only this screen changes: nothing is saved. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { themesOf, type ColourTheme, type SavedTheme } from "../../../catalog/themes.ts";
import type { State } from "../api.ts";
import { seasonNow } from "./dress.tsx";

type Trial = Readonly<{ name: string; body: ColourTheme; until: number }>;
export const TRIAL_SECONDS = 15;
let now: Trial | null = null;
const listeners = new Set<() => void>(), tell = (next: Trial | null) => { now = next; listeners.forEach(l => l()); };
export const tryTheme = (name: string, body: ColourTheme) => tell({ name, body, until: Date.now() + TRIAL_SECONDS * 1000 });
export const endTrial = () => tell(null);
export const useTrial = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => now);
/** What the program paints meanwhile. The screens go on with the real state. */
export function onTrial(state: State | null, trial: Trial | null): State | null {
  if (!state || !trial) return state;
  const guest: SavedTheme = { id: "em-teste", from: "", body: trial.body };
  return { ...state, settings: { ...state.settings, season: "off", colours: guest.id, themes: JSON.stringify([...themesOf(state.settings).filter(t => t.id !== guest.id), guest]) } };
}
export function TrialBar({ state }: { state: State }) {
  const trial = useTrial(), [left, setLeft] = useState(TRIAL_SECONDS), season = seasonNow(state);
  useEffect(() => {
    if (!trial) return;
    const look = () => { const s = Math.ceil((trial.until - Date.now()) / 1000); if (s <= 0) endTrial(); else setLeft(s); };
    look(); const timer = setInterval(look, 200); return () => clearInterval(timer);
  }, [trial]);
  return trial && <div className="trial-bar" role="status"><div><b>Experimentando {trial.name}{season && `, sem o tema de ${season.name}`}</b><small aria-hidden="true">Volta sozinho em {left} {left === 1 ? "segundo" : "segundos"}. Pode andar pelas telas.</small></div><button onClick={endTrial}>Voltar agora</button></div>;
}
