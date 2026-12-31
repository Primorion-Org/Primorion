import type { ReactNode } from "react";
import { api, type Project, type RunSummary, type State } from "../api.ts";
import { duration, initials, useApp } from "../ui.tsx";
import { causeOf, lower } from "../../../catalog/cause.ts";
import { useImage } from "./images.ts";
import "./common.css";

/** What a run asks of the person: the reason to read, and the button that takes there. */
const WAITS = {
  start: ["Começar o pedido", "Abrir"], resume: ["Parado, esperando você continuar", "Continuar"],
  questions: ["Responder pergunta", "Responder"], design: ["Aprovar o design", "Ver o design"], checks: ["Autorizar os testes", "Ver os testes"],
  result: ["Aprovar o resultado", "Ver o resultado"], apply: ["Trazer o resultado para o projeto", "Trazer"], attention: ["Resolver um problema", "Ver o problema"],
} as const;
/** Stopped by the person, or as it was told to: nothing went wrong. */
const CALM: Readonly<Record<string, readonly [string, string]>> = { interrompida: ["Você interrompeu", "Continuar"], negada: ["Você negou", "Abrir"], limite: ["Chegou ao limite", "Ver o limite"], incerta: ["Conferir o que aconteceu", "Conferir"] };
export const waitOf = (run: RunSummary): readonly [string, string] | null => run.waits ? (run.waits === "attention" && CALM[run.stopped ?? ""]) || WAITS[run.waits] : null;
/** One step ended and the person asked to be waited at each one: nobody works, and the click goes on. */
export const isParked = (run: RunSummary) => run.waits === "resume";
/** What the click does, always said beside it. */
export const goesOn = (run: RunSummary) => run.mode === "real" ? "Continuar faz as IAs seguirem, com a sua cota." : "Continuar segue a simulação, sem gastar nada.";
export const doing = (run: RunSummary) => `${run.nodeName ?? "Preparando"}${run.step ? `, etapa ${run.step[0]} de ${run.step[1]}` : ""}`;
export const ago = (state: State, at: number) => { const ms = state.now - at; return ms < 60_000 ? "agora" : `há ${duration(ms)}`; };

/** The same project keeps the same colour on every screen and after a restart. */
export const tint = (project: Pick<Project, "id">) => `t${[...project.id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % 6}`;
const letters = (name: string) => initials(name.replace(/ (d[aeo]s?|e) /gi, " "));
/** The image of the project, or its letters in its colour. The only place that draws it. `image`: one that is still being chosen. */
export function Mark({ project, size = "", image }: { project: Pick<Project, "id" | "name">; size?: "big" | "mid" | ""; image?: string | null }) {
  const own = useImage(project.id), shown = image === undefined ? own : image;
  return shown ? <span className={`mark projeto-image ${size}`} aria-hidden="true"><img src={shown} alt="" /></span> : <span className={`mark ${tint(project)} ${size}`} aria-hidden="true">{letters(project.name)}</span>;
}

/** How the requests of a project went, counted from what happened. A simulation is not work, so it stays out. */
export function outcome(state: State, projectId: string): readonly Readonly<{ tone: "ok" | "warn" | "bad" | "idle"; text: string }>[] {
  const runs = state.runs.filter(r => r.projectId === projectId && r.mode !== "simulation"), many = (n: number, one: string, more: string, tone: "ok" | "warn" | "bad") => n ? [{ tone, text: `${n} ${n === 1 ? one : more}` }] : [];
  const failed = runs.filter(r => r.waits === "attention" && ["falha", "incerta"].includes(r.stopped ?? "falha")).length;
  return [...many(runs.filter(r => r.state === "COMPLETED").length, "pronto", "prontos", "ok"), ...many(runs.filter(r => waitOf(r)).length - failed, "espera você", "esperam você", "warn"), ...many(failed, "com problema", "com problema", "bad")];
}
export type Tag = "bad" | "warn" | "info" | "ok" | "idle";
const TAGS: Readonly<Record<NonNullable<RunSummary["waits"]>, string>> = { start: "Pedido ainda não começou", resume: "Parado, esperando você continuar", questions: "Uma pergunta espera você", design: "Desenho pronto para aprovar", checks: "Testes esperam a sua autorização", result: "Resultado pronto para aprovar", apply: "Falta trazer para a pasta", attention: "Deu problema" };
const broke = (r: RunSummary) => r.waits === "attention" && ["falha", "incerta"].includes(r.stopped ?? "falha");
export type Standing = Readonly<{ tone: Tag; /** The situation. */ tag: string; /** Of which request, and what else there is. */ about: string; /** The one to act on: what waits, or what works. */ run: RunSummary | undefined; button: string; last: RunSummary | undefined }>;
/** How a project is, in words, and the next step. What broke comes first, then what waits, then what works. */
export function standingOf(state: State, runs: readonly RunSummary[]): Standing {
  const rank = (r: RunSummary) => broke(r) ? 0 : r.waits === "start" ? 2 : 1, waiting = runs.filter(waitOf).sort((a, b) => rank(a) - rank(b)), working = runs.filter(r => r.working), last = runs[0], first = waiting[0];
  const more = [waiting.length > 1 && `mais ${waiting.length - 1} ${waiting.length === 2 ? "espera" : "esperam"} você`, first && working[0] && `uma IA trabalha em “${working[0].title}”`].filter(Boolean).join(", e ");
  if (first) return { tone: broke(first) ? "bad" : "warn", tag: first.waits === "attention" && !broke(first) ? waitOf(first)![0] : TAGS[first.waits!], about: `${first.title}${broke(first) && causeOf(first) ? `: ${lower(causeOf(first)!.text)}` : ""}${more ? `. E ${more}` : ""}`, run: first, button: waitOf(first)![1], last };
  if (working[0]) return { tone: "info", tag: "Uma IA trabalha agora", about: `${working[0].title}. ${doing(working[0])}${working.length > 1 ? `. E mais ${working.length - 1}` : ""}`, run: working[0], button: "Acompanhar", last };
  return last ? { tone: "ok", tag: "Em dia", about: `${last.title}, ${ago(state, last.finishedAt ?? last.startedAt ?? last.createdAt)}`, run: undefined, button: "Abrir", last } : { tone: "idle", tag: "Ainda sem pedidos", about: "Diga o que fazer primeiro nele.", run: undefined, button: "Abrir", last };
}
/** The requests of each project, once for the whole screen. */
export const runsBy = (state: State): ReadonlyMap<string, readonly RunSummary[]> => Map.groupBy(state.runs, r => r.projectId);
export const Tagged = ({ tone, children }: { tone: Tag; children: ReactNode }) => <span className={`projetos-tag projetos-${tone}`}>{children}</span>;
/** From the one that worked last. The archived ones stay out. */
export function recentProjects(state: State): readonly Project[] {
  const at = new Map<string, number>();
  for (const r of state.runs) at.set(r.projectId, Math.max(at.get(r.projectId) ?? 0, r.finishedAt ?? r.startedAt ?? r.createdAt));
  return state.projects.filter(p => !p.archived).sort((a, b) => (at.get(b.id) ?? 0) - (at.get(a.id) ?? 0));
}
/** Where a request is: one dash for each step. Half of it says only “this step”, and never how much of it is done. */
export function StepDashes({ run }: { run: RunSummary }) {
  const [at, of] = run.step ?? [0, 0], over = run.state === "COMPLETED"; if (!of) return null;
  const now = run.waits === "attention" && ["falha", "incerta"].includes(run.stopped ?? "falha") ? "etapas-bad" : run.working ? "etapas-now" : waitOf(run) ? "etapas-wait" : "", said = over ? "Todas as etapas terminaram" : `${run.nodeName ?? "Etapa"}, ${at} de ${of}`;
  return <span className="etapas-dashes" role="img" aria-label={said} title={said}>{Array.from({ length: of }, (_, i) => <i key={i} className={over || i + 1 < at ? "etapas-done" : i + 1 === at ? now : ""} />)}</span>;
}
/** Goes on from where it stopped. What still lacks is solved in the page of the request. */
export function useGoOn(): (run: RunSummary) => void {
  const { state, act, go } = useApp();
  return run => { if (run.mode === "real" && (!state.real.ready || state.settings.paused)) go(`execucoes/${run.id}`); else void act(() => api(`runs/${run.id}/advance`, {}), `${run.title}: continua.`); };
}
