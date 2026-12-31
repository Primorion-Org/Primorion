import { useSyncExternalStore } from "react";
import { called } from "./nova/activity.ts";
import type { Agent, Kind, Mcp, Project, Revision, Skill, WorkflowDraft as FlowDraft } from "../../catalog/registry.ts";
import type { ProviderName } from "../../catalog/ais.ts";
import type { ProjectContext } from "../../context/project-reader.ts";
import type { RepositoryState as GitState } from "../../integrations/git/workspace.ts";
/** `folder`: no Git of its own; absent when an older server answers. */
export type RepositoryState = GitState & Readonly<{ folder?: boolean; /** Files of credentials left out of the first commit, just made. */ left?: readonly string[]; parts?: readonly Readonly<{ id: string; folder: boolean; status: GitState["status"] | "unavailable"; dirty: boolean }>[] }>;
import type { Module, Part, PartKind } from "../../catalog/parts.ts";
import type { Advice } from "../../core/runs/module-advisor.ts";
export type { Advice, Module, Part, PartKind };
import type { Availability, StageChecks, StagePlan, StageReview, StageWork } from "../../core/runs/real-executor.ts";
import type { Update } from "../../integrations/updates/updates.ts";
import type { Checkpoint, CommentThread, Decision, OpenQuestion, Run, RunMessage, RunEvent, Stage } from "../../core/runs/run-service.ts";
import type { Scenario, TestTotals } from "../../core/runs/simulation.ts";
import type { Sound } from "../../catalog/sounds.ts";
import type { Environment, Installing, Looking } from "../../diagnostics/environment.ts";
import type { Incident } from "../../learning/incidents.ts";
import type { Rule } from "../../learning/rules.ts";
import type { Landing } from "../../core/runs/run-service.ts";
import type { Workflow, WorkflowProblem } from "../../workflows/definition.ts";

export type { Rule, Landing, CommentThread, OpenQuestion, RunMessage, StageChecks, StagePlan, StageReview, StageWork, Agent, Checkpoint, Decision, Incident, Mcp, Project, ProjectContext, Revision, Run, RunEvent, Scenario, Skill, Stage, TestTotals, Workflow, WorkflowProblem };
export type RunSummary = Omit<Run, "snapshot"> & Readonly<{
  deliver?: Run["snapshot"]["deliver"] | null; workflowName: string; workflowVersion: number; nodeName: string | null; agentId: string | null; working: boolean; /** What an AI is doing at this moment. */ going?: Readonly<{ name: string | null; at: number | null; queued: boolean; talking: boolean }> | null; tests: TestTotals | null;
  /** What it waits from the person, and [step, of how many]. */
  waits?: "start" | "resume" | "questions" | "design" | "checks" | "result" | "attention" | "apply" | null; moduleId?: string | null; step?: readonly [number, number] | null;
}>;
export type RunDetail = Readonly<{
  /** The step that waits for the person to say which AI does it. `lack`: why nobody can do it now. */ chooser?: Readonly<{ node: string; name: string; agent: string; review: boolean; /** The AIs that the agent, or the person, had asked for. */ wanted: readonly ProviderName[]; lack: string; provider: ProviderName | null }> | null;
  run: Run; stages: readonly Stage[]; events: readonly RunEvent[]; checkpoints: readonly Checkpoint[]; decisions: readonly Decision[]; fingerprint: string; working: boolean; used?: Readonly<{ tokens: number; ms: number; /** Steps whose AI did not say what it spent. */ unknown?: number }>;
  /** Waiting for the turn of the AI. */ queued?: boolean; undone?: Readonly<{ files: number; reason: string }> | null; stopped?: Run["stopped"];
  /** The step that is going on. `tokens` null: the AI did not say yet. */ current?: Readonly<{ stageId: string; name: string; provider: string | null; startedAt: number; ms: number; limitMs: number; tokens: number | null; sessions: number }> | null;
  messages?: readonly RunMessage[]; questions?: readonly OpenQuestion[]; talking?: boolean; answering?: Readonly<{ at: number; ai: string }> | null; comments?: readonly CommentThread[]; outputs: readonly Readonly<{ stageId: string; kind: string; body: any; at: number }>[];
  attempts: readonly Readonly<{ id: string; stageId: string; bindingId: string; ordinal: number; state: string; blockedReason: string | null; evidence: readonly Readonly<{ id: string; kind: string }>[] }>[];
}>;
export type Ai = Readonly<{ id: ProviderName; ready: boolean; reason: string; approved: boolean; /** Its last use came back without an account. It does not stop it: a new use is tried. */ signedOut?: boolean }>;
type Spent = Readonly<{ ms: readonly [number, number]; tokens: readonly [number, number] }>;
export type State = Readonly<{
  now: number; problems?: readonly string[]; version?: string; /** Opened by the desktop program. */ program?: boolean; /** Changes when a file of an item was opened with two clicks. */ incoming?: number; /** What is being installed, and what a restart left in the middle. */ installing?: Installing | null; interrupted?: readonly string[]; /** The search for programs and the activations of the AIs. */ looking?: Looking; update?: Update; /** The sound that waits for a page. Only without the program. */ sound?: Readonly<{ id: number; sound: Sound; at: number }> | null; real: Availability & Readonly<{ claude?: Availability; codex: Availability; gemini?: Availability; opencode?: Availability; ais: readonly Ai[] }>; scenarios: Record<Scenario, string>; settings: Record<string, string>; projects: readonly Project[]; modules: readonly Module[];
  agents: readonly Revision<"agent">[]; skills: readonly Revision<"skill">[]; mcps: readonly Revision<"mcp">[]; workflows: readonly Revision<"workflow">[]; /** Absent when an older server answers. */ drafts?: readonly FlowDraft[];
  history?: Readonly<{ runs: number; tokens: number; ms: number; costUsd: number; /** The least and the most. Absent when an older server answers. */ range?: Spent; similar?: Readonly<Partial<Record<"documentos" | "completo" | "codigo", Spent & Readonly<{ runs: number }>>>> }> | null; runs: readonly RunSummary[]; incidents: readonly Incident[]; rules?: readonly Rule[]; events: readonly RunEvent[];
}>;
export type Diagnostics = ReturnType<Environment["report"]> & Readonly<{ /** The code that this program was made of. */ made?: string }>;
export type Diff = Readonly<{ files: readonly string[]; patch: string; truncated: boolean }>;
export type Place = Readonly<{ name: string; path: string; kind: "home" | "desktop" | "documents" | "downloads" | "disk" }>;
export type Folder = Readonly<{ path: string; parent: string; whole: boolean; folders: readonly Readonly<{ name: string; path: string }>[] }>;
export type { FoundMcp } from "../../integrations/mcp/discover.ts";
export type { FlowDraft, Kind };

export class ApiError extends Error {
  readonly problems: readonly WorkflowProblem[];
  /** The whole answer: some refusals bring what the person can choose. */
  readonly data: Record<string, any> | null;
  constructor(message: string, problems: readonly WorkflowProblem[] = [], data: Record<string, any> | null = null) { super(message); this.problems = problems; this.data = data; }
}
const KEY = "primorion-acesso";
const kept = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
/** The address that the Primorion opened brings an entrance, that serves once. The key that it becomes stays in this browser until the Primorion closes. */
const entering: Promise<string> = (async () => {
  const given = document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')?.content, here = new URL(location.href), code = here.searchParams.get("entrada");
  if (given) return given;
  if (!code) return kept();
  here.searchParams.delete("entrada"); history.replaceState(null, "", here);
  try {
    const response = await fetch("/api/enter", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }), { token } = await response.json() as { token?: string };
    if (!response.ok || !token) return kept();
    try { localStorage.setItem(KEY, token); } catch { /* only for this page */ }
    return token;
  } catch { return kept(); }
})();
let token = "";
/** For an answer that stays open, which `api` does not read. */
export const pageKey = async (): Promise<string> => token ||= await entering;

/** What takes long is told in the corner, on any screen. */
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  // The same question, still without an answer, is not asked again: on a slow computer the questions would pile up and hold all the others.
  const ended = called(path, body);
  if (body === undefined && !signal && !ended) {
    const same = asked.get(path); if (same) return same as Promise<T>;
    const now = request<T>(path, body), end = () => { if (asked.get(path) === now) asked.delete(path); }; asked.set(path, now); void now.then(end, end); waits(now); return now;
  }
  // What is asked after a change must not get an answer from before it.
  try { const value = await request<T>(path, body, signal); asked.clear(); ended?.(value); return value; } catch (e) { asked.clear(); ended?.(undefined, e as Error); throw e; }
}
const asked = new Map<string, Promise<unknown>>();
/** Whether a simple question waits for more than a few seconds: the computer is busy, and the person is told instead of seeing a screen that looks dead. */
const LATE = 6000, late = new Set<object>(), hearing = new Set<() => void>();
const say = () => hearing.forEach(f => f());
function waits(question: Promise<unknown>): void {
  const mine = {}, timer = setTimeout(() => { late.add(mine); say(); }, LATE), end = () => { clearTimeout(timer); if (late.delete(mine)) say(); };
  void question.then(end, end);
}
export const useSlow = (): boolean => useSyncExternalStore(f => { hearing.add(f); return () => hearing.delete(f); }, () => late.size > 0);
/** The last state that came, with the mark that the server gave it: when nothing changed, only the hour comes. */
let had: Readonly<{ mark: string; state: State }> | null = null;
async function request<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response; const mine = path === "state" ? had : null;
  token ||= await entering;
  const ask = () => fetch(`/api/${path}`, {
      method: body === undefined ? "GET" : "POST", cache: "no-store", ...(signal ? { signal } : {}),
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), /* the person is in this page of a browser; of its own window, the program knows */ ...(path === "state" && document.hasFocus() && !window.primorionJanela ? { "X-Primorion-Frente": "1" } : {}), ...(mine ? { "X-Primorion-Tenho": mine.mark } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  try {
    response = await ask();
    // The Primorion was opened again, and another page of this browser already has the new key.
    if (response.status === 401 && kept() && kept() !== token) { token = kept(); response = await ask(); }
  } catch { throw new ApiError("O Primorion não respondeu. Confira se o servidor está aberto no terminal."); }
  if (mine && response.status === 304) return { same: Number(response.headers.get("X-Primorion-Agora")), was: mine } as T;
  const value = await response.json().catch(() => null);
  if (!response.ok || value === null) throw new ApiError(value?.error ?? `Falha na API (${response.status}).`, value?.problems, value);
  return (path === "state" ? { ...value, mark: response.headers.get("X-Primorion-Marca") } : value) as T;
}
/** The page can be newer than the server until it is restarted. */
export async function loadState(): Promise<State> {
  const answer = await api<State & { mark?: string | null; same?: number; was?: NonNullable<typeof had> }>("state");
  if (answer.same !== undefined) { const { state, mark } = answer.was!; return answer.same - state.now < 60_000 && answer.same >= state.now && !state.runs.some(r => r.working) ? state : keep(mark, { ...state, now: answer.same }); }
  const { mark, ...state } = answer;
  return keep(mark ?? "", { ...state, real: { ...state.real, codex: state.real.codex ?? { ready: false, reason: "Reinicie o Primorion.", checkedAt: null, claudeVersion: null }, ais: state.real.ais ?? [] }, modules: state.modules ?? [], projects: state.projects.map(p => ({ ...p, mainKind: p.mainKind ?? "completo", parts: p.parts ?? [] })) });
}
const keep = (mark: string, state: State): State => { had = mark ? { mark, state } : null; return state; };
