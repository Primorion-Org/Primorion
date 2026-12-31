/** How a request is, said the same way in every screen: something went wrong (red), it waits for the person (yellow), it works, it ended.
 * Each one has its own colour, drawing and word, the cause in words, and the button that solves it. */
import { useState, type ReactNode } from "react";
import { AI_NAME, type ProviderName } from "../../../catalog/ais.ts";
import { causeOf, lower } from "../../../catalog/cause.ts";
import { api, type Incident, type RunSummary, type State } from "../api.ts";
import { withoutAi } from "../without-ai.ts";
import { isLive, leadsTo, useApp } from "../ui.tsx";
import { ago, doing } from "./common.tsx";
import { useSignIn } from "./contas.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Spinner } from "./motion.tsx";
import "./situacao.css";

export type SitKind = "problema" | "espera" | "anda" | "pronto" | "parado";
/** What the button does. `ver`: only opens the request. `ia`: the screen where an AI is activated or let in. */
type Way = "ver" | "continuar" | "comecar" | "conta" | "ia";
export type Situation = Readonly<{ kind: SitKind; /** The short word of the pill. */ word: string; /** The cause, or what is asked, in one sentence without the final point. */ why: string; /** The button. */ does: string; way: Way; ai?: ProviderName }>;
export const SIT: Readonly<Record<SitKind, readonly [word: string, icon: IconName]>> = { problema: ["Deu problema", "alert"], espera: ["Espera você", "help"], anda: ["Trabalhando", "play"], pronto: ["Concluído", "check"], parado: ["Cancelado", "minus"] };
/** From the first to be seen to the last. */
const ORDER: Readonly<Record<SitKind, number>> = { problema: 0, espera: 1, anda: 2, pronto: 3, parado: 3 };

/** Inside a sentence: “falta entrar”. A name of a program keeps its capital. */
export const inside = lower;

type Seen = Pick<RunSummary, "state" | "stopped" | "waits" | "blockedReason" | "nodeName" | "pace" | "startedAt" | "step">;
export function situationOf(run: Seen, real?: State["real"]): Situation {
  const say = (kind: SitKind, why: string, does: string, way: Way = "ver", ai?: ProviderName): Situation => ({ kind, word: SIT[kind][0], why, does, way, ...(ai ? { ai } : {}) });
  switch (run.waits) {
    case "attention": {
      const found = causeOf(run), cause = found?.text ?? "Parou sem dizer por quê";
      if (run.stopped === "limite") return say("espera", cause, "Ver o limite");
      if (run.stopped === "interrompida") return say("espera", "Você interrompeu", "Continuar");
      if (run.stopped === "negada") return say("espera", "Você negou", "Abrir");
      if (run.stopped === "incerta") return say("problema", run.nodeName ? `Não dá para saber se “${run.nodeName}” alterou algo` : "Não dá para saber o que foi alterado", "Conferir");
      const ai = found?.kind === "conta" ? found.ai : null;
      if (ai && real && !real.ais.some(a => a.id === ai && a.signedOut)) return say("espera", `A conta do ${AI_NAME[ai]} já está conectada. Falta continuar`, "Continuar", "continuar");
      if (ai) return say("problema", `Falta entrar na conta do ${AI_NAME[ai]}`, "Entrar na conta", "conta", ai);
      return /Falta ativar|não ativad/i.test(run.blockedReason ?? "") ? say("problema", cause, "Escolher uma IA", "ia") : say("problema", cause, "Ver o problema");
    }
    case "questions": return say("espera", "A IA fez uma pergunta", "Responder");
    case "design": return say("espera", "Falta aprovar o design", "Ver o design");
    case "checks": return say("espera", "Falta autorizar os testes", "Ver os testes");
    case "result": return say("espera", "Falta aprovar o resultado", "Ver o resultado");
    case "apply": return say("espera", "Aprovado. Falta trazer para o projeto", "Trazer");
    case "start": return say("espera", "Guardado. Ainda não começou", "Começar", "comecar");
    case "resume": return say("espera", `${run.pace === "etapa" && run.startedAt ? "Terminou uma etapa" : "Parado"}. ${run.nodeName ? `A próxima é “${run.nodeName}”` : "Falta continuar"}`, "Continuar", "continuar");
    default: return run.state === "COMPLETED" ? say("pronto", "Terminou", "Abrir") : run.state === "CANCELLED" ? say("parado", "Você cancelou", "Abrir") : say("anda", doing(run as RunSummary), "Acompanhar");
  }
}
/** What went wrong first, then what waits for the person, then what works. The rest stays in the order it came. */
export const byNeed = <T extends Seen>(runs: readonly T[], real?: State["real"], /** Only what went wrong leaves its place. */ onlyBad = false): T[] => { const at = new Map(runs.map(r => { const n = ORDER[situationOf(r, real).kind]; return [r, onlyBad ? Math.min(n, 1) : n]; })); return [...runs].sort((a, b) => at.get(a)! - at.get(b)!); };
/** Of a project: the most urgent of its requests. Null when nothing is open. */
export function projectSituation(state: State, projectId: string): Readonly<{ sit: Situation; run: RunSummary; more: number }> | null {
  const open = byNeed(state.runs.filter(r => r.projectId === projectId && (r.waits || isLive(r))), state.real); if (!open[0]) return null;
  const sit = situationOf(open[0], state.real); return { sit, run: open[0], more: open.filter(r => situationOf(r, state.real).kind === sit.kind).length - 1 };
}
/** Errors that nobody closed. The one of a request that is stopped now is already said by the request. */
export function looseErrors(state: State, projectId: string): readonly Incident[] {
  const broken = new Set(state.runs.filter(r => r.projectId === projectId && r.waits === "attention").map(r => r.id));
  return state.incidents.filter(i => i.projectId === projectId && i.state !== "resolved" && !(i.runId && broken.has(i.runId)));
}

export function SitIcon({ kind }: { kind: SitKind }) { return kind === "anda" ? <Spinner /> : <Icon name={SIT[kind][1]} />; }
/** The pill: colour, drawing and word, never only the colour. */
export function SitPill({ sit, children }: { sit: Pick<Situation, "kind" | "word">; /** Another word, for the same colour and drawing. */ children?: ReactNode }) {
  return <span className={`sit-pill sit-${sit.kind}`}><SitIcon kind={sit.kind} />{children ?? sit.word}</span>;
}
/** What the button of a request does, from any screen. What spends is always a click on a button that says so. */
export function useSolve() {
  const { state, go, act, busy } = useApp(), signIn = useSignIn();
  return (run: RunSummary) => {
    const sit = situationOf(run, state.real), at = `execucoes/${run.id}`, held = run.mode === "real" && !!(withoutAi(state) || state.settings.paused), acts = sit.way === "continuar" || sit.way === "comecar";
    const label = acts && held ? "Ver o que falta" : sit.does, goes = !acts || held;
    const click = () => {
      if (sit.way === "conta" && sit.ai) return signIn(sit.ai);
      if (sit.way === "ia") return go("configuracoes/ias");
      if (goes) return go(at);
      void act(async () => { if (run.state === "BLOCKED") await api(`runs/${run.id}/resume`, { reason: "", checkpoint: null }); await api(`runs/${run.id}/advance`, {}); }, `${run.title}: ${sit.way === "comecar" ? "começou" : "continua"}.`);
    };
    return { sit, label, goes, click, busy: busy && !goes, title: sit.way === "conta" || sit.way === "ia" ? leadsTo("configuracoes/ias") : goes ? leadsTo("execucoes") : undefined };
  };
}
export function SolveButton({ run, main = false }: { run: RunSummary; main?: boolean }) {
  const { label, goes, click, busy, title } = useSolve()(run);
  return <button type="button" className={main ? "primary" : "secondary"} disabled={busy} title={title} aria-label={`${label}: ${run.title}`} onClick={click}>{!goes && <Icon name="play" />}{label}{goes && <Icon name="forward" />}</button>;
}
/** A request in a list: the drawing and the colour of how it is, its name, the cause, and the button that solves it. The name opens it. */
export function SitRow({ run, note }: { run: RunSummary; note?: ReactNode }) {
  const { state, go } = useApp(), sit = situationOf(run, state.real), bad = sit.kind === "problema", other = bad && sit.way !== "ver";
  return <article className={`sit-row sit-${sit.kind}`}><span className="sit-mark"><SitIcon kind={sit.kind} /></span>
    <button type="button" className="sit-open" title="Abre o pedido" onClick={() => go(`execucoes/${run.id}`)}><b>{run.title}</b><span className="sit-why">{bad ? <><strong>Parou:</strong> {inside(sit.why)}</> : sit.why}</span><small>{note}{note && " · "}{run.id} · {ago(state, run.finishedAt ?? run.startedAt ?? run.createdAt)}</small></button>
    <span className="sit-do">{other && <button type="button" className="secondary" aria-label={`Ver o pedido: ${run.title}`} onClick={() => go(`execucoes/${run.id}`)}>Ver o pedido<Icon name="forward" /></button>}<SolveButton run={run} main={bad} /></span></article>;
}
/** At the top of an open request that went wrong: the cause, the whole reason when there is more to say, and the button that solves it. */
export function SitAlert({ run, quiet = false }: { run: RunSummary; /** The button that solves it is already in the screen. */ quiet?: boolean }) {
  const { state } = useApp(), sit = situationOf(run, state.real); if (sit.kind !== "problema") return null;
  const whole = (run.blockedReason ?? "").trim(), more = sit.way === "ver" && whole.replace(/\.$/, "").length > sit.why.length + (run.nodeName?.length ?? 0) + 4;
  return <section className="sit-alert sit-problema" role="alert"><span className="sit-mark"><Icon name="alert" /></span><div><h3>Parou: {inside(sit.why)}</h3>{more ? <p data-copy>{whole}</p> : sit.way === "conta" ? <p>Depois de entrar, volte aqui e continue. O que já estava pronto não se perdeu.</p> : null}</div>{!quiet && sit.way !== "ver" && <span className="sit-do"><SolveButton run={run} main /></span>}</section>;
}
/** The two blocks of a screen: what went wrong, in red and first, and what waits for the person. The number is the one of the lines. */
export function SitBlocks({ runs, errors = [], where = "" }: { runs: readonly RunSummary[]; errors?: readonly Incident[]; /** As “ neste projeto”. */ where?: string }) {
  const { state, go } = useApp(), all = byNeed(runs, state.real), bad = all.filter(r => situationOf(r, state.real).kind === "problema"), wait = all.filter(r => situationOf(r, state.real).kind === "espera");
  // One that already worked and stopped comes before one that never started.
  wait.sort((a, b) => Number(a.waits === "start") - Number(b.waits === "start"));
  const [whole, setWhole] = useState(false), shown = whole ? wait : wait.slice(0, 4);
  return <>
    {bad.length > 0 && <section className="sit-block sit-problema" aria-labelledby="sit-problemas"><h2 id="sit-problemas"><Icon name="alert" />Deu problema{where}<span className="sit-count">{bad.length}</span></h2><div className="sit-rows">{bad.map(r => <SitRow key={r.id} run={r} />)}</div></section>}
    {wait.length + errors.length > 0 && <section className="sit-block sit-espera" aria-labelledby="sit-esperas"><h2 id="sit-esperas">Esperando você{where}<span className="sit-count">{wait.length + errors.length}</span></h2><div className="sit-rows">{shown.map(r => <SitRow key={r.id} run={r} />)}
      {errors.slice(0, whole ? undefined : 2).map(i => <article key={i.id} className="sit-row sit-espera"><span className="sit-mark"><Icon name="book" /></span><button type="button" className="sit-open" title="Abre o erro" onClick={() => go(`erros/${i.id}`)}><b>{i.title}</b><span className="sit-why">Erro sem solução escrita. Diga o que fazer para não repetir</span><small>{i.id}{i.runId && ` · ${i.runId}`} · {ago(state, i.updatedAt)}</small></button><span className="sit-do"><button type="button" className="secondary" aria-label={`Ver o erro: ${i.title}`} onClick={() => go(`erros/${i.id}`)}>Ver o erro<Icon name="forward" /></button></span></article>)}</div>
      {!whole && wait.length - shown.length + Math.max(0, errors.length - 2) > 0 && <button type="button" className="secondary sit-more" onClick={() => setWhole(true)}>Mostrar {wait.length - shown.length + Math.max(0, errors.length - 2) === 1 ? "o outro" : `os outros ${wait.length - shown.length + Math.max(0, errors.length - 2)}`}<Icon name="down" /></button>}</section>}
  </>;
}
