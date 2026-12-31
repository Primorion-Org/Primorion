/** How far the AIs may go in a request: three choices in words, with the numbers in sight, and the same numbers to adjust in the same place.
 * The first numbers are ours, above what a real request with design spent (one step alone read 1,7 million tokens). */
import { useState } from "react";
import { api, type State } from "../api.ts";
import { duration, Input, useApp } from "../ui.tsx";
import { Icon } from "./icons.tsx";
import "./pedido.css";

export type Limits = Readonly<{ minutes: string; tokens: string; /** Null where it is not chosen. */ fixes: string | null }>;
export const LEVELS = [["economico", "Econômico", 30, 1500, 1], ["equilibrado", "Equilibrado", 90, 5000, 2], ["sem-pressa", "Sem pressa", 240, 15_000, 4]] as const;
type Level = (typeof LEVELS)[number];
const thousands = (n: number) => n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : `${n.toLocaleString("pt-BR")} mil`;
const time = (min: number) => min < 60 ? `${min} min` : min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
export const levelOf = (l: Limits): Level | undefined => LEVELS.find(v => l.minutes === String(v[2]) && l.tokens === String(v[3]) && (l.fixes === null || l.fixes === String(v[4])));
/** What is recommended, and why, from what this person's requests really spent. */
export function advice(history: State["history"], deliver?: string | null): Readonly<{ level: Level; why: string }> {
  const like = deliver ? history?.similar?.[deliver as "completo"] : undefined, same = like && like.runs >= 3 ? like : undefined, all = history?.range && history.runs >= 3 ? { runs: history.runs, ...history.range } : undefined, known = same ?? all;
  if (!known) return { level: LEVELS[1], why: "Ainda não sei quanto um pedido seu costuma gastar: preciso de três prontos. O Equilibrado é um bom começo." };
  const level = LEVELS.find(v => v[2] * 60_000 >= known.ms[1] * 1.2 && v[3] * 1000 >= known.tokens[1] * 1.2) ?? LEVELS[2], span = (a: string, b: string) => a === b ? a : `${a} a ${b}`;
  return { level, why: `Recomendo o ${level[1]}: ${same ? "pedidos seus parecidos" : "os seus pedidos"} levaram de ${span(duration(known.ms[0]), duration(known.ms[1]))} e ${span(thousands(Math.round(known.tokens[0] / 1000)), thousands(Math.round(known.tokens[1] / 1000)))} de tokens.` };
}
/** Kept with the boxes that the person closed. Here being in the list means that it was opened. */
const OPEN = "limites-ajustar";
export function LimitsPicker({ value, onChange, deliver, used, disabled = false }: { value: Limits; onChange: (v: Limits) => void; deliver?: string | null | undefined; /** What was already spent, in a request that began. */ used?: Readonly<{ ms: number; tokens: number }>; disabled?: boolean }) {
  const { state, refresh } = useApp(), kept = (state.settings.closed ?? "").split(",").includes(OPEN), [here, setHere] = useState<boolean | null>(null), open = here ?? kept;
  const turn = () => { setHere(!open); void api("preferences", { box: OPEN, closed: !open }).then(refresh, () => {}); };
  const { level, why } = advice(state.history, deliver), now = levelOf(value), none = !value.minutes && !value.tokens;
  const low = used && (value.minutes && Number(value.minutes) * 60_000 <= used.ms ? `Este pedido já trabalhou ${duration(used.ms)}` : value.tokens && Number(value.tokens) * 1000 <= used.tokens ? `Este pedido já gastou ${thousands(Math.round(used.tokens / 1000))} de tokens` : "");
  return <fieldset className="ped-limits" disabled={disabled}><legend>Até onde as IAs podem ir</legend>
    <div className="ped-levels">{LEVELS.map(v => <label key={v[0]}><input type="radio" name="limites" checked={now === v} onChange={() => onChange({ minutes: String(v[2]), tokens: String(v[3]), fixes: value.fixes === null ? null : String(v[4]) })} /><span><b>{v[1]}{v === level && <em>Recomendado</em>}</b><small>até {time(v[2])}, {thousands(v[3])} de tokens{value.fixes !== null && `, ${v[4]} ${v[4] === 1 ? "correção" : "correções"}`}</small></span></label>)}</div>
    <div className="ped-say"><small>{now ? why : none ? `Sem limite por enquanto. ${why}` : `Seu ajuste. ${why}`}</small><button type="button" className="secondary" aria-expanded={open} onClick={turn}>Ajustar os limites<Icon name={open ? "up" : "down"} /></button></div>
    {open && <div className={`ped-adjust ${value.fixes === null ? "ped-two" : ""}`}><Input label="Tempo de trabalho (min)" type="number" value={value.minutes} onChange={minutes => onChange({ ...value, minutes })} placeholder="Sem limite" hint="Conta só a IA trabalhando" /><Input label="Tokens (mil)" type="number" value={value.tokens} onChange={tokens => onChange({ ...value, tokens })} placeholder="Sem limite" hint="Inclui o que ela relê a cada passo" />
      {value.fixes !== null && <Input label="Vezes que pode corrigir" type="number" value={value.fixes} onChange={fixes => onChange({ ...value, fixes })} placeholder="Como no fluxo" hint="Quando um teste ou a revisão não passa" />}{(!none || !!value.fixes) && <button type="button" className="secondary" onClick={() => onChange({ minutes: "", tokens: "", fixes: value.fixes === null ? null : "" })}>Tirar os limites</button>}</div>}
    {low && <p className="notice warn">{low}. Com este limite, ele para antes da próxima etapa.</p>}
  </fieldset>;
}
/** How much of a limit is gone. Yellow from 80% on. */
export function Gauge({ label, now, most, say }: { label: string; now: number; most: number | null; say: (n: number) => string }) {
  const part = most ? Math.min(1, now / most) : 0;
  return <div className={`ped-gauge ${part >= .8 ? "ped-high" : ""}`}><span>{label}</span>{most ? <span className="ped-bar" role="img" aria-label={`${Math.round(part * 100)}% usado`}><i style={{ width: `${part * 100}%` }} /></span> : <span className="ped-free">Sem limite</span>}<span>{say(now)}{most ? ` de ${say(most)}` : ""}</span></div>;
}
