/** What this window asked for and still waits: it goes on when the person closes the box or changes the screen, and the answer stays here until it is seen. */
import { useEffect, useSyncExternalStore } from "react";

/** Where the person goes to see it: a screen, or the request that was left in the middle. */
export type Back = Readonly<{ path: string }> | Readonly<{ projectId: string; moduleId: string | null; /** The text that opened the box. */ from: string }>;
export type Task<T = unknown> = Readonly<{
  id: string; title: string; doing: string; at: number; state: "running" | "done" | "failed"; back: Back;
  /** The last good answer. Asking again keeps it until the next one arrives. */ value?: T | undefined; /** How it ended, in words. */ said: string;
  /** The person already saw how it ended. */ seen: boolean; /** Already used by the screen that asked. */ given?: boolean; /** Only appears after this moment, so that what is quick does not blink. */ from: number;
  cancel?: (() => void) | undefined;
}>;
type Ask = Readonly<{ id: string; title: string; doing: string; done: string; back: Back }>;

let tasks: readonly Task[] = [];
const listeners = new Set<() => void>(), watching = new Map<string, number>(), aborts = new Map<string, AbortController>();
const tell = (next: readonly Task[]) => { tasks = next; listeners.forEach(l => l()); };
const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const taskOf = (id: string) => tasks.find(t => t.id === id);
export const change = (id: string, patch: Partial<Task>) => { if (taskOf(id)) tell(tasks.map(t => t.id === id ? { ...t, ...patch } : t)); };
/** Gives up what is going on, and forgets the answer. */
export function forget(id: string): void { const going = aborts.get(id); aborts.delete(id); going?.abort(); if (taskOf(id)) tell(tasks.filter(t => t.id !== id)); }
/** Gives up only this time. What had already been answered stays. */
export function cancel(id: string): void {
  const t = taskOf(id), going = aborts.get(id); aborts.delete(id); going?.abort();
  if (t?.state === "running") { if (t.value === undefined) tell(tasks.filter(x => x.id !== id)); else change(id, { state: "done", seen: true, cancel: undefined }); }
}
export async function begin<T>({ done, ...ask }: Ask, work: (signal: AbortSignal) => Promise<T>): Promise<void> {
  aborts.get(ask.id)?.abort();
  const mine = new AbortController(), before = taskOf(ask.id)?.value; aborts.set(ask.id, mine);
  tell([...tasks.filter(t => t.id !== ask.id), { ...ask, at: Date.now(), from: 0, state: "running", said: "", seen: false, value: before, cancel: () => cancel(ask.id) }]);
  const end = (patch: Partial<Task>) => { if (aborts.get(ask.id) !== mine) return; aborts.delete(ask.id); change(ask.id, { ...patch, cancel: undefined, given: false, seen: watching.has(ask.id) }); };
  try { const value = await work(mine.signal); end({ state: "done", value, said: done }); } catch (e) { end({ state: "failed", said: e instanceof Error ? e.message : "Não deu certo desta vez." }); }
}
export const useTasks = () => useSyncExternalStore(listen, () => tasks);
/** This screen shows it: the corner does not say the same thing. */
export const isWatched = (id: string) => watching.has(id);
export function useWatch(id: string): void {
  useEffect(() => {
    if (!id) return;
    watching.set(id, (watching.get(id) ?? 0) + 1); if (taskOf(id)?.state !== "running") change(id, { seen: true }); tell([...tasks]);
    return () => { const n = watching.get(id)! - 1; if (n) watching.set(id, n); else watching.delete(id); tell([...tasks]); };
  }, [id]);
}
/** `from`: only the answer of the request that began with this text. */
export function useTask<T>(id: string, from?: string): Task<T> | undefined { const all = useTasks(); useWatch(id); return all.find(t => t.id === id && (from === undefined || !("from" in t.back) || t.back.from === from)) as Task<T> | undefined; }

/** The help of a request, and where its code should stay. The two leave when the request is made or written again. */
export const helpId = (projectId: string, moduleId: string | null) => `ajuda-${projectId}-${moduleId || ""}`;
export const placeId = (projectId: string) => `lugar-${projectId}`;
export const dropHelp = (projectId: string, moduleId: string | null) => { forget(helpId(projectId, moduleId)); forget(placeId(projectId)); };

/** What the program answers slowly, asked by any screen. `said` gives the words of the end; without it, it only leaves. */
type Slow = readonly [path: RegExp, title: (body: any, id: string) => string, doing: string, to: string, said?: (value: any, body: any) => string];
const list = (all: readonly string[]) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} e ${all.at(-1)}`;
const SLOW: readonly Slow[] = [
  [/^diagnostics\/check$/, () => "Procurar programas", "Olhando este computador", "configuracoes/diagnostico", v => { const ais = (v.tools as { group: string; state: string; name: string }[]).filter(t => t.group === "agent" && ["ok", "old"].includes(t.state)).map(t => t.name); return ais.length ? `Achei: ${list(ais)}.` : "Não achei nenhuma IA neste computador."; }],
  [/^diagnostics\/updates$/, () => "Procurar versões novas", "Perguntando na internet", "configuracoes/ferramentas", v => { const n = (v.tools as { latest: unknown }[]).filter(t => t.latest).length; return n ? `${n} ${n === 1 ? "programa tem" : "programas têm"} versão nova.` : "Os seus programas estão em dia."; }],
  [/^diagnostics\/test$/, () => "Testar um programa", "Abrindo e conferindo se responde", "configuracoes/diagnostico"],
  [/^updates$/, b => b?.action === "check" ? "Atualização do Primorion" : "", "Procurando uma versão nova", "configuracoes/atualizacao"],
  [/^backup$/, b => b ? "Restaurar o backup" : "Criar o backup", "Lendo e conferindo os dados", "configuracoes/backup", (v, b) => b ? `Pronto: ${v.added} ${v.added === 1 ? "item novo" : "itens novos"} e ${v.updated} ${v.updated === 1 ? "atualizado" : "atualizados"}.` : ""],
  [/^mcps\/(?:connect|test)\/([\w-]+)$/, () => "Conectar o MCP", "Abrindo e conferindo se responde", "mcps", v => v.result?.ok ? `${v.name}: abriu e respondeu.` : `${v.name}: não conectou.`],
  [/^projects\/[\w-]+\/repository$/, b => b ? "Preparar o Git do projeto" : "", "Guardando a primeira versão", "projetos"],
  [/^runs\/(R-\d+)\/apply$/, () => "Trazer o resultado", "Copiando para a pasta do projeto", "execucoes"],
];
let calls = 0;
/** Told of every question to the program. Only the slow ones get a place in the corner. */
export function called(path: string, body: unknown): ((value: any, error?: Error) => void) | null {
  const found = SLOW.find(([p]) => p.test(path)), id = found?.[0].exec(path)?.[1] ?? "", title = found?.[1](body, id);
  if (!found || !title) return null;
  const [, , doing, to, said] = found, mcp = path.startsWith("mcps/"), key = mcp ? `mcp-${id}` : `chamada-${path}-${++calls}`, from = Date.now() + 1200;
  tell([...tasks.filter(t => t.id !== key), { id: key, title, doing, at: Date.now(), from, state: "running", said: "", seen: false, back: { path: mcp ? `mcps/conectar-${id}` : to === "execucoes" ? `${to}/${id}` : to } }]);
  setTimeout(() => tell([...tasks]), 1250);
  return (value, error) => {
    let words = "";
    try { words = error ? error.message : said?.(value, body) ?? ""; } catch { /* an answer of another version only leaves */ }
    // What was quick, what the screen itself told, and an error that the notice of the corner already tells, leave without a word.
    if (Date.now() < from || !words || isWatched(key) || error && !/^(diagnostics|mcps)\//.test(path)) forget(key); else change(key, { state: error ? "failed" : "done", said: words });
  };
}
