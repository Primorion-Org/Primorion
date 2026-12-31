/** One click to activate every AI that needs it. After an update that changes how the AIs are called, all of them ask for it at the same time. */
import { listed } from "../../../catalog/ais.ts";
import { api, type Diagnostics as Report, type State } from "../api.ts";
import { RELEASE, type Verifiable } from "../operations.tsx";
import { useApp } from "../ui.tsx";
import { Spinner } from "./motion.tsx";
import { nextStep, type Tool, type useReport } from "./tools.tsx";

/** A newer version of its program may exist, and that does not hold the activation: updating is offered beside, in its line. */
function waits(t: Tool, report: Report): boolean {
  const kind = nextStep(t, report)?.kind; return kind === "activate" || kind === "update" && t.state === "ok" && !!t.latest && !!t.released && (!t.released.ready || !!t.released.changed) && (t.key ? report.verifications[t.key]?.need !== "update" : true);
}
/** Already activated one day: only how the Primorion calls them changed, or where their program is. The off ones do not ask. */
export function toRenew(state: State): readonly Verifiable[] {
  const off = (state.settings.off ?? "").split(",");
  return state.settings.paused ? [] : RELEASE.filter(([, , id]) => !off.includes(id) && state.real.ais.some(a => a.id === id && !a.ready && /mudou depois da verificação|em outro lugar desde a verificação/.test(a.reason))).map(([key]) => key);
}
const called = (key: string) => RELEASE.find(([k]) => k === key)?.[1] ?? key;
/** The words and the only button, the same in every screen. `ask` puts one in the line, and says whether it went. */
function Ask({ keys, again, small = false, off, ask }: { keys: readonly Verifiable[]; again: boolean; /** In the menu. */ small?: boolean; off: boolean; ask: (tool: Verifiable) => Promise<boolean> }) {
  const n = keys.length, all = async () => { for (const tool of keys) if (!await ask(tool)) break; };
  return <><p><b>{!again ? `${n} IAs precisam ser ativadas.` : small ? "Ative as suas IAs de novo" : "O Primorion mudou a forma de chamar as suas IAs."}</b> {again && !small && "Ative de novo, uma vez. "}{small ? "Uma vez só. Usa um pouco da cota de cada uma." : "O Primorion confere uma por vez se consegue controlar cada uma. Leva alguns minutos, usa um pouco da cota de cada conta, e você pode continuar usando o programa enquanto isso."}</p>
    <div className="row"><button type="button" className={small ? "secondary" : "primary"} disabled={off} onClick={() => void all()}>{n > 1 ? `Ativar as ${n} de uma vez` : `Ativar o ${called(keys[0]!)}`}</button></div></>;
}
/** In Configurações, where the whole report is: also the ones that were never activated, and each line tells how it goes. */
export function ActivateAll({ r, off }: { r: ReturnType<typeof useReport>; off: readonly string[] }) {
  const { report } = r; if (!report) return null;
  const need = RELEASE.filter(([, , id]) => !off.includes(id)).flatMap(([key]) => { const t = report.tools.find(x => x.key === key); return t && waits(t, report) && !report.verifications[key]?.running && !report.queue.includes(key) ? [{ key, again: !!t.released?.changed || /mudou depois/.test(t.released?.reason ?? "") }] : []; });
  return need.length < 2 ? null : <div className="notice info stack" role="status"><Ask keys={need.map(t => t.key)} again={need.some(t => t.again)} off={r.paused || !!r.doing} ask={tool => r.send("ativar-todas", "verify", { tool })} /></div>;
}
/** In the menu, in the Início and in the conversation: from the state that they already have, with nothing more asked to the server. Nothing when nobody has to be activated again. */
export function Reactivate({ small = false }: { small?: boolean }) {
  const { state, act, busy } = useApp(), renew = toRenew(state), { proofs = [], queue = [] } = state.looking ?? {}, now = proofs.find(p => p.running)?.tool, rest = renew.filter(k => k !== now && !queue.includes(k));
  if (!renew.length) return null;
  const going = now && <p role="status"><b><Spinner /> Ativando o {called(now)}.</b>{queue.length > 0 && ` Na fila: ${listed(queue.map(called))}.`}</p>, body = <>{going}{rest.length > 0 && <Ask keys={rest} again small={small} off={busy} ask={tool => act(() => api("diagnostics/verify", { tool }))} />}</>;
  return small ? <div className="mold-remind">{body}</div> : <div className="notice info stack" aria-label="Ativar as IAs de novo" role="group">{body}</div>;
}
