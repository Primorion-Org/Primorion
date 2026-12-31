/**
 * What makes a conversation answer soon. Each thing is small and stands alone, so that chats.ts only calls it:
 * what is known without an AI (knows.ts), when the folder really has to be opened, and where the time of an answer went.
 */
import { AI_IDS, type ProviderName } from "../catalog/ais.ts";
import type { Catalog } from "../catalog/registry.ts";
import type { RealExecutor } from "../core/runs/real-executor.ts";
import type { Run, RunService } from "../core/runs/run-service.ts";
import { activeWorkflow } from "../workflows/definition.ts";
import type { ChatAi } from "./chats.ts";
import type { Facts, Waits } from "./knows.ts";

/** Everything that the Primorion knows now, read from what it keeps. Nothing is asked to any program. */
export function knownFacts(from: Readonly<{ catalog: Catalog; runs: RunService; real: RealExecutor; talkers: () => readonly ChatAi[]; waits: (run: Run) => Waits | null }>): Facts {
  const projects = new Map(from.catalog.projects().filter(p => !p.archived).map(p => [p.id, p.name]));
  const runs = from.runs.list().filter(r => projects.has(r.projectId) && r.mode !== "simulation").slice(0, 200).map(r => {
    const working = from.runs.isWorking(r.id), done = r.state === "COMPLETED" || r.state === "CANCELLED";
    return { id: r.id, title: r.title, projectId: r.projectId, project: projects.get(r.projectId)!, waits: done ? (from.waits(r) === "apply" ? "apply" as const : null) : from.waits(r), stopped: r.stopped, reason: r.blockedReason, working, done: r.state === "COMPLETED",
      step: working ? activeWorkflow(r.snapshot.workflow).nodes.find(n => n.id === r.node)?.name ?? null : null };
  });
  const ais = from.talkers().map(a => ({ id: a.id, name: a.name, ready: a.ready, reason: a.reason, out: (AI_IDS as readonly string[]).includes(a.id) ? from.real.accounts.since(a.id as ProviderName) : null, ...(a.facts?.quota ? { quota: a.facts.quota.level } : {}) }));
  return { runs, ais, paused: from.catalog.isPaused() };
}

/** Letters of the project that go with every message when the folder is not opened: the names of the folders and the beginning of its documents. */
export const LATER = 6000;
const plainOf = (t: string) => ` ${t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}./\\_-]+/gu, " ").trim()} `;
/** Words of who asks about what is written in the project. */
const FILES = / (?:arquivos?|codigo|codigos|fonte|funcao|funcoes|classes?|componentes?|metodos?|variave(?:l|is)|linhas?|trecho|implementad[oa]s?|implementacao|como (?:esta|foi|e) feit[oa]|como funciona\w*|onde (?:fica|ficam|esta|estao|e)|em que (?:arquivo|pasta|lugar)|le(?:ia|r)|olh[ea]r?|vej[ao]|analis[ae]\w*|revis[ae]\w*|procur[ae]\w*|confir[ae]\w*|verifi\w+|inspecion\w+|estrutura|arquitetura|dependencias?|bibliotecas?|pacotes?|framework|linguagens?|tecnologias?|readme|package|rotas?|endpoints?|tabelas?|banco de dados|migrat\w+|testes?|bugs?|stack|imports?|config\w*) /;
const PATHS = /[\w-]+\.(?:[jt]sx?|mjs|cjs|json|md|py|rs|go|java|kt|cs|rb|php|html?|s?css|sql|ya?ml|toml|sh|ps1|vue|svelte|txt)\b|[\w.-]+[\\/][\w.-]+/i;
const SMALL = / (?:obrigad[oa]|valeu|ok|certo|beleza|entendi|legal|otimo|perfeito|sim|nao|oi|ola|bom dia|boa tarde|boa noite|tchau) /;
/**
 * Whether this message needs the files of the project open before the AI is asked.
 * `after`: the last answer was made with the files open, so a short message that goes on from it needs them too.
 * When this says no and the AI finds that it needs them, it asks, and the folder is opened then.
 */
export function needsFiles(said: string, after = false): boolean {
  const plain = plainOf(said);
  if (PATHS.test(said) || FILES.test(plain)) return true;
  return after && said.length <= 200 && !SMALL.test(plain) && !/^ (?:cri[ae]|mont[ae]|fac[ao]|quero|preciso) /.test(plain);
}

/** Where the time of an answer went. `open` and `first` are null when the AI does not tell when it began. */
export type Times = Readonly<{ /** Until the AI was asked: the copy of the folder and what goes to it. */ prepare: number; /** Until the program wrote its first line. */ open: number | null; /** From there to the first word of the answer. */ first: number | null; /** From the first word to the end. */ write: number | null }>;
export type Stopwatch = Readonly<{ asked: (at: number) => void; began: (at: number) => void; said: (at: number) => void; read: (end: number) => Times }>;
/** Marks the moments of one answer. When the AI is asked twice in the same answer, the first time counts as preparing. */
export function stopwatch(start: number): Stopwatch {
  let asked: number | null = null, began: number | null = null, said: number | null = null;
  const span = (from: number | null, to: number | null) => from === null || to === null ? null : Math.max(0, to - from);
  return {
    asked: at => { asked = at; began = said = null; }, began: at => { began ??= at; }, said: at => { said ??= at; },
    read: end => ({ prepare: span(start, asked ?? end)!, open: span(asked, began), first: span(began ?? asked, said), write: span(said, end) }),
  };
}
