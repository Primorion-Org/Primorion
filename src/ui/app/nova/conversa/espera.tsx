/** The wait for an AI, the same in every place that asks one: what is happening, for how long and how long it usually takes. */
import { useEffect, useState } from "react";
import { Icon } from "../icons.tsx";
import { Spinner } from "../motion.tsx";

export const length = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
/** Of what already happened, so without a false precision. */
const roughly = (ms: number) => { const s = Math.round(ms / 1000), m = Math.round(s / 60); return s < 8 ? "poucos segundos" : s < 50 ? `cerca de ${Math.max(10, Math.round(s / 10) * 10)} segundos` : `cerca de ${Math.max(1, m)} ${m > 1 ? "minutos" : "minuto"}`; };
const useNow = () => { const [now, setNow] = useState(Date.now); useEffect(() => { const t = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000); return () => clearInterval(t); }, []); return now; };
/** Of the last answers: how long they took, and of how many. */
export type Usual = Readonly<{ ms: number; of: number }>;
export function Wait({ what, at, until, usual, unknown = "", before = "", steps = [] }: { what: string; at: number; /** It counts down to here, and not up. */ until?: number | null | undefined; usual?: Usual | null | undefined; /** Said when there is no usual time yet. */ unknown?: string; before?: string; /** The last one is happening. */ steps?: readonly Readonly<{ text: string; at: number }>[] }) {
  const now = useNow(), gone = Math.max(0, now - at), past = steps.slice(0, -1), late = !!usual && gone > Math.max(usual.ms * 2, 30_000);
  const hint = until ? "" : [before, late ? "Está demorando mais do que costuma. Dá para esperar ou parar." : usual ? `${usual.of > 1 ? "Costuma levar" : "Da última vez, levou"} ${roughly(usual.ms)}.` : unknown].filter(Boolean).join(" ");
  return <div className="talk2-wait"><Spinner /><div><p><b role="status">{what}</b>{" "}<time aria-hidden="true">{length(until ? until - now : gone)}</time></p>{hint && <small>{hint}</small>}
    {past.length > 0 && <details className="talk2-steps"><summary>Ver detalhes</summary><ol>{past.map((s, i) => <li key={s.at}><Icon name="check" /><span>{s.text}</span><small>{length(steps[i + 1]!.at - s.at)}</small></li>)}</ol></details>}</div></div>;
}
