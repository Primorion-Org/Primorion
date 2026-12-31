/** The steps of a request as a way: the same names, colours and drawings in the open request, in the project and in the lists. */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { WorkflowNode } from "../../../workflows/definition.ts";
import { foldLimits } from "../../../workflows/limits.ts";
import type { RunDetail, RunSummary, Stage } from "../api.ts";
import { clockTime, duration, isLive } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { PieceTile, pieceOf } from "./piece.tsx";
import { Spinner } from "./motion.tsx";
import type { SitKind } from "./situacao.tsx";
import "./pedido.css";

export type StepMark = "feita" | "agora" | "espera" | "falhou" | "refaz" | "falta";
export type Step = Readonly<{ id: string; node: WorkflowNode; name: string; mark: StepMark; /** The word of the seal. */ seal: string; icon: IconName | null; /** The line under the name. */ small: string; visits: readonly Stage[] }>;
/** Where the work goes back when it does not pass. */
export type Back = Readonly<{ from: number; to: number; used: number; most: number }>;

const times = (n: number) => n > 1 ? `, ${n} vezes` : "";
export function stepsOf(detail: RunDetail): readonly Step[] {
  const { run, stages, decisions } = detail, ended = run.state === "COMPLETED";
  const nodes = run.snapshot.workflow.nodes.filter(n => ["agent", "gate", "review", "approval"].includes(n.kind) && (n.kind !== "approval" || run.requireApproval));
  // It may be stopped in a step that is not drawn, as “Pausar”: what stopped it is the last one that worked.
  const at = !isLive(run) ? null : nodes.some(n => n.id === run.node) ? run.node : stages.findLast(s => nodes.some(n => n.id === s.nodeId))?.nodeId ?? null;
  return nodes.map((n): Step => {
    const visits = stages.filter(s => s.nodeId === n.id), last = visits.at(-1), here = at === n.id, papers = last?.tests?.kind === "documentos", name = papers ? "Conferência de documentos" : n.name;
    const spent = visits.reduce((sum, s) => sum + (s.finishedAt ?? s.startedAt) - s.startedAt, 0), is = (mark: StepMark, seal: string, icon: IconName | null, small: string): Step => ({ id: n.id, node: n, name, mark, seal, icon, small, visits });
    const bad = visits.filter(s => s.state === "FAILED").length;
    if (here && detail.working && !detail.talking) return is("agora", "Agora", null, `${detail.queued ? "Na fila da IA" : detail.current ? `há ${duration(detail.current.ms)}` : "Começando"}${visits.length > 1 ? `, ${visits.length}ª vez` : ""}`);
    if (here && run.state === "BLOCKED") {
      if (run.stopped === "pergunta") return is("espera", "Espera você", "help", detail.questions?.length === 1 ? "1 pergunta" : `${detail.questions?.length ?? 0} perguntas`);
      if (run.stopped === "interrompida") return is("espera", "Parada", "stop", "Você interrompeu");
      if (run.stopped === "negada") return is("espera", "Parada", "stop", "Você negou");
      if (run.stopped === "limite") return is("espera", "No limite", "clock", "Esperando você");
      return is("falhou", run.stopped === "incerta" ? "Confira" : "Deu problema", "alert", run.stopped === "incerta" ? "Resultado incerto" : bad > 1 ? `Falhou${times(bad)}` : "Parou aqui");
    }
    if (here && run.state === "AWAITING_APPROVAL") return is("espera", "Sua vez", "help", n.kind === "gate" ? "Falta autorizar" : "Falta aprovar");
    if (here && run.state !== "PENDING") return is("espera", "Parada", "stop", "É a próxima");
    if (last?.state === "SUCCEEDED" || ended && n.kind === "approval") {
      const said = n.kind === "approval" ? decisions.findLast(d => d.kind.startsWith("approval")) : undefined;
      return is("feita", "Pronta", "check", n.kind === "approval" ? said ? `${said.kind.endsWith("-auto") ? "Sem você" : "Por você"}, ${clockTime(said.at).slice(0, 5)}` : "Aprovada" : n.kind === "review" ? `Aprovou${times(visits.length)}` : last?.tests && !papers && last.tests.total ? `${last.tests.passed} ${last.tests.passed === 1 ? "teste passou" : "testes passaram"}` : `${duration(spent)}${times(visits.length)}`);
    }
    if (last && (last.state === "FAILED" || last.state === "REJECTED") && !isLive(run)) return is("falhou", "Não passou", "close", "Parou aqui");
    if (last && ["FAILED", "REJECTED"].includes(last.state)) return is("refaz", `Não passou${visits.length > 1 ? ` ${visits.length} vezes` : ""}`, "loop", "Roda de novo");
    if (last?.state === "UNKNOWN") return is("falhou", "Confira", "alert", "Resultado incerto");
    return is("falta", "", null, run.state === "CANCELLED" ? "Não chegou aqui" : "Falta");
  });
}
export function backsOf(detail: RunDetail, steps: readonly Step[]): readonly Back[] {
  const { run } = detail, at = (id: string) => steps.findIndex(s => s.id === id), found = new Map<string, Back>();
  for (const l of foldLimits(run.snapshot.workflow).lines) {
    if (!l.limit) continue;
    const from = at(l.from), to = at(l.to); if (from < 0 || to < 0 || to >= from) continue;
    const old = found.get(l.limit.retry); found.set(l.limit.retry, { from: Math.max(from, old?.from ?? 0), to, used: run.counters.retries[l.limit.retry] ?? 0, most: l.limit.times + (run.counters.extra[l.limit.retry] ?? 0) });
  }
  return [...found.values()];
}

const walk = (e: KeyboardEvent<HTMLElement>) => {
  const by = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key]; if (!by) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button")], now = all.indexOf(document.activeElement as HTMLElement); if (now < 0) return;
  e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, now + by))]?.focus();
};
/** The whole way. A click on a step shows what it did. With more than six, the first ones that are ready stay together until the person opens them. */
export function Way({ steps, backs, at, onPick }: { steps: readonly Step[]; backs: readonly Back[]; at: string; onPick: (id: string) => void }) {
  const [whole, setWhole] = useState(false), box = useRef<HTMLDivElement>(null);
  const first = steps.findIndex(s => s.mark !== "feita"), many = steps.length > 6 && !whole ? Math.min(first < 0 ? steps.length - 2 : first - 1, steps.length - 5) : 0, piled = many > 1 ? many : 0, shown = steps.slice(piled);
  // The first time, the stage comes to the middle. After that the bar stays where the person left it, and only moves what is missing to show the whole stage.
  const settled = useRef(false);
  useEffect(() => {
    const room = box.current, on = room?.querySelector<HTMLElement>("[aria-pressed=true]"); if (!room || !on || room.scrollWidth <= room.clientWidth) return;
    // Measured on the screen: `offsetLeft` counts from the item of the list, and not from the bar.
    const r = room.getBoundingClientRect(), o = on.getBoundingClientRect(), first = !settled.current; settled.current = true;
    if (first) room.scrollLeft += o.left + o.width / 2 - (r.left + r.width / 2);
    else if (o.left < r.left) room.scrollLeft += o.left - r.left - 12;
    else if (o.right > r.right) room.scrollLeft += o.right - r.right + 12;
  }, [at, whole]);
  const count = shown.length + (piled ? 1 : 0), place = (i: number) => Math.max(0, i - piled + (piled ? 1 : 0));
  const deep = backs.filter(b => b.from >= piled).slice(0, 2);
  return <div className="ped-way" ref={box}><ol className={count > 5 ? "ped-many" : ""} style={{ "--n": count, "--deep": deep.length } as CSSProperties} aria-label="Etapas do pedido" onKeyDown={walk}>
    {piled > 0 && <li className="ped-step ped-feita"><button type="button" title={`Mostrar ${steps.slice(0, piled).map(s => s.name).join(", ")}`} onClick={() => setWhole(true)}><span className="ped-tile ped-pile"><Icon name="layers" /></span><span className="ped-name"><b>{piled} prontas</b><small>Ver todas</small></span><span className="ped-seal"><Icon name="check" />Prontas</span></button></li>}
    {shown.map(s => <li key={s.id} className={`ped-step ped-${s.mark}`} aria-current={s.mark === "agora" || s.mark === "espera" || s.mark === "falhou" ? "step" : undefined}><button type="button" aria-pressed={s.id === at} title={`${s.name}. Ver o que esta etapa fez`} onClick={() => onPick(s.id)}><span className="ped-tile"><PieceTile kind={pieceOf(s.node.kind)} size={32} /></span><span className="ped-name"><b>{s.name}</b><small>{s.small}</small></span>{s.seal && <span className="ped-seal">{s.mark === "agora" ? <Spinner /> : s.icon && <Icon name={s.icon} />}{s.seal}</span>}</button></li>)}
    {deep.map((b, i) => { const from = place(b.from), to = place(b.to), over = b.used >= b.most && b.used > 0; return <li key={i} className={`ped-back ${over ? "ped-over" : b.used ? "ped-used" : ""}`} style={{ "--to": to, "--span": from - to, "--row": i } as CSSProperties}><span>{b.used ? `Voltou ${b.used} ${b.used === 1 ? "vez" : "vezes"}${over ? ". É o limite" : `, de até ${b.most}`}` : `Se não passar, volta até ${b.most} ${b.most === 1 ? "vez" : "vezes"}`}</span></li>; })}
  </ol></div>;
}
const TONE: Record<SitKind, string> = { problema: "ped-falhou", espera: "ped-espera", anda: "ped-agora", pronto: "ped-feita", parado: "" };
/** Only the line, for a list. The name of the step is in the hint. */
export function Trace({ run, kind, named = false }: { run: RunSummary; kind: SitKind; named?: boolean }) {
  if (!run.step) return null;
  const [n, of] = run.step;
  return <span className="ped-trace" role="img" title={`${run.nodeName}, etapa ${n} de ${of}`} aria-label={`${run.nodeName}, etapa ${n} de ${of}`}><span>{Array.from({ length: of }, (_, i) => <i key={i} className={i + 1 < n ? "ped-feita" : i + 1 === n && run.startedAt ? TONE[kind] : ""} />)}</span>{named && <small>{run.nodeName}, {n} de {of}</small>}</span>;
}
