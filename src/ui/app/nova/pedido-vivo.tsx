/** A request that lives where it was asked for: what it does now, what it needs, and the buttons that solve it there.
 * It has no rule of its own: each button calls the same route, with the same confirmation, as the screen of the request. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { causeOf, lower, SIGN_IN } from "../../../catalog/cause.ts";
import { isFinalApproval } from "../../../workflows/definition.ts";
import { api, type Diff, type Landing, type OpenQuestion, type RunDetail, type RunSummary, type State } from "../api.ts";
import { Changes } from "../changes.tsx";
import { readPatch, type PatchFile } from "../patch.ts";
import { withoutAi } from "../runs.tsx";
import { clockTime, Dialog, duration, Go, isLive, plural, PROVIDER, ReasonDialog, useApp } from "../ui.tsx";
import { Halt } from "./activities.tsx";
import { Act, Acts, SignIn } from "./chat-acts.tsx";
import { waitOf } from "./common.tsx";
import { StageAi } from "./contas.tsx";
import { Watched } from "./home-side.tsx";
import { One } from "./conversa/perguntas.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Skeleton, Spinner } from "./motion.tsx";
import "./pedido-vivo.css";

type Command = (action: string, body: object, done?: string) => Promise<boolean>;
export type Live = Readonly<{ id: string; summary: RunSummary | undefined; detail: RunDetail | null; command: Command }>;
type Tone = "going" | "asks" | "bad" | "ok" | "calm";
/** The answers being written. With them outside, the box of writing of the conversation answers too. */
export type Answering = Readonly<{ values: readonly string[]; set: (values: readonly string[]) => void }>;
export const LET_AI = "Decida você e registre a escolha.";

/** Asks for a request only when it changed, or at each new state while an AI works on it. */
export function useLive(ids: readonly string[]): ReadonlyMap<string, Live> {
  const { state, act } = useApp(), [details, setDetails] = useState<ReadonlyMap<string, RunDetail>>(new Map()), asked = useRef(new Map<string, string>()), [failed, setFailed] = useState(0);
  // A slow computer may miss one: it is asked again, and not only when the request changes.
  useEffect(() => { if (!failed) return; const t = setTimeout(() => setFailed(0), 3000); return () => clearTimeout(t); }, [failed]);
  const signs = ids.map(id => { const r = state.runs.find(x => x.id === id); return r ? `${id} ${r.version} ${r.working} ${r.working ? state.now : 0}` : ""; }).filter(Boolean), keep = (d: RunDetail) => setDetails(old => new Map(old).set(d.run.id, d));
  useEffect(() => { for (const sign of signs) { const id = sign.split(" ")[0]!; if (asked.current.get(id) === sign) continue; asked.current.set(id, sign); void api<RunDetail>(`runs/${id}`).then(d => { if (asked.current.get(id) === sign) keep(d); }, () => { if (asked.current.get(id) === sign) { asked.current.delete(id); setFailed(n => n + 1); } }); } }, [signs.join("|"), !failed]);
  return new Map(ids.map(id => [id, { id, summary: state.runs.find(r => r.id === id), detail: details.get(id) ?? null, command: (action, body, done) => act(async () => keep(await api<RunDetail>(`runs/${id}/${action}`, body)), done) } satisfies Live]));
}

const STEPS = ["agent", "gate", "review", "approval"];
type Step = Readonly<{ id: string; name: string; state: "done" | "now" | "wait" | "bad" | "todo" }>;
const isBroken = (r: RunSummary) => r.waits === "attention" && ["falha", "incerta"].includes(r.stopped ?? "falha");
function stepsOf({ detail }: Live, r: RunSummary): readonly Step[] {
  if (!detail) return r.step ? Array.from({ length: r.step[1] }, (_, i): Step => ({ id: String(i), name: i + 1 === r.step![0] ? r.nodeName ?? "" : "", state: i + 1 < r.step![0] ? "done" : i + 1 > r.step![0] ? "todo" : isBroken(r) ? "bad" : r.working ? "now" : "wait" })) : [];
  const nodes = detail.run.snapshot.workflow.nodes.filter(n => STEPS.includes(n.kind) && (n.kind !== "approval" || detail.run.requireApproval)), at = isLive(r) ? nodes.findIndex(n => n.id === r.node) : -1;
  return nodes.map((n, i): Step => ({ id: n.id, name: n.name, state: i === at && r.state !== "PENDING" ? isBroken(r) ? "bad" : r.working ? "now" : "wait" : at >= 0 && i > at || r.state === "PENDING" ? "todo" : r.state === "COMPLETED" || detail.stages.some(s => s.nodeId === n.id && s.state === "SUCCEEDED") ? "done" : "todo" }));
}
/** What the AI does in this step, for who never saw how a program is made. */
function doingOf({ detail }: Live, r: RunSummary): string {
  if (r.going?.queued) return "Esperando a vez: outro pedido usa esta IA agora.";
  if (r.going?.talking) return "A IA está respondendo à sua mensagem no pedido.";
  const now = detail?.current, node = detail?.run.snapshot.workflow.nodes.find(n => n.id === (r.node ?? "")), agent = detail?.run.snapshot.agents.find(a => a.id === node?.agentId), who = now?.provider ? PROVIDER[now.provider] ?? "A IA" : "A IA";
  if (!node) return "Preparando uma cópia da pasta do projeto.";
  return node.kind === "gate" ? "Rodando os testes no seu computador, na cópia." : node.kind === "review" ? `${who} está conferindo o que foi feito.` : agent?.design ? `${who} está desenhando as telas, para você aprovar antes.` : agent?.permissions.write === "deny" ? `${who} está lendo o projeto e montando o plano.` : `${who} está escrevendo na cópia do projeto.`;
}
const CALM_WORDS: Readonly<Record<string, string>> = { interrompida: "Você interrompeu", negada: "Você negou", limite: "Chegou ao limite que você definiu" };
/** The situation in one line. */
export function situationOf(r: RunSummary): Readonly<{ tone: Tone; words: string }> {
  const cause = causeOf(r), step = r.nodeName && r.step ? `${r.nodeName}, etapa ${r.step[0]} de ${r.step[1]}` : r.nodeName ?? "Preparando";
  if (r.working) return { tone: "going", words: r.going?.queued ? "Na fila" : step };
  if (isBroken(r)) return { tone: "bad", words: `Parou: ${cause ? lower(cause.text) : "algo não deu certo"}` };
  if (r.state === "CANCELLED") return { tone: "calm", words: "Cancelado" };
  if (r.waits === "apply") return { tone: "asks", words: "Aprovado. Falta trazer para o projeto" };
  if (r.state === "COMPLETED") return { tone: "ok", words: "Pronto" };
  if (r.waits === "start") return { tone: "calm", words: "Guardado, ainda não começou" };
  if (r.waits === "attention") return { tone: "asks", words: CALM_WORDS[r.stopped ?? ""] ?? "Esperando você" };
  return { tone: "asks", words: { questions: "Esperando a sua resposta", design: "Esperando você aprovar o design", checks: "Esperando você autorizar os testes", result: "Esperando você aprovar o resultado", resume: "Parado, esperando você continuar" }[r.waits as string] ?? waitOf(r)?.[0] ?? step };
}
/** Why the conversation calls the person to the card, when it is out of sight. */
export function callOf(live: Live): string { const r = live.summary; return !r || r.working || !r.waits || ["start", "apply"].includes(r.waits) ? "" : isBroken(r) ? "O pedido parou" : r.waits === "questions" ? "O pedido espera a sua resposta" : "O pedido espera você"; }

function Clock({ at }: { at: number }) { const [now, setNow] = useState(Date.now); useEffect(() => { const t = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000); return () => clearInterval(t); }, []); const s = Math.max(0, Math.round((now - at) / 1000)); return <time aria-hidden="true">{s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : duration(s * 1000)}</time>; }
const SIGN: Readonly<Record<Tone, IconName>> = { going: "play", asks: "alert", bad: "alert", ok: "check", calm: "stop" };
const held = (state: State) => state.settings.paused ? "Tudo está parado. Clique antes em “Voltar a trabalhar”, no alto da tela." : "";

/** The block of the request: where it is, for how long, and what the AI does now. */
export function LiveBlock({ live, quiet = false, note }: { live: Live; /** The card right below already says the situation, with its colour and its sign. */ quiet?: boolean; note?: string | undefined }) {
  const { state, busy } = useApp(), { summary: r, detail, command } = live, [stopping, setStopping] = useState(false), [halting, setHalting] = useState(false);
  useEffect(() => { if (!r?.working) setHalting(false); }, [r?.working]);
  if (!r) return <p className="muted">Este pedido não está mais aqui.</p>;
  const now = situationOf(r), steps = stepsOf(live, r), done = steps.filter(s => s.state === "done").length, needs = r.mode === "real" ? withoutAi(state) : null, off = held(state);
  const mute = quiet && !r.working && r.waits !== "start" && r.state !== "CANCELLED";
  return <section className={`viv-block ${mute ? "" : `is-${now.tone}`}`} aria-label={`Andamento do pedido ${r.id}`}>
    {!mute && <p className="viv-now">{r.working ? <Spinner /> : <Icon name={SIGN[now.tone]} />}<b>{halting ? "Parando. Falta a IA parar de verdade" : now.words}</b>{r.working && r.going?.at && !halting && <Clock at={r.going.at} />}</p>}
    <p className="viv-title" title={r.title}>“{r.title}”</p>
    {steps.length > 0 && r.state !== "CANCELLED" && <div className="viv-bar" role="img" aria-label={`${plural(done, "etapa pronta", "etapas prontas")} de ${steps.length}: ${steps.map(s => s.name).filter(Boolean).join(", ")}`}>{steps.map(s => <i key={s.id} className={`is-${s.state}`} title={s.name} />)}</div>}
    <p className="viv-doing">{r.working ? <>{doingOf(live, r)} Você pode sair daqui: ele continua.</> : note && r.waits === "start" ? note : r.waits === "start" ? "Comece quando quiser." : [r.startedAt && `Começou às ${clockTime(r.startedAt).slice(0, 5)}`, (detail?.used?.ms ?? 0) >= 1000 && `${duration(detail!.used!.ms)} de trabalho`].filter(Boolean).join(", ") + (r.startedAt ? "." : "")}</p>
    {r.waits === "start" && needs && <p className="notice warn">{needs.what} Depois disso, volte aqui e comece.</p>}{r.waits === "start" && off && <p className="notice warn">{off}</p>}
    <div className="row">{r.waits === "start" && (needs ? <Go kind="primary" to={needs.to}>{needs.label}</Go> : <button type="button" className="primary" disabled={busy || !!off} onClick={() => void command("advance", {}, "As IAs começaram.")}>Começar o pedido</button>)}
      {/* When there is a card for it, the way to its screen is there. */ (r.working || r.waits === "start" || r.state === "CANCELLED") && <Go to={`execucoes/${r.id}`}>Abrir o pedido</Go>}{r.working && <button type="button" className="secondary" disabled={halting} onClick={() => setStopping(true)}><Icon name="stop" />Parar</button>}</div>
    {stopping && <Halt run={r} onSent={ok => setHalting(ok)} onClose={() => setStopping(false)} />}
  </section>;
}

const PICTURE = /\.(png|jpe?g|webp|gif)$/i, MARKS = { new: "novo", edited: "mudou", deleted: "apagado" } as const;
/** What is being approved, in sight: what the AI says that it made, the pictures and the files. The whole of it opens over the conversation. */
function InSight({ detail, command }: { detail: RunDetail; command: Command }) {
  const { run, comments = [] } = detail, [files, setFiles] = useState<readonly PatchFile[] | string | null>(null), [pictures, setPictures] = useState<readonly (readonly [string, string])[]>([]), [open, setOpen] = useState(false), said = detail.outputs.findLast(o => ["work", "design"].includes(o.kind) && typeof o.body?.resumo === "string")?.body.resumo as string | undefined;
  useEffect(() => { let on = true; setPictures([]); if (!run.workspace) { setFiles([]); return; } void api<Diff>(`runs/${run.id}/diff`).then(async d => { const all = readPatch(d.files, d.patch); if (!on) return; setFiles(all); const seen = await Promise.all(all.filter(f => PICTURE.test(f.path) && f.status !== "deleted").slice(0, 3).map(f => api<{ image?: string | null }>(`runs/${run.id}/file`, { path: f.path }).then(t => t.image ? [[f.path, t.image] as const] : [], () => []))); if (on) setPictures(seen.flat()); }, e => { if (on) setFiles((e as Error).message); }); return () => { on = false; }; }, [run.id, run.candidate]);
  const reviewable = run.mode === "real" && isLive(run) && !detail.working && !run.uncertain && !!run.candidate && run.candidate !== run.baseCommit;
  return <div className="viv-sight">{said && <p className="viv-said" data-copy>{said}</p>}
    {files === null ? <Skeleton rows={2} label="Abrindo o que mudou" /> : typeof files === "string" ? <p className="notice bad" role="alert">{files}</p> : files.length > 0 && <>
      {pictures.length > 0 && <div className="viv-pictures">{pictures.map(([path, src]) => <button key={path} type="button" title={`Ver ${path}`} onClick={() => setOpen(true)}><img src={src} alt={path.split("/").pop()} /></button>)}</div>}
      <ul className="viv-files" aria-label="Arquivos que mudaram">{files.slice(0, 6).map(f => <li key={f.path}><code title={f.path}>{f.path}</code><small>{MARKS[f.status]}</small></li>)}{files.length > 6 && <li><small>e mais {files.length - 6}</small></li>}</ul>
      <button type="button" className="secondary" onClick={() => setOpen(true)}><Icon name="eye" />Ver tudo o que mudou</button></>}
    {open && <Dialog wide title={`O que mudou em ${run.id}`} onClose={() => setOpen(false)}><Changes run={run} tick={detail.stages.length} reviewing={{ comments, can: reviewable, send: (action, body, done) => command(action, body, done) }} /></Dialog>}</div>;
}

/** The questions that hold the request. One is answered with a click; more, together. The box of the conversation also answers. */
function Answers({ questions, busy, answering, send }: { questions: readonly OpenQuestion[]; busy: boolean; answering: Answering; send: (answers: readonly string[]) => void }) {
  const one = questions.length === 1, { values, set } = answering, whole = questions.every((_, i) => values[i]?.trim()), next = questions.findIndex((_, i) => !values[i]?.trim());
  return <div className="talk2-asks viv-asks">{questions.map((q, i) => { const mine = values[i] ?? "", options = [...q.opcoes.slice(0, 6), LET_AI]; return <One key={i} title={<>{!one && `${i + 1}. `}{q.pergunta}</>} reason={q.motivo} options={options} value={mine} alone={one} off={busy} here={!one && next === i} label={o => o === LET_AI ? "Decida você" : o} onPick={v => one ? send([v]) : set(questions.map((_, k) => k === i ? v : values[k] ?? ""))}>
      {!one && mine && !options.includes(mine) && <p className="viv-mine">Sua resposta: “{mine}” <button type="button" className="ref" onClick={() => set(questions.map((_, k) => k === i ? "" : values[k] ?? ""))}>Trocar</button></p>}</One>; })}
    <div className="row">{!one && <button type="button" className="primary" disabled={busy || !whole} onClick={() => send(questions.map((_, i) => values[i]!))}>Responder e continuar</button>}<small>{one ? "Clique em uma resposta. A IA continua logo depois." : whole ? "Tudo respondido. Confira e envie." : "Escolha uma em cada pergunta."}</small></div></div>;
}

/** What needs the person now, with what solves it. Null while an AI works or when nothing is needed. */
export function LiveCard({ live, answering, box }: { live: Live; answering?: Answering | undefined; /** The conversation has a box of writing that answers too. */ box?: boolean }) {
  const { state, busy } = useApp(), { summary: r, detail, command } = live, [own, setOwn] = useState<readonly string[]>([]), [dialog, setDialog] = useState<"approve" | "reject" | "finish" | "apply" | "refresh" | "applied" | "not-applied" | null>(null), [landing, setLanding] = useState<Landing | null>(null), /** Between the two calls that continue it. */ [moving, setMoving] = useState(false);
  const run = detail?.run, awaiting = run?.state === "AWAITING_APPROVAL", node = run?.snapshot.workflow.nodes.find(n => n.id === run.node), forChecks = awaiting && node?.kind === "gate";
  const forDesign = awaiting && !forChecks && !!run.snapshot.agents.find(a => a.id === detail!.stages.findLast(s => s.kind === "agent")?.agentId)?.design, last = awaiting && !forChecks && !forDesign && isFinalApproval(run.snapshot.workflow, run.node), brings = run?.mode === "real" && (last || run.state === "COMPLETED");
  useEffect(() => { if (!brings) { setLanding(null); return; } let on = true; api<Landing>(`runs/${run!.id}/landing`).then(l => { if (on) setLanding(l); }, () => {}); return () => { on = false; }; }, [brings, run?.version, dialog === null]);
  if (!r || moving || r.working || r.waits === "start" || r.state === "CANCELLED") return null;
  const now = situationOf(r), frame = (title: string, body: ReactNode) => <section className={`viv-card is-${now.tone}`} data-viv={r.id} tabIndex={-1} aria-label={`Pedido ${r.id}: ${title}`}><Icon name={SIGN[now.tone]} /><div><h3>{title}</h3><small className="viv-of">Pedido {r.id}, “{r.title}”</small>{body}</div></section>;
  if (!detail || !run || detail.run.version !== r.version && detail.run.state !== r.state) return frame(now.words, <Skeleton rows={2} label="Abrindo o pedido" />);
  const off = held(state), needs = run.mode === "real" && isLive(run) ? withoutAi(state) : null, cannot = busy || !!off || !!needs, questions = detail.questions ?? [], drafts = (detail.comments ?? []).filter(t => t.state === "draft").length, cause = causeOf(run), broken = isBroken(r);
  const goOn = () => { setMoving(true); void command("resume", { reason: "", checkpoint: null }).then(ok => ok && command("advance", {}, "A IA continua.")).finally(() => setMoving(false)); };
  const nodeName = (id: string | null) => run.snapshot.workflow.nodes.find(n => n.id === id)?.name ?? "esta etapa", blocked = <>{off && <p className="notice warn">{off}</p>}{!off && needs && <div className="notice warn talk2-problem"><p>{needs.what}</p><div className="row"><Go to={needs.to}>{needs.label}</Go></div></div>}</>;
  const more = <div className="row"><Go to={`execucoes/${r.id}`}>Abrir o pedido</Go></div>;
  const clash = landing?.conflicts ?? [], refusal = landing?.refusal ?? "", ready = !!landing?.kind && !clash.length && !refusal && landing.files > 0;
  const bringing = <p>{landing?.files === 1 ? "Um arquivo muda" : `${landing?.files ?? 0} arquivos mudam`} no seu projeto{landing?.kind === "git" ? ", no ramo em que você está. Nada é enviado para a internet." : ", inclusive o que foi apagado."} {((run.snapshot.parts ?? []).length ? run.snapshot.parts!.filter(p => p.write).map(p => p.path) : [run.snapshot.rootPath ?? ""]).filter(Boolean).map((p, i) => <span key={p}>{i ? " " : ""}<code>{p}</code></span>)}</p>;
  const collision = (clash.length > 0 || !!refusal) && <div className="notice warn talk2-problem"><p><b>{refusal ? "Ainda não dá para trazer para o projeto." : clash.length === 1 ? "Um arquivo mudou no projeto depois que este pedido começou." : `${clash.length} arquivos mudaram no projeto depois que este pedido começou.`}</b> {refusal || "Trazer por cima apagaria o que você mudou, então o Primorion não faz isso."}</p>
    {clash.length > 0 && <><ul className="viv-files">{clash.slice(0, 6).map(c => <li key={`${c.folder} ${c.path}`}><code>{c.path}</code></li>)}</ul><div className="row"><button type="button" className="secondary" disabled={cannot} onClick={() => setDialog("refresh")}>Pedir para a IA juntar os dois</button></div></>}</div>;
  const others = state.real.ais.some(a => a.ready && a.id !== detail.chooser?.provider), other = detail.chooser && (detail.chooser.lack ? <StageAi key={detail.chooser.node} detail={detail} busy={busy} command={command} /> : others && !state.settings.paused && <details className="viv-other"><summary>Passar para outra IA</summary><StageAi key={detail.chooser.node} detail={detail} busy={busy} command={command} /></details>);
  const boxes = <>
    {(dialog === "approve" || dialog === "reject") && <ReasonDialog title={forChecks ? (dialog === "approve" ? "Autorizar as verificações desta versão?" : "Não autorizar as verificações?") : dialog === "approve" ? `Aprovar ${run.id}?` : `Negar ${run.id}?`} label={dialog === "approve" ? "Comentário" : "Motivo da decisão"} optional={dialog === "approve"} confirm={forChecks ? (dialog === "approve" ? "Autorizar" : "Não autorizar") : dialog === "approve" ? "Aprovar" : "Negar"} danger={dialog === "reject"}
      body={dialog === "approve" ? (forChecks ? "Vale só para esta versão do código. Se o agente corrigir algo, você decide de novo." : last ? "Vale para o resultado que está na tela. Ele continua na cópia até você mandar trazer para o projeto." : "Vale só para o que está na tela.") : "O motivo vai para a IA. O pedido para, e você decide se a IA tenta de novo."} onClose={() => setDialog(null)}
      onConfirm={reason => command("decide", { decision: dialog === "approve" ? "approved" : "rejected", reason, fingerprint: detail.fingerprint }, "Decisão registrada.").then(async ok => { if (ok && dialog === "approve" && (forChecks || forDesign)) await command("advance", {}); return ok; })} />}
    {dialog === "finish" && <ReasonDialog optional title="Aprovar e trazer para o projeto?" label="Comentário" confirm="Aprovar e trazer" body={bringing} onClose={() => setDialog(null)} onConfirm={reason => command("finish", { fingerprint: detail.fingerprint, reason }, "Aprovado. O resultado já está no projeto.")} />}
    {dialog === "refresh" && <ReasonDialog optional title="Pedir para a IA juntar os dois?" label="O que preservar" confirm="Pedir" body="A IA recebe o projeto como ele está agora e refaz o encaixe. Os testes, a revisão e a sua aprovação acontecem de novo. Usa a sua cota." onClose={() => setDialog(null)} onConfirm={reason => command("refresh", { reason: reason || "O projeto mudou durante o pedido." }, "A IA está juntando o resultado com o projeto de agora.")} />}
    {dialog === "apply" && <Dialog title="Trazer para o projeto?" onClose={() => setDialog(null)}><div className="stack">{bringing}<footer className="row end"><button className="ghost" onClick={() => setDialog(null)}>Voltar</button><button className="primary" disabled={busy} onClick={() => void command("apply", { fingerprint: detail.fingerprint }, "O resultado já está no projeto.").then(ok => { if (ok) setDialog(null); })}>Trazer</button></footer></div></Dialog>}
    {(dialog === "applied" || dialog === "not-applied") && <ReasonDialog title={dialog === "applied" ? "Confirmar que o efeito foi aplicado?" : "Confirmar que nada foi aplicado?"} label="Evidência conferida" confirm="Registrar"
      body={dialog === "applied" ? (run.mode === "real" ? "O que está na pasta do pedido vira um commit na branch dele." : "A etapa não será repetida.") : (run.mode === "real" ? "O que ficou sem commit na pasta do pedido será apagado, e a etapa poderá ser refeita." : "A etapa poderá ser refeita quando você autorizar a retomada.")} onClose={() => setDialog(null)} onConfirm={evidence => command("reconcile", { finding: dialog, evidence }, "Reconciliação registrada.")} />}</>;
  if (questions.length) { const mine = answering ?? { values: own, set: setOwn }; return frame(questions.length === 1 ? "A IA precisa de uma resposta para continuar" : `A IA precisa de ${questions.length} respostas para continuar`, <>{blocked}<Answers questions={questions} busy={cannot} answering={mine} send={answers => void command("answers", { answers, round: questions[0]!.round }, "Respostas enviadas. A IA continua.").then(ok => { if (ok) mine.set([]); })} />{box && <small>Se preferir, escreva a sua resposta na caixa embaixo.</small>}{more}</>); }
  if (run.uncertain) return frame("O pedido parou, e é preciso conferir", <><p>O Primorion não sabe se “{nodeName(run.resumeNode ?? run.node)}” alterou algo. Olhe a pasta e diga o que encontrou.</p>{run.workspace && <code className="viv-path" data-copy>{run.workspace}</code>}<Acts><Act label="Nada foi aplicado" does="A etapa pode ser refeita." disabled={busy} onClick={() => setDialog("not-applied")} /><Act label="Foi aplicado" does="O que está na pasta vale, e a etapa não se repete." disabled={busy} onClick={() => setDialog("applied")} /></Acts>{more}{boxes}</>);
  if (awaiting) return frame(forChecks ? "Posso rodar os testes?" : forDesign ? "O design está pronto. Você aprova?" : "O resultado está pronto. Você aprova?", <>
    {forChecks ? <><p>Estes comandos rodam no seu computador, com o seu acesso e com internet, inclusive o código que a IA acabou de escrever. Confira antes o que mudou.</p><pre className="viv-commands">{run.snapshot.checks?.map(c => c.replace(/harness:documentos$/, "conferência de documentos").replace(/harness:credenciais$/, "conferência de senhas e chaves")).join("\n")}</pre></> : <p>{run.mode !== "real" ? "Isto é uma simulação: nenhum arquivo mudou." : forDesign ? "Depois da sua aprovação, a IA programa seguindo estas telas." : "Está na cópia. Nada mudou no seu projeto ainda."}</p>}
    {run.mode === "real" && <InSight detail={detail} command={command} />}{drafts > 0 && <p className="notice warn"><b>Você tem comentários não enviados.</b> Envie ou apague antes de aprovar, em “Ver tudo o que mudou”.</p>}{last && collision}
    <Acts>{last && ready && <Act main label="Aprovar e trazer" does="Aprova e copia o resultado para o seu projeto." disabled={busy || drafts > 0} onClick={() => setDialog("finish")} />}
      <Act main={!(last && ready)} label={forChecks ? "Autorizar" : last && landing?.kind ? "Só aprovar" : "Aprovar"} does={forChecks ? run.pace === "fim" ? "Vale para estes comandos, neste pedido. Se algum mudar, pergunto de novo." : "Roda estes comandos, só nesta versão." : last && landing?.kind ? "O resultado fica na cópia até você mandar trazer." : "Vale só para o que está na tela."} disabled={busy || drafts > 0} onClick={() => setDialog("approve")} />
      <Act label={forChecks ? "Não autorizar" : "Negar"} does="Você diz o motivo, e ele vai para a IA." disabled={busy} onClick={() => setDialog("reject")} /></Acts>{more}{boxes}</>);
  if (run.state === "BLOCKED") {
    const tool = broken && cause?.kind === "conta" ? SIGN_IN[cause.ai] : undefined, stopped = detail.events.findLast(e => e.kind === "BLOQUEIO")?.at ?? 0;
    // The title already has the first sentence of the reason.
    const why = run.blockedReason ?? "", from = broken && cause ? why.indexOf(cause.text) : -1, rest = from < 0 ? why : why.slice(from + cause!.text.length).replace(/^[.\s]+/, "");
    return frame(broken ? `O pedido parou: ${cause ? lower(cause.text) : "algo não deu certo"}` : now.words, <><p>{tool ? `Parou em “${nodeName(run.resumeNode ?? run.node)}”. O que já ficou pronto está salvo. Entre na conta e ele continua daí.` : <>{broken && `Parou em “${nodeName(run.resumeNode ?? run.node)}”. O que já ficou pronto está salvo. `}<span data-copy>{rest}</span></>}</p>{!tool && blocked}{off && tool && <p className="notice warn">{off}</p>}
      {tool && !off ? <div className="viv-sign"><SignIn tool={tool} since={stopped} busy={busy} label="Continuar o pedido" ready={!state.real.ais.some(a => a.id === (cause as { ai: string }).ai && a.signedOut)} again={goOn} /></div>
        : !tool && !!run.resumeNode && run.stopped !== "limite" && <Acts><Act main label={broken ? "Tentar de novo" : "Continuar"} does={`Volta para “${nodeName(run.resumeNode)}”, com a sua cota.${detail.undone ? " Se quiser usar o trabalho que ficou guardado, abra o pedido." : ""}`} disabled={cannot} onClick={goOn} /></Acts>}
      {run.stopped === "limite" && <div className="row"><Go kind="primary" to={`execucoes/${r.id}`}>Mudar o limite no pedido</Go></div>}{other}{run.stopped !== "limite" && more}</>);
  }
  if (r.state === "COMPLETED") return frame(r.waits === "apply" ? "Aprovado. Falta trazer para o projeto" : "O pedido ficou pronto", <><p>{r.waits === "apply" ? "O resultado ainda só existe na cópia do Primorion." : run.mode !== "real" ? "Foi uma simulação: nenhum arquivo mudou." : landing?.applied ? "O resultado já está no seu projeto." : "Todas as etapas terminaram."}</p>{r.waits === "apply" && <InSight detail={detail} command={command} />}{r.waits === "apply" && collision}{r.waits === "apply" && ready && <Acts><Act main label="Trazer para o projeto" does="Copia o resultado aprovado para a sua pasta." disabled={busy} onClick={() => setDialog("apply")} /></Acts>}{more}{boxes}</>);
  return frame(now.words, <>{blocked}<Acts><Act main label="Continuar" does="A IA segue para a próxima etapa, com a sua cota." disabled={cannot} onClick={() => void command("advance", {}, "A IA continua.")} /></Acts>{more}</>);
}

export type News = Readonly<{ key: string; at: number; line?: ReactNode; card?: true }>;
const firstSentence = (t: string) => { const s = /^[\s\S]*?[.!?](?=\s|$)/.exec(t.trim())?.[0] ?? t.trim(); return s.length > 180 ? `${s.slice(0, 179).trimEnd()}…` : s; };
/** What happened that matters, by the hour. A common step only moves the bar. Nothing of this is kept: it comes from the request. */
export function newsOf({ summary: r, detail }: Live): readonly News[] {
  if (!r || !detail) return r && !r.working && !["start", null, undefined].includes(r.waits) ? [{ key: `${r.id} agora`, at: r.finishedAt ?? r.startedAt ?? r.createdAt, card: true }] : [];
  const { run, stages, outputs, decisions, messages = [], events } = detail, news: News[] = [];
  for (const n of run.snapshot.workflow.nodes) {
    const s = ["agent", "gate"].includes(n.kind) ? stages.find(x => x.nodeId === n.id && x.state === "SUCCEEDED") : undefined; if (!s?.finishedAt) continue;
    const said = outputs.find(o => o.stageId === s.id && typeof o.body?.resumo === "string")?.body.resumo as string | undefined;
    news.push({ key: `${r.id} ${s.id}`, at: s.finishedAt, line: <><Icon name="check" /><span><b>{n.kind === "gate" ? s.tests?.kind === "documentos" ? "Os documentos foram conferidos" : "Os testes passaram" : `${n.name}: pronto`}</b>{said ? `. ${firstSentence(said)}` : "."}</span></> });
  }
  for (const [at, said] of Map.groupBy(messages.filter(m => m.author === "voce" && m.question), m => m.at)) news.push({ key: `${r.id} resposta ${at}`, at, line: <><Icon name="talk" /><span><b>Você respondeu ao pedido:</b> {said.map(m => m.body === LET_AI ? "decida você" : `“${m.body}”`).join("; ")}</span></> });
  const WORDS: Readonly<Record<string, string>> = { "checks:approved": "Você autorizou os testes", "checks:rejected": "Você não autorizou os testes", "approval:approved": "Você aprovou", "approval:rejected": "Você negou", "apply:applied": "O resultado foi para o projeto", "cancel:cancelled": "Você cancelou o pedido" };
  for (const d of decisions) { const words = WORDS[`${d.kind}:${d.decision}`]; if (words) news.push({ key: `${r.id} ${d.kind} ${d.at}`, at: d.at, line: <><Icon name={d.decision === "rejected" || d.kind === "cancel" ? "stop" : "check"} /><span><b>{words}</b>{d.reason && d.decision === "rejected" ? `: ${d.reason}` : "."}</span></> }); }
  if (!r.working && r.waits !== "start" && r.state !== "CANCELLED") news.push({ key: `${r.id} agora`, at: Math.max(events.at(-1)?.at ?? 0, ...news.map(n => n.at)), card: true });
  return news.sort((a, b) => a.at - b.at || Number(!!a.card) - Number(!!b.card));
}
export const NewsLine = ({ children }: { children: ReactNode }) => <p className="viv-line">{children}</p>;

/** The whole of it, for any screen: the block and, when it needs the person, the card. */
export function LiveRun({ id }: { id: string }) { const live = useLive([id]).get(id)!; return <div className="viv-run"><Watched id={`execucao-${id}`} /><LiveBlock live={live} quiet /><LiveCard live={live} /></div>; }
