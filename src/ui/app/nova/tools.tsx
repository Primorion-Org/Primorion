import { useCallback, useEffect, useState } from "react";
import { api, type Diagnostics as Report } from "../api.ts";
import { ActivateDialog, RELEASE, type Verifiable } from "../operations.tsx";
import { dateTime, Dialog, useApp, type Tone } from "../ui.tsx";
import { begin, forget, taskOf, useTask } from "./activity.ts";
import { Done, Progress, StepLine } from "./motion.tsx";

export type Tool = Report["tools"][number];
type Kind = Tool["can"][number];

/** The report of this computer, asked again while something is moving. Only what is moving is held back, and never the whole page. */
/** What the computer answered last. Coming back to the screen shows it at once, while the new one comes. */
let lastReport: Report | null = null;
export function useReport() {
  const { state } = useApp(), paused = !!state.settings.paused;
  const [report, keep] = useState<Report | null>(lastReport), setReport = (r: Report) => { lastReport = r; keep(r); }, [error, setError] = useState(""), [doing, setDoing] = useState("");
  const load = useCallback(() => api<Report>("diagnostics").then(r => { setReport(r); setError(""); }, e => setError(e.message)), []);
  useEffect(() => { void load(); }, [paused]);
  const working = !!report?.installation && ["running", "checking"].includes(report.installation.state), searching = !!report?.checking || doing.startsWith("search");
  const moving = !!doing || !!report && (working || (!paused && (report.checking || report.checkedAt === null || !!report.verification?.running || !!report.queue.length)));
  useEffect(() => { if (!moving) return; const timer = setInterval(() => void load(), 1000); return () => clearInterval(timer); }, [moving]);
  // A search takes a while: the rest of the page goes on answering, and what went wrong is said here.
  const send = async (key: string, action: string, body: object = {}) => { setDoing(key); setError(""); try { setReport(await api<Report>(`diagnostics/${action}`, body)); return true; } catch (e) { setError((e as Error).message); return false; } finally { setDoing(""); } };
  const search = (only?: "windows" | "linux") => send(`search-${only ?? "all"}`, "check", { linux: only !== "windows", ...(only ? { only } : {}) });
  return { report, error, doing, moving, working, searching, paused, send, search };
}
export type Reporter = ReturnType<typeof useReport>;
export const onWindows = (report: Report) => report.platform.startsWith("win32");
export const systemName = (system: string, windows: boolean) => system === "Linux" && windows ? "Linux (WSL)" : system;
export const ACCOUNT: Readonly<Record<string, string>> = { claude: "da Anthropic", codex: "do ChatGPT", agy: "do Google" };

type Next = Readonly<{ kind: Kind | "linux" | "look" | "activate"; label: string }>;
/** The one thing to do next with a tool. On Windows there are two places, so the button always says which. */
export function nextStep(t: Tool, report: Report): Next | null {
  if (t.state === "checking") return null;
  const can = (kind: Kind) => t.can.includes(kind), place = t.group === "agent" && onWindows(report) ? ` no ${t.home}` : "", last = t.key ? report.verifications[t.key] : undefined;
  if (t.lack === "closed") return { kind: "look", label: "Procurar no Linux" };
  if (t.state === "missing" && t.command === "WindowsSandbox" && can("install")) return { kind: "install", label: "Ativar" };
  // The Linux is already on its way: what is asked for now waits for it.
  const coming = report.installation?.tool === "wsl" && ["running", "checking"].includes(report.installation.state);
  if (t.state === "missing") return can("install") ? t.needsLinux && !coming ? { kind: "linux", label: report.halfLinux ? "Terminar o Linux" : "Instalar o Linux" } : { kind: "install", label: `Instalar${place}` } : null;
  if (can("fix")) return { kind: "fix", label: "Resolver" };
  const signedOut = t.test && t.test.at >= (last?.ended ?? 0) ? !t.test.ok && /conta/.test(t.test.detail) : last?.need === "login";
  if (signedOut && can("login")) return { kind: "login", label: "Entrar na conta" };
  if ((t.state === "old" || t.latest || last?.need === "update" && !t.released?.ready) && can("update")) return { kind: "update", label: `Atualizar${place}` };
  if (t.released && (!t.released.ready || t.released.changed)) return { kind: "activate", label: t.released.ready ? `Conferir de novo${place}` : `Ativar${place}` };
  return null;
}
/** The account was looked at and is there. Whoever has it can also leave it. */
export const signedIn = (t: Tool, report: Report) => t.can.includes("logout") && t.state !== "missing" && nextStep(t, report)?.kind !== "login" && (t.test ? t.test.ok : !!t.released?.ready);
export function standing(t: Tool, report: Report): readonly [string, Tone] {
  const next = nextStep(t, report);
  if (t.state === "checking") return ["Procurando", "idle"];
  if (t.lack) return t.lack === "closed" ? ["Linux fechado", "idle"] : ["Falta no Linux", "warn"];
  if (t.state === "missing") return t.test?.ok ? ["Funcionando", "ok"] : t.group === "essential" ? ["Falta instalar", "bad"] : t.command === "WindowsSandbox" ? ["Desativado", "idle"] : [t.group === "agent" ? "Não instalada" : "Não instalado", "idle"];
  if (t.state === "old") return ["Antiga demais", "bad"];
  if (next?.kind === "login" || t.test?.ok === false && /sem conta conectada/i.test(t.test.detail)) return ["Falta entrar na conta", "warn"];
  if (t.test?.ok === false) return ["Precisa de atenção", "warn"];
  if (t.latest) return t.latest.security ? ["Atualização de segurança", "warn"] : ["Há versão nova", "info"];
  if (t.released) return t.released.ready ? t.released.changed ? ["Mudou de versão", "warn"] : ["Ativada", "ok"] : ["Falta ativar", "info"];
  return ["Pronto", "ok"];
}

/** What is about to run, before anything opens. */
export function InstallDialog({ tool, kind, onClose, onStart }: { tool: Tool; kind: Kind; onClose: () => void; onStart: (show: boolean) => void }) {
  const [show, setShow] = useState(false), asks = tool.command === "wsl" && kind === "install" && !!tool.version;
  const login = tool.install.filter(s => / login$/.test(s.command)), linux = tool.command === "wsl", sandbox = tool.command === "WindowsSandbox", restart = tool.restart && kind === "install" && !tool.version;
  const name = linux ? "Linux" : tool.name, title = { install: sandbox ? "Ativar o Windows Sandbox" : `Instalar o ${name}`, update: `Atualizar o ${name}`, login: `Entrar na conta ${ACCOUNT[tool.command] ?? `do ${name}`}`, logout: `Sair da conta ${ACCOUNT[tool.command] ?? `do ${name}`}`, fix: `Resolver o ${name}` }[kind];
  const steps = kind === "login" ? login : kind === "fix" ? tool.fix : kind === "update" ? [{ where: "", command: tool.updateCommand ?? "" }] : tool.install;
  const lines = linux && restart ? ["O Windows pede a sua permissão.", "O Primorion instala o Linux oficial da Microsoft, com o Ubuntu. Leva alguns minutos.", "Você reinicia o computador.", "Na volta, o Ubuntu pede para criar um nome e uma senha. Anote a senha: ela é pedida ao instalar programas nele."]
    : sandbox ? ["O Windows pede a sua permissão.", "O Primorion liga o Sandbox, que já vem no seu Windows.", "Você reinicia o computador."] : steps.map(s => ("note" in s && s.note) || title);
  return <Dialog title={title} onClose={onClose}><div className="stack">
    {tool.lack === "elsewhere" && kind === "install" && <p>{tool.name} já está no Windows, mas o Primorion usa pelo Linux. Lá dá para impedir que a IA leia o resto do computador. O que você já tem no Windows continua igual.</p>}
    {sandbox && <p>É opcional. O Primorion ainda não roda nada nele. Precisa que a virtualização esteja ligada no computador.</p>}
    <p>O que vai acontecer:</p>
    <ol className="step-lines">{lines.map((text, i) => <StepLine key={i} state="next"><span>{text}</span></StepLine>)}</ol>
    <p className="notice info">{asks ? "Uma janela abre para você criar o nome e a senha do Linux. O Primorion não vê nem guarda o que você digita nela." : login.length > 0 && kind === "install" ? "Acontece aqui dentro, sem abrir janela. No fim, o seu navegador abre para você entrar na conta." : "Acontece aqui dentro, sem abrir janela. Você pode sair desta tela enquanto isso."}{restart && " Salve o que estiver aberto: no fim, será preciso reiniciar o computador."}</p>
    {!asks && <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Mostrar o terminal enquanto acontece</label>}
    <details><summary>Detalhes técnicos</summary><div className="stack">{steps.map((s, i) => <code key={i} className="shell-line">{s.command}</code>)}</div></details>
    <footer className="row end"><button className="ghost" onClick={onClose}>Voltar</button><button className="primary" onClick={() => onStart(show || asks)}>{{ install: sandbox ? "Ativar" : "Instalar", update: "Atualizar", login: "Entrar", logout: "Sair", fix: "Resolver" }[kind]}</button></footer></div></Dialog>;
}
/** Leaving an account. It holds for the person too, and not only for the Primorion, so it is said before. */
function LeaveAccount({ tool: t, onClose, onLeave }: { tool: Tool; onClose: () => void; onLeave: () => void }) {
  return <Dialog title={`Desconectar o ${t.name}?`} onClose={onClose}><div className="stack"><p>O Primorion deixa de usar esta IA até você entrar na conta de novo.</p><p>{t.command === "claude" ? "Vale também para você: se usa o Claude Code no terminal deste computador, ele vai pedir a conta de novo." : `Vale só para o ${t.name} do Linux deste computador. O que você usa em outros lugares continua conectado.`}</p>
    <footer className="row end"><button className="ghost" onClick={onClose}>Voltar</button><button className="danger" onClick={onLeave}>Desconectar</button></footer></div></Dialog>;
}
/** What to send to whoever helps: what happened in this computer, without names, e-mails or keys. The person reads it before sending. */
export function CopyReport({ tool }: { tool: Verifiable }) {
  // Changing the screen does not lose it: the corner says when it is ready.
  const id = `relatorio-${tool}`, task = useTask<string>(id), [copied, setCopied] = useState(false), text = task?.state === "failed" ? task.said : task?.state === "done" ? task.value ?? "" : "", now = task?.state === "running" ? "working" : task?.state === "failed" ? "failed" : copied ? "copied" : "";
  const copy = (it: string) => navigator.clipboard.writeText(it).then(() => setCopied(true), () => setCopied(false));
  const make = async () => { setCopied(false); await begin({ id, title: `Relatório do ${RELEASE.find(([key]) => key === tool)?.[1] ?? "Primorion"}`, doing: "Juntando o que aconteceu neste computador", done: "Pronto para copiar.", back: { path: "configuracoes/diagnostico" } }, async signal => (await api<{ text: string }>("diagnostics/report", { tool }, signal)).text); const made = taskOf(id); if (made?.state === "done") await copy(made.value as string); };
  // Once seen, it leaves with the screen: the next one is made again.
  useEffect(() => () => { const t = taskOf(id); if (t && t.state !== "running") forget(id); }, [id]);
  return <div className="report"><div className="row"><button className="secondary" disabled={now === "working"} onClick={() => void make()} title="Junta o que o Primorion viu desta IA. Não leva nomes, e-mail nem chave.">{now === "working" ? "Juntando…" : "Copiar relatório"}</button><small role="status" className={now === "failed" ? "t-bad" : "muted"}>{now === "working" ? "Abre a IA algumas vezes. Pode levar uns três minutos, e você pode sair desta tela." : now === "copied" ? "Copiado. Agora é só colar na conversa." : now === "failed" ? text : text ? "Está pronto aqui embaixo." : "Mostra o que aconteceu, sem nomes, e-mail nem chave."}</small></div>
    {text && now !== "failed" && <><pre className="output" tabIndex={0} aria-label="Relatório">{text}</pre>{now !== "copied" && <div className="row"><button className="secondary" onClick={() => void copy(text)}>Copiar</button></div>}</>}</div>;
}
export function InstallWork({ work, r }: { work: NonNullable<Report["installation"]>; r: Reporter }) {
  const key = r.report?.tools.find(t => t.command === work.tool)?.key;
  const again = (show = true) => void r.send(work.tool, "cancel").then(() => new Promise(done => setTimeout(done, 700))).then(() => r.send(work.tool, "install", { tool: work.tool, kind: work.kind, show }));
  // The program opens the browser. On a busy computer it takes long, or the page was closed before the person saw it.
  const signing = work.kind === "login" && work.state === "running" && !work.shown, since = Date.now() - work.at;
  const watch = !work.shown && <button className="secondary" disabled={!!r.doing} title="Começa de novo em uma janela, para você ver cada linha" onClick={() => again()}>Ver no terminal</button>;
  const going = work.state === "running" || work.state === "checking", at = work.state === "checking" ? work.steps.length : work.step - 1;
  if (work.state === "done") return <div className="kit-work ok" role="status"><div className="step-line"><Done /><div><b>{work.restart ? "Agora reinicie o computador" : work.kind === "login" ? "Conta conectada" : work.kind === "logout" ? "Conta desconectada" : work.kind === "update" ? "Atualizado" : work.kind === "fix" ? "Resolvido" : "Instalado"}</b>{work.restart ? <small>Salve o que estiver aberto antes. Na volta, abra o Primorion: ele confere sozinho o que falta.</small> : work.detail && <small>{work.detail}</small>}</div></div></div>;
  if (work.state === "failed") return <div className="kit-work bad" role="alert"><div><b>{work.detail === "Cancelado." ? "Cancelado" : "Não deu certo desta vez"}</b>{work.detail !== "Cancelado." && <p>{work.detail}</p>}</div>{work.detail !== "Cancelado." && <><div className="row">{watch}</div>{key && <CopyReport tool={key} />}</>}</div>;
  return <div className="kit-work" role="status"><div className="row"><b>{work.state === "checking" ? "Conferindo se ficou pronto…" : work.kind === "login" ? signing && since < 4000 ? "Abrindo o navegador…" : "Entre na conta pelo navegador que abriu" : `Passo ${work.step} de ${work.steps.length}`}</b><small>{going && work.state === "running" ? work.shown ? "Acompanhe na janela que abriu" : "Você pode sair desta tela." : ""}</small></div>
    {work.code && <p className="notice warn"><span><b>O navegador mostrou um código?</b> Clique em “Ver no terminal” para colar. A página da conta abre de novo e dá um código novo: use esse.</span></p>}{work.state === "running" && !work.stops && <small>Quem está fazendo este passo é o Windows, com a sua permissão. Daqui não dá para cancelar.</small>}
    <Progress value={(at + .5) / (work.steps.length + 1)} label={`Andamento: ${work.name}`} />
    <ol className="step-lines">{work.steps.map((s, i) => <StepLine key={i} state={i < at ? "done" : i === at ? "now" : "next"}><span>{s.note ?? { install: `Instalar o ${work.name}`, update: `Atualizar o ${work.name}`, login: "Entrar na sua conta", logout: "Sair da conta", fix: "Resolver" }[work.kind]}</span></StepLine>)}<StepLine state={work.state === "checking" ? "now" : "next"}><span>Conferir se ficou pronto</span></StepLine></ol>{work.state === "running" && <div className="row">{work.stops && (work.kind !== "install" || !work.shown) ? <button className="secondary" disabled={!!r.doing} onClick={() => void r.send(work.tool, "cancel")}>Cancelar</button> : null}{signing && since > 15_000 && <><button className="secondary" disabled={!!r.doing} title="Cancela esta tentativa e abre a página da conta mais uma vez" onClick={() => again(false)}>Abrir a página de novo</button><small className="muted">Não abriu nada no navegador?</small></>}{watch}</div>}</div>;
}
/** Why an AI was not turned on, for who does not program: what it means and what to do. The words of the checks stay under "Detalhes técnicos". */
const CAUSES: readonly (readonly [RegExp, (name: string) => string, string])[] = [
  [/isolamento não iniciou/, () => "A proteção que separa a IA dos seus arquivos não ligou.", "Reinicie o computador e ative de novo. Se repetir, clique em “Copiar relatório”: ele mostra o motivo."],
  [/de uma versão antiga do programa/, n => `A conta do ${n} precisa entrar de novo.`, "O programa do Google mudou o jeito de guardar a conta. Clique em “Entrar na conta” e o seu navegador abre."],
  [/abriu e não respondeu/, n => `O programa do ${n} abriu e não respondeu.`, "Confira a internet e ative de novo. Se repetir, clique em “Copiar relatório”: ele mostra onde parou."],
  [/não respondeu com os modelos|O Google não respondeu/, n => `O serviço do ${n} não respondeu.`, "Quase sempre é a internet ou o serviço fora do ar por um momento. Confira a sua internet, espere alguns minutos e ative de novo."],
  [/saiu da lista gratuita/, n => `A IA gratuita que o Primorion usa no ${n} não é mais oferecida.`, "Atualize o Primorion. Se ele já está na última versão, conte para nós em Ajuda."],
  [/ login|na conta|conectado à sua conta/, n => `Falta entrar na sua conta do ${n}.`, "Clique em “Entrar na conta”: o seu navegador abre. Quando terminar, a ativação continua sozinha."],
  [/Faltam -|Faltam /, n => `O ${n} deste computador está desatualizado.`, "Atualize e ative de novo."],
  [/sem internet/, () => "O computador está sem internet.", "Conecte e ative de novo."],
  [/Conseguiu /, n => `O ${n} passou de um limite de segurança no teste.`, "O teste usa só arquivos inventados, nada seu foi tocado. Por isso ele fica bloqueado. Atualize-o pelo Diagnóstico e ative de novo."],
  [/Interromper|continuou rodando|encerramento/, n => `O ${n} não parou quando pedimos.`, "Feche outros programas pesados e ative de novo."],
  [/Git /, () => "O Git não está pronto neste computador.", "Instale pelo Diagnóstico e ative de novo."],
  [/instalado: |Não respondeu/, n => `O ${n} não abriu.`, "Instale de novo pelo Diagnóstico e depois ative."],
];
export function whyNot(lines: readonly string[], name: string): readonly [what: string, todo: string] {
  const failed = lines.filter(l => /^\s*FALHA/.test(l)).join(" "), cause = CAUSES.find(([said]) => said.test(failed));
  return cause ? [cause[1](name), cause[2]] : ["Um dos testes de segurança não terminou como devia.", "Ative de novo. Se repetir, copie os detalhes e conte para nós em Ajuda."];
}
type Verification = NonNullable<Report["verification"]>;
const since = (from: number) => { const s = Math.max(0, Math.round((Date.now() - from) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
/** The activation as it goes: the steps, the time, and at the end what came out of it and what to do. */
export function ActivationWork({ work, windows = true }: { work: Verification; windows?: boolean }) {
  const { state, go } = useApp(), name = RELEASE.find(([key]) => key === work.tool)?.[1] ?? "";
  // Asked for before there was an AI: the next step is there, and not here.
  const waiting = state.real.ready && !location.hash.startsWith("#/comecar") ? state.runs.find(r => r.waits === "start" && r.mode === "real") : undefined;
  const technical = <details><summary>Detalhes técnicos</summary><pre className="output">{work.lines.join("\n") || "Ainda não há nada."}</pre>{!work.running && <button className="link" onClick={() => void navigator.clipboard?.writeText(work.lines.join("\n"))}>Copiar os detalhes</button>}</details>;
  if (!work.running) {
    const [what, todo] = work.ok ? ["", ""] : work.need === "linux" ? ["O Linux do Windows não respondeu.", "Clique em “Procurar no Linux”. Se ele não abrir, reinicie o computador e ative de novo."] : whyNot(work.lines, name);
    return <div className={`kit-work ${work.ok ? "ok" : "bad"}`} role={work.ok ? "status" : "alert"}><div className="step-line">{work.ok && <Done />}<div><b>{work.ok ? `${name} ativado` : `O ${name} ainda não foi ativado`}</b>{work.ok ? <small>{waiting ? `“${waiting.title}” espera para começar.` : "Já pode trabalhar nos seus projetos."}</small> : <><p>{what}</p><p><b>O que fazer:</b> {todo}</p></>}</div>{work.ok && waiting && <button className="primary" onClick={() => go(`execucoes/${waiting.id}`)}>Abrir o pedido que espera</button>}</div>{!work.ok && <><CopyReport tool={work.tool} />{technical}</>}</div>;
  }
  const steps = ([["linux", "Abrir o Linux"], ["computer", "Conferir o computador e abrir a IA"], ["account", work.tool === "opencode" ? "Falar com o modelo gratuito" : "Conferir a sua conta"], ["guards", "Testar se ela fica só na pasta permitida"], ["task", "Pedir uma tarefa pequena"]] as const).filter(([id]) => !(id === "linux" && (work.tool === "claude" || !windows)) && !(id === "task" && work.tool === "claude"));
  const at = steps.findIndex(([id]) => id === work.stage), slow = Date.now() - work.at > 480_000;
  return <div className="kit-work" role="status"><div className="row"><b>Ativando o {name}</b><small>Há {since(work.at)}. Você pode sair desta tela.</small></div><Progress value={(at + .5) / steps.length} label={`Ativando o ${name}`} />
    <ol className="step-lines">{steps.map(([id, text], i) => <StepLine key={id} state={i < at ? "done" : i === at ? "now" : "next"}><span>{text}</span></StepLine>)}</ol>
    {work.again && <small>A IA não respondeu da primeira vez. Isso é comum logo depois de o Linux abrir. O Primorion está tentando mais uma vez.</small>}{work.stage === "linux" && Date.now() - work.at > 25_000 && <small>O Linux está abrindo. Em computador com pouca memória livre isso pode levar alguns minutos. Fechar programas que você não usa ajuda.</small>}{slow && <small>Está demorando mais que o comum. Pode esperar: se ela não responder, o Primorion para sozinho e diz o que houve.</small>}{technical}</div>;
}

/** Runs the next step of a tool: the window for the commands, or the activation. */
export function useSteps(r: Reporter) {
  const [asking, setAsking] = useState<Readonly<{ tool: Tool; kind: Kind }> | null>(null), [leaving, setLeaving] = useState<Tool | null>(null), [activating, setActivating] = useState<Verifiable | null>(null);
  const run = (t: Tool) => { const next = nextStep(t, r.report!), linux = r.report?.tools.find(x => x.command === "wsl"); if (!next) return; if (next.kind === "activate") setActivating(t.key); else if (next.kind === "look") void r.search("linux"); else if (next.kind === "linux") { if (linux) setAsking({ tool: linux, kind: "install" }); } else if (next.kind === "login") void r.send(t.command, "install", { tool: t.command, kind: "login" }); else setAsking({ tool: t, kind: next.kind }); };
  const dialogs = <>{asking && <InstallDialog {...asking} onClose={() => setAsking(null)} onStart={show => { const { tool, kind } = asking; setAsking(null); void r.send(tool.command, "install", { tool: tool.command, kind, show }); }} />}{leaving && <LeaveAccount tool={leaving} onClose={() => setLeaving(null)} onLeave={() => { const t = leaving; setLeaving(null); void r.send(t.command, "install", { tool: t.command, kind: "logout" }); }} />}
    {activating && r.report && <ActivateDialog tool={activating} platform={r.report.platform} onClose={() => setActivating(null)} onStart={() => { const tool = activating; setActivating(null); void r.send(tool, "verify", { tool }); }} />}</>;
  return { run, dialogs, setActivating, leave: setLeaving };
}

/** Where the search is, side by side, or when the last one was. */
export function SearchWork({ r }: { r: Reporter }) {
  const search = r.report!.search, windows = onWindows(r.report!), here = windows ? "Windows" : "Este computador", at = search?.place === "linux" ? 1 : 0;
  return <div className="search-work" role="status"><Progress label="Procurando neste computador" /><ol className="step-lines"><StepLine state={at ? "done" : "now"}><span>{here}{!at && search?.tool ? `: procurando ${search.tool}` : ""}</span></StepLine>{windows && <StepLine state={at ? "now" : "next"}><span>{at ? "Linux: abrindo e olhando o que há nele. Na primeira vez pode levar um minuto." : "Linux"}</span></StepLine>}</ol></div>;
}
export const lastSearch = (report: Report) => { const { windowsAt, wsl } = report, windows = onWindows(report); return [windowsAt && `${windows ? "Windows" : "Última busca"}: ${dateTime(windowsAt)}`, windows && wsl.state !== "none" && (wsl.at ? `Linux: ${dateTime(wsl.at)}` : "Linux: ainda não olhei")].filter(Boolean).join(" · "); };
