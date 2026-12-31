/** Everything that is going on, in the corner of every screen: what it is, what it does now, for how long, where to see it and how it ended.
 * What the screen in front already shows is not said here again. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { causeOf, lower, SIGN_IN } from "../../../catalog/cause.ts";
import { api, type RunSummary, type State } from "../api.ts";
import { arrived, RELEASE } from "../operations.tsx";
import { Dialog, plural, useApp } from "../ui.tsx";
import { change, forget, isWatched, useTasks, type Back, type Task } from "./activity.ts";
import { isAway } from "./away.ts";
import { goesOn, isParked, useGoOn, waitOf } from "./common.tsx";
import { keepWish, readWish } from "./draft.ts";
import { NewRun } from "./feature.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Done, Progress, Spinner } from "./motion.tsx";
import { whyNot } from "./tools.tsx";
import "./activities.css";

type Do = Readonly<{ label: string; run: () => void; main?: boolean; /** It takes to another screen. */ goes?: boolean; say?: string; off?: boolean }>;
/** `asks`: waits for the person. `new`: only an offer. `ok` with `fades`: nothing depends on the person, so it leaves by itself. */
type Card = Readonly<{ id: string; tone: "asks" | "bad" | "going" | "new" | "ok"; title: string; text: ReactNode; /** What the reader of the screen says, once. */ say: string; at?: number | undefined; value?: number | undefined; bar?: boolean; does?: readonly (Do | false | undefined)[]; close?: (() => void) | undefined; fades?: boolean }>;
const ORDER = { asks: 0, bad: 1, going: 2, new: 3, ok: 4 } as const, OPEN = 3, FADE = 8, MARK: Partial<Record<Card["tone"], IconName>> = { asks: "alert", bad: "alert", new: "download" };
const names = (all: readonly string[]) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} e ${all.at(-1)}`;
const PLACE = "configuracoes/diagnostico";

/** Kept while the program is open in this window: what was closed, and the runs that were seen working. */
const kept = (key: string) => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } }, keep = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* only for this time */ } };
const closed = new Set(kept("primorion-atividades-vistas").split(" ").filter(Boolean)), live = new Set<string>(), ended = new Set<string>();
const shut = (id: string) => { closed.add(id); keep("primorion-atividades-vistas", [...closed].slice(-60).join(" ")); };
let downloading = false;

const length = (at: number, now: number) => { const s = Math.max(0, Math.round((now - at) / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`; };
/** Counts alone, without drawing the rest again and without being read at each second. */
function Clock({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <time aria-hidden="true">{length(at, now)}</time>;
}

type Hands = Readonly<{ go: (path: string) => void; send: (path: string, body: object, done?: string) => void; act: ReturnType<typeof useApp>["act"]; busy: boolean; again: () => void; halt: (run: RunSummary) => void; goOn: (run: RunSummary) => void; bring: (back: Back) => void }>;
function installCards(state: State, there: boolean, h: Hands): Card[] {
  const now = state.installing, see: Do = { label: "Ver no Diagnóstico", run: () => h.go(PLACE), goes: true };
  const moving = !!now && ["running", "checking"].includes(now.state);
  if (state.interrupted?.length && !moving) return [{ id: "faltou", tone: "asks", title: "Continuar a instalação?", say: "", text: `Ficou faltando: ${names(state.interrupted)}. O Primorion confere o que já está pronto e segue daí.`, does: [{ label: "Continuar", main: true, off: !!state.settings.paused, run: () => h.send("diagnostics/resume", { on: true }) }, { label: "Não precisa mais", run: () => h.send("diagnostics/resume", { on: false }) }] }];
  if (!now || there) return [];
  const id = `instalar-${now.at}`, account = now.kind === "login" || now.kind === "logout", line = now.queue.length ? ` Na fila: ${names(now.queue)}.` : "";
  const title = account ? `${now.kind === "login" ? "Entrar na conta" : "Sair da conta"}: ${now.name}` : `${{ install: "Instalar", update: "Atualizar", fix: "Resolver" }[now.kind as "install"]} o ${now.name}`;
  // The Windows, with the permission of the person, and a window that is open are not stopped from here.
  const stop = now.state === "running" && now.needs !== "windows" && !(now.needs === "window" && now.kind === "install") && { label: "Cancelar", say: `Cancelar: ${title}`, run: () => h.send("diagnostics/cancel", {}) };
  if (now.needs === "code") return [{ id, tone: "asks", title, say: "O navegador mostrou um código?", at: now.at, text: "O navegador mostrou um código? Abra a janela para colar. A página da conta abre de novo e dá um código novo: use esse.", does: [{ label: "Abrir a janela", main: true, run: () => void h.act(async () => { const open = () => api("diagnostics/install", { tool: now.tool, kind: now.kind, show: true }); await api("diagnostics/cancel", {}); await open().catch(() => new Promise(done => setTimeout(done, 3000)).then(open)); }) }, stop] }];
  if (moving) return [{ id, tone: now.needs === "window" || now.needs === "windows" ? "asks" : "going", title, at: now.at, bar: true, value: account || now.step < 2 && now.state === "running" ? undefined : (now.state === "checking" ? now.total : now.step - 1) / (now.total + 1), say: now.needs === "window" ? "Responda na janela que abriu" : now.needs === "windows" ? "O Windows pede a sua permissão" : "Em andamento",
    text: `${now.state === "checking" ? "Conferindo se ficou pronto" : now.needs === "window" ? "Responda na janela que abriu" : now.needs === "windows" ? "O Windows pede a sua permissão" : now.kind === "login" ? "Entre pelo navegador que abriu" : now.total > 1 ? `Passo ${now.step} de ${now.total}` : "Em andamento"}.${line}`, does: [see, stop] }];
  const seen = () => { shut(id); h.send("diagnostics/seen", {}); };
  if (closed.has(id)) return [];
  if (now.state === "failed") return [{ id, tone: "bad", title: now.kind === "login" ? `A conta do ${now.name} não ficou conectada` : `Não terminou: ${now.name}`, say: now.detail, text: now.detail, does: [see], close: seen }];
  if (now.restart) return [{ id, tone: "asks", title: "Reinicie o computador", say: "", text: `O ${now.name} fica pronto depois disso.${now.queue.length ? ` Na volta, o Primorion continua com: ${names(now.queue)}.` : " Na volta, abra o Primorion."}`, close: () => { shut(id); h.again(); } }];
  const lacks = !!now.key && !state.real[now.key]?.ready && now.kind !== "logout";
  return [{ id, tone: lacks ? "asks" : "ok", title: now.kind === "login" ? `Conta conectada: ${now.name}` : now.kind === "update" ? `${now.name} atualizado` : now.kind === "logout" ? `Conta desconectada: ${now.name}` : `${now.name}: pronto`, say: "", text: `${lacks ? "Falta ativar: o Primorion confere uma vez se consegue controlar esta IA." : "Pode continuar o que estava fazendo."}${line}`, fades: !lacks, close: seen,
    does: [lacks && { label: "Ativar agora", main: true, run: () => void h.act(async () => { await api("diagnostics/verify", { tool: now.key }); await api("diagnostics/seen", {}); }) }] }];
}
const STAGES = { linux: "Abrindo o Linux", computer: "Conferindo o computador e abrindo a IA", account: "Conferindo a conta", guards: "Testando se ela fica só na pasta permitida", task: "Pedindo uma tarefa pequena" } as const;
function proofCards(state: State, there: boolean, h: Hands): Card[] {
  const { proofs = [], queue = [] } = state.looking ?? {}, called = (tool: string) => RELEASE.find(([key]) => key === tool)?.[1] ?? tool;
  if (there) { for (const p of proofs) { const id = `ativar-${p.tool}-${p.at}`; if (!p.running && !closed.has(id)) shut(id); } return []; }
  return proofs.flatMap((p): Card[] => {
    const id = `ativar-${p.tool}-${p.at}`, name = called(p.tool), see: Do = { label: "Ver no Diagnóstico", run: () => h.go(PLACE), goes: true };
    if (closed.has(id)) return [];
    if (p.running) return [{ id, tone: "going", title: `Ativar o ${name}`, say: "Em andamento", at: p.at, bar: true, text: `${STAGES[p.stage]}.${p.again ? " A IA não respondeu da primeira vez, tentando de novo." : ""}${queue.length ? ` Na fila: ${names(queue.map(called))}.` : ""}`, does: [see] }];
    if (p.ok) return [{ id, tone: "ok", title: `${name} ativado`, say: "", text: "Já pode trabalhar nos seus projetos.", fades: true, close: () => { shut(id); h.again(); } }];
    const [what, todo] = p.need === "linux" ? ["O Linux do Windows não respondeu.", "Reinicie o computador e ative de novo."] : whyNot(p.failed, name);
    return [{ id, tone: "bad", title: `O ${name} ainda não foi ativado`, say: what, text: `${what} ${todo}`, does: [see], close: () => { shut(id); h.again(); } }];
  });
}
function runCards(state: State, page: string, open: string | undefined, h: Hands): Card[] {
  return state.runs.flatMap((r): Card[] => {
    const here = page === "execucoes" && open === r.id, id = `execucao-${r.id}`;
    if (r.working) { live.add(r.id); ended.delete(r.id); } else if (live.delete(r.id)) ended.add(r.id);
    if (here || isWatched(id) && !r.working && !r.waits) ended.delete(r.id);
    // Between two steps, in a request that waits at each one, nobody works: it is said in every screen until the person goes on or closes it.
    const parked = isParked(r) && r.stopped !== "interrompida", stop = `parado-${r.id}-${r.version}`;
    // The screen in front already shows it, with the same buttons.
    if (here || isWatched(id) || parked && page === "execucoes" && !open || !r.working && (parked ? closed.has(stop) : !ended.has(r.id))) return [];
    const see: Do = { label: "Abrir", say: `Abrir o pedido: ${r.title}`, goes: true, run: () => h.go(`execucoes/${r.id}`) }, close = () => { ended.delete(r.id); h.again(); };
    // Only what an AI is really doing. The state of the run alone does not prove that somebody works.
    if (r.working) return [{ id, tone: "going", title: r.title, say: "Em andamento", at: r.going?.at ?? undefined, bar: true, value: r.going?.name && r.step && r.step[0] > 1 ? (r.step[0] - 1) / r.step[1] : undefined,
      text: r.going?.queued ? "Esperando a vez: outro pedido usa esta IA agora." : r.going?.talking ? "Respondendo à sua mensagem." : `${r.going?.name ?? "Preparando"}${r.step ? `, etapa ${r.step[0]} de ${r.step[1]}` : ""}.`, does: [see, { label: "Interromper", say: `Interromper: ${r.title}`, run: () => h.halt(r) }] }];
    const waits = waitOf(r);
    if (parked) return [{ id, tone: "asks", title: r.title, say: waits![0], text: `${waits![0]}. ${goesOn(r)}`, does: [{ label: "Continuar", main: true, say: `Continuar: ${r.title}`, run: () => h.goOn(r) }, see], close: () => { shut(stop); close(); } }];
    if (r.stopped === "interrompida" || r.state === "CANCELLED") return [];
    const cause = r.waits === "attention" && ["falha", "incerta"].includes(r.stopped ?? "falha") ? causeOf(r) : null;
    if (cause) {
      const tool = cause.kind === "conta" ? SIGN_IN[cause.ai] : undefined, out = tool && state.real.ais.some(a => a.id === (cause as { ai: string }).ai && a.signedOut), entering = state.installing?.kind === "login" && ["running", "checking"].includes(state.installing.state);
      const solve: Do | false = !!tool && !state.settings.paused && (out ? !entering && { label: "Entrar na conta", main: true, say: `Entrar na conta, para o pedido: ${r.title}`, run: () => h.send("diagnostics/install", { tool, kind: "login", show: false }) } : { label: "Continuar o pedido", main: true, say: `Continuar o pedido: ${r.title}`, run: () => void h.act(async () => { await api(`runs/${r.id}/resume`, { reason: "", checkpoint: null }); await api(`runs/${r.id}/advance`, {}); }, "A IA continua.") });
      return [{ id, tone: "bad", title: r.title, say: `Parou: ${lower(cause.text)}`, text: <><b className="viv-why">Parou: {lower(cause.text)}.</b>{tool && !out && " A conta já está conectada."}</>, does: [solve, { ...see, ...(solve ? {} : { main: true }), label: solve ? "Abrir" : waits![1], say: `${solve ? "Abrir o pedido" : waits![1]}: ${r.title}` }], close }];
    }
    if (waits) return [{ id, tone: "asks", title: r.title, say: waits[0], text: `Precisa de você: ${waits[0].toLowerCase()}.`, does: [{ ...see, main: true, label: waits[1], say: `${waits[1]}: ${r.title}` }], close }];
    return [{ id, tone: "ok", title: r.title, say: "Terminou", text: r.state === "COMPLETED" ? "Terminou." : "A etapa terminou.", does: [see], fades: true, close }];
  });
}
function updateCards(state: State, page: string, open: string | undefined, h: Hands): Card[] {
  const { update } = state; if (update?.state === "downloading") downloading = true;
  if (!state.program || !update?.latest || state.settings.paused || page === "configuracoes" && open === "atualizacao") return [];
  const id = `versao-${update.latest}-${update.state}`, send = (action: string, done?: string) => h.send("updates", { action }, done);
  if (update.state === "downloading") return [{ id, tone: "going", title: `Baixar o Primorion ${update.latest}`, say: "Em andamento", bar: true, text: `${arrived(update.received)}Pode continuar usando.` }];
  // A correction does not ask for anything. “Depois” holds until the program opens again, and the version stays in the menu.
  if (update.small || update.later || sessionClosed.has(id)) return [];
  const later = () => { sessionClosed.add(id); h.again(); };
  if (update.state === "newer") return [{ id, tone: "new", title: "Nova versão do Primorion", say: "", text: `A ${update.latest} está disponível. A sua é a ${update.installed}.`, does: [{ label: "Atualizar", main: true, run: () => { downloading = true; send("download"); } }, { label: "Depois", run: later }] }];
  if (update.state === "ready") return [{ id, tone: "new", title: "Pronta para instalar", say: "", text: `A ${update.latest} já foi baixada. Você ainda usa a ${update.installed}.`, does: [{ label: "Instalar e reiniciar", main: true, run: () => send("install") }, { label: "Depois", run: () => send("later", "Certo. A versão nova é instalada quando você encerrar o Primorion.") }] }];
  return update.state === "failed" && downloading ? [{ id, tone: "bad", title: "A atualização não deu certo", say: update.reason, text: update.reason, does: [{ label: "Tentar de novo", main: true, run: () => send("check") }], close: later }] : [];
}
const sessionClosed = new Set<string>();
function taskCards(tasks: readonly Task[], state: State, page: string, open: string | undefined, h: Hands): Card[] {
  const at = `${page}/${open ?? ""}`, search = state.looking?.search;
  const mine = tasks.flatMap((t): Card[] => {
    const path = "path" in t.back ? t.back.path : "", hidden = isWatched(t.id) || t.seen || path === at || t.title === "Procurar programas" && isWatched("computador");
    if (hidden) { if (t.state !== "running" && t.id.startsWith("chamada-")) queueMicrotask(() => forget(t.id)); return []; }
    const report = t.id.startsWith("relatorio-"), request = "projectId" in t.back, look = t.title === "Procurar programas" && search?.tool ? `${search.place === "linux" ? "Olhando o Linux" : `Procurando ${search.tool}`}.` : `${t.doing}.`;
    const see: Do = { label: request ? "Voltar ao pedido" : "Ver", say: `${request ? "Voltar ao pedido" : "Ver"}: ${t.title}`, goes: !request, run: () => h.bring(t.back) }, close = () => { if (t.value === undefined) forget(t.id); else change(t.id, { seen: true }); };
    if (t.state === "running") return Date.now() < t.from ? [] : [{ id: t.id, tone: "going", title: t.title, say: "Em andamento", at: t.at, bar: true, text: look, does: [see, t.cancel && { label: "Cancelar", say: `Cancelar: ${t.title}`, run: t.cancel }] }];
    if (t.state === "failed") return [{ id: t.id, tone: "bad", title: t.title, say: t.said, text: t.said, does: [see], close }];
    const waits = request || report;
    return [{ id: t.id, tone: waits ? "asks" : "ok", title: t.title, say: t.said, text: t.said, fades: !waits, close, does: [report ? { label: "Copiar", main: true, run: () => void h.act(async () => { await navigator.clipboard.writeText(String(t.value)); change(t.id, { seen: true }); }, "Relatório copiado. Agora é só colar na conversa.") } : { ...see, main: request }] }];
  });
  // The one that the program does by itself when it opens. It leaves without a word.
  const alone = search && Date.now() - search.at > 2000 && at !== PLACE && page !== "diagnostico" && !isWatched("computador") && !tasks.some(t => t.title === "Procurar programas" && t.state === "running");
  return alone ? [...mine, { id: `busca-${search.at}`, tone: "going", title: "Procurar programas", say: "Em andamento", at: search.at, bar: true, text: search.place === "linux" ? "Olhando o Linux." : search.tool ? `Procurando ${search.tool}.` : "Olhando este computador.", does: [{ label: "Ver", say: "Ver a busca", goes: true, run: () => h.go(PLACE) }] }] : mine;
}

/** How much room there is at the right of the box in front, so that its buttons are never covered. */
function useBoxed(): "" | "roomy" | "tight" | "none" {
  const [room, setRoom] = useState<"" | "roomy" | "tight" | "none">("");
  useLayoutEffect(() => {
    const look = () => { const box = [...document.querySelectorAll(".modal-layer > dialog")].at(-1); const free = box ? innerWidth - box.getBoundingClientRect().right : 0; setRoom(!box ? "" : free >= 368 ? "roomy" : free >= 64 ? "tight" : "none"); };
    // The box of the size of the window changes with what is in it, and another one can open over it.
    const size = new ResizeObserver(look), boxes = new MutationObserver(() => { size.disconnect(); document.querySelectorAll(".modal-layer > dialog").forEach(d => size.observe(d)); look(); });
    look(); boxes.observe(document.body, { childList: true }); addEventListener("resize", look);
    return () => { size.disconnect(); boxes.disconnect(); removeEventListener("resize", look); };
  }, []);
  return room;
}

/** What the notice may never cover: where the person writes and, with nothing more to roll, every button. */
function busyPlaces(): DOMRect[] {
  const main = document.querySelector("main"), end = !main || main.scrollHeight - main.scrollTop - main.clientHeight < 3, all = (what: string) => [...document.querySelectorAll<HTMLElement>(`main ${what}`)];
  return [...all(".talk2-write"), ...all(".primary"), ...end ? all(":is(button, a, input, select, textarea)") : []].filter(e => !e.closest(".fb") && e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })).map(e => e.getBoundingClientRect()).filter(r => r.width && r.top < innerHeight && r.bottom > 0);
}
const covers = (all: readonly DOMRect[], left: number, top: number, right: number, bottom: number) => all.some(r => r.right > left && r.left < right && r.bottom > top && r.top < bottom);
type Spot = Readonly<{ top: number; most: number }>;
/** The corner is taken: beside the title of the screen, or else right above the box of writing. Nothing of the screen moves. */
function freeSpot(): Spot | null {
  const edge = innerWidth - (innerWidth <= 760 ? 16 : 24), wide = Math.min(332, innerWidth - 32), taken = busyPlaces();
  if (!covers(taken, edge - wide, innerHeight - 66, edge, innerHeight - 20)) return null;
  const head = [...document.querySelectorAll<HTMLElement>("main :is(.page-head, .inicio-top, .talk2-top)")].find(e => e.offsetHeight), at = head?.getBoundingClientRect();
  if (head && at && at.top > 40) {
    const range = document.createRange(), words = [...head.querySelectorAll<HTMLElement>("h1, h2, p, b, button, .row > *")].map(e => { range.selectNodeContents(e); const r = range.getBoundingClientRect(); return r.width ? r.right : 0; }), most = Math.min(wide, edge - Math.max(at.left, ...words) - 16), top = Math.round(at.top + (at.height - 38) / 2);
    if (most >= 150 && !covers(taken, edge - most, top, edge, top + 38)) return { top, most };
  }
  const write = [...document.querySelectorAll("main .talk2-write")].map(e => e.getBoundingClientRect()).find(r => r.height), top = Math.round((write?.top ?? 0) - 48);
  return write && top > 60 ? { top, most: wide } : null;
}

/** How many open notices leave the main button of the screen free. The others stay behind “mais N”, and with none it is one line. */
function fits(ids: readonly string[], heights: ReadonlyMap<string, number>): number {
  // The board and the changes in full screen use all their room.
  if (document.querySelector("main .fb, .review.full")) return 0;
  const right = innerWidth - 24, left = right - Math.min(332, innerWidth - 32), taken = busyPlaces();
  for (let n = Math.min(OPEN, ids.length); n > 0; n--) { const top = innerHeight - 24 - ids.slice(0, n).reduce((sum, id) => sum + (heights.get(id) ?? 108) + 10, ids.length > n ? 38 : -10); if (!covers(taken, left, top - 6, right, innerHeight)) return n; }
  return 0;
}
/** Whoever writes in the page gets its corner back. */
function useWriting(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => { const look = () => setOn(!!document.activeElement?.matches("main :is(textarea, select, input:not([type=checkbox], [type=radio], [type=file]))")), later = () => setTimeout(look); addEventListener("focusin", later); addEventListener("focusout", later); return () => { removeEventListener("focusin", later); removeEventListener("focusout", later); }; }, []);
  return on;
}

/** The question before interrupting, the same from the corner and from the Início. */
export function Halt({ run, onClose, onSent }: { run: RunSummary; onClose: () => void; /** True when it was asked, false when the program refused. */ onSent?: (ok: boolean) => void }) {
  const { act, busy } = useApp();
  return <Dialog title="Interromper este pedido?" onClose={onClose}><div className="stack"><p>“{run.title}” para agora. A etapa que não terminou é desfeita, e as anteriores ficam salvas. Dá para continuar depois.</p>
    <footer className="row end"><button className="ghost" onClick={onClose}>Voltar</button><button className="danger" disabled={busy} onClick={() => { onClose(); onSent?.(true); void act(() => api(`runs/${run.id}/stop`, {}), "Interrompendo. O que não terminou é desfeito.").then(ok => { if (!ok) onSent?.(false); }); }}>Interromper</button></footer></div></Dialog>;
}
export function Activities({ page, id }: { page: string; id: string | undefined }) {
  const { state, act, busy, go, refresh } = useApp(), tasks = useTasks(), boxed = useBoxed(), [, setTurn] = useState(0), again = () => setTurn(n => n + 1);
  const [folded, setFolded] = useState(() => kept("primorion-atividades") === "recolhidas"), [all, setAll] = useState(false), [over, setOver] = useState(false);
  const [halting, setHalting] = useState<RunSummary | null>(null), [asked, setAsked] = useState<Exclude<Back, { path: string }> | null>(null);
  const hands: Hands = { go, act, busy, again, halt: setHalting, goOn: useGoOn(), send: (path, body, done) => void act(() => api(path, body), done), bring: back => { if ("path" in back) go(back.path); else { setOver(false); setAsked(back); } } };
  const there = isWatched("computador") || page === "diagnostico" || page === "configuracoes" && ["diagnostico", "ias", "ferramentas"].includes(id ?? "");
  const cards = [...installCards(state, there, hands), ...proofCards(state, there && id !== "ferramentas", hands), ...runCards(state, page, id, hands), ...taskCards(tasks, state, page, id, hands), ...updateCards(state, page, id, hands)].map((c, i) => [c, i] as const).sort(([a, i], [b, j]) => ORDER[a.tone] - ORDER[b.tone] || i - j).map(([c]) => c);
  const install_ = state.installing;
  // Whoever is in the screen that shows it already saw how it ended.
  useEffect(() => { if (there && install_ && !["running", "checking"].includes(install_.state) && !install_.restart) void api("diagnostics/seen", {}).catch(() => {}); }, [there, install_?.state, install_?.at]);
  // What moves fast is asked again sooner, and at once when it was asked for here.
  const fast = !!state.looking?.search || !!state.looking?.proofs.some(p => p.running) || ["running", "checking"].includes(install_?.state ?? "") || state.update?.state === "downloading", waiting = tasks.filter(t => t.state === "running").length;
  useEffect(() => { if (!fast) return; const t = setInterval(() => { if (!document.hidden && !isAway()) void refresh(); }, 2000); return () => clearInterval(t); }, [fast]);
  const first = useRef(true); useEffect(() => { if (first.current) first.current = false; else void refresh(); }, [waiting, page, id]);
  // What ended well leaves by itself, except under the hand or the keyboard of the person.
  const fading = cards.filter(c => c.fades).map(c => c.id).join(" "), last = useRef(cards), box = useRef<HTMLElement>(null); last.current = cards;
  useEffect(() => { if (!fading) return; let left = FADE; const t = setInterval(() => { const e = box.current; if (document.hidden || e?.matches(":hover") || e?.contains(document.activeElement)) return; if (!--left) for (const c of last.current) if (c.fades) c.close?.(); }, 1000); return () => clearInterval(t); }, [fading, page]);
  // Said once when it begins, when it needs the person and when it ends. The time and the steps are not read.
  const told = useRef(new Map<string, string>()), [news, setNews] = useState("");
  useEffect(() => { const fresh = cards.filter(c => told.current.get(c.id) !== c.tone); told.current = new Map(cards.map(c => [c.id, c.tone])); if (fresh.length) setNews(fresh.map(c => `${c.title}. ${c.say}`).join(" ")); }, [cards.map(c => c.id + c.tone).join(" ")]);
  const where = `${page}/${id ?? ""}`, writing = useWriting(), [wanted, setWanted] = useState<string | null>(null), [room, setRoom] = useState(OPEN), [spot, setSpot] = useState<Spot | null>(null), heights = useRef(new Map<string, number>()), keys = cards.map(c => c.id).join(" "), open = boxed ? OPEN : wanted === where ? OPEN : writing ? 0 : room;
  const small = folded || boxed === "tight" && !over || !open, shown = all ? cards : cards.slice(0, open), rest = cards.length - shown.length;
  // Looked at when the screen or the list changes, once more when the screen is complete, and when the person stops rolling it.
  useLayoutEffect(() => {
    const look = () => { box.current?.querySelectorAll<HTMLElement>("li").forEach(e => heights.current.set(e.dataset.id!, e.offsetHeight)); setRoom(fits(last.current.map(c => c.id), heights.current)); setSpot(old => { const now = freeSpot(); return JSON.stringify(old) === JSON.stringify(now) ? old : now; }); };
    let t = setTimeout(look, 700); const later = () => { clearTimeout(t); t = setTimeout(look, 300); }, rolled = (e: Event) => { if ((e.target as Element).matches?.("main")) later(); };
    look(); addEventListener("resize", look); addEventListener("click", later); addEventListener("scroll", rolled, { capture: true, passive: true }); return () => { clearTimeout(t); removeEventListener("resize", look); removeEventListener("click", later); removeEventListener("scroll", rolled, { capture: true }); };
  }, [where, keys]);
  useEffect(() => setWanted(null), [where, writing]);
  useEffect(() => { if (!boxed) setOver(false); }, [boxed]);
  useEffect(() => { if (cards.length <= OPEN) setAll(false); }, [cards.length]);
  // Only for the other notices of the corner, which stay over it. No screen uses it to change its size: tests/telas/canto.spec.ts measures that.
  useLayoutEffect(() => {
    const root = document.documentElement, e = box.current; if (!e) { root.style.removeProperty("--doing"); return; }
    if (spot) { root.style.removeProperty("--doing"); return; } const look = () => root.style.setProperty("--doing", `${Math.ceil(e.getBoundingClientRect().height) + 12}px`), size = new ResizeObserver(look);
    look(); size.observe(e); return () => { size.disconnect(); root.style.removeProperty("--doing"); };
  }, [!cards.length, !!spot]);
  const fold = (on: boolean) => { if (boxed === "tight") { setOver(!on); if (!on && folded) { setFolded(false); keep("primorion-atividades", ""); } } else { setFolded(on); setWanted(on ? null : where); keep("primorion-atividades", on ? "recolhidas" : ""); } requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(on ? ".doing-more" : ".doing-top > button")?.focus()); };
  // “N trabalhando”, at the top, opens this list. With nothing here, what works is in the screen in front, or in the list of the requests.
  const show = useRef(() => {}); show.current = () => { if (!cards.length) { if (page !== "execucoes") go("execucoes"); return; } setAll(cards.length > OPEN); fold(false); };
  useEffect(() => { const open = () => show.current(); addEventListener("primorion-rodando", open); return () => removeEventListener("primorion-rodando", open); }, []);
  const going = cards.filter(c => c.tone === "going").length, asks = cards.filter(c => c.tone === "asks" || c.tone === "bad").length, sum = [asks && plural(asks, "precisa de você", "precisam de você"), going && `${going} em andamento`, !asks && !going && plural(cards.length, "aviso", "avisos")].filter(Boolean).join(", ");
  const bad = cards.filter(c => c.tone === "bad"), broke = bad.length === 1 && asks === 1 ? bad[0]! : null, line = broke && /^Parou/.test(broke.say) ? broke.say :  cards.length === 1 ? cards[0]!.title : sum, project = asked && state.projects.find(p => p.id === asked.projectId);
  return <>{!!cards.length && <section ref={box} className={`doing ${boxed ? `boxed ${boxed}` : ""} ${over ? "open" : ""} ${spot && !boxed ? "viv-aside" : ""}`} style={spot && !boxed ? { top: spot.top } : undefined} aria-label="O que está rodando">
    {small ? <button className={`doing-more ${bad.length ? "viv-broke" : asks ? "asks" : ""}`} style={spot && !boxed ? { maxWidth: spot.most } : undefined} aria-expanded={false} aria-label={`${broke && line === broke.say ? `${broke.title}, ${line}, ` : cards.length === 1 ? `${line}, ` : ""}${sum}. Mostrar`} title={`${broke ? `${broke.title}. ${broke.say}` : sum}. Clique para mostrar.`} onClick={() => fold(false)}>{asks ? <Icon name="alert" /> : going ? <Spinner /> : <Icon name={cards.some(c => c.tone === "new") ? "download" : "check"} />}<span>{line}</span></button>
      : <><ul className={all ? "all" : ""}>{shown.map(c => <li key={c.id} data-id={c.id} className={`is-${c.tone}`} aria-label={c.title}><div className="doing-top">{c.tone === "going" ? <Spinner /> : c.tone === "ok" ? <Done /> : <Icon name={MARK[c.tone]!} />}<div><b title={c.title}>{c.title}</b><p>{c.text}{c.at !== undefined && <> <Clock at={c.at} /></>}</p></div>
          {c.close ? <button aria-label={`Fechar o aviso: ${c.title}`} title="Fechar" onClick={c.close}><Icon name="close" /></button> : <button aria-label="Recolher os avisos" title="Recolher" aria-expanded onClick={() => fold(true)}><Icon name="down" /></button>}</div>
        {c.bar && <Progress {...(c.value === undefined ? {} : { value: c.value })} label={c.title} />}
        {c.does?.some(Boolean) && <div className="doing-do">{c.does.filter(d => !!d).map(d => <button key={d.label} className={d.main ? "primary" : "secondary"} disabled={busy || d.off} aria-label={d.say} onClick={d.run}>{d.label}{d.goes && <Icon name="forward" />}</button>)}</div>}</li>)}</ul>
        {(rest > 0 || all) && <button className="doing-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `mais ${rest}`}</button>}</>}</section>}
    <p className="sr" role="status">{news}</p>
    {halting && <Halt run={halting} onClose={() => setHalting(null)} />}
    {asked && project && !project.archived && <NewRun projectId={asked.projectId} moduleId={asked.moduleId} {...(asked.from ? { seed: { objective: asked.from, criteria: "" } } : {})} onClose={() => setAsked(null)} onMade={() => { for (const place of ["inicio", asked.projectId]) if (asked.from && readWish(place).trim() === asked.from.trim()) keepWish(place, ""); }} />}
  </>;
}
