/** The conversation of a request, the questions that hold it and what each AI answered. */
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { OpenQuestion, RunDetail, StageChecks, StagePlan, StageReview, StageWork } from "../api.ts";
import { aiChoice, Badge, clockTime, duration, Empty, Markdown, PROVIDER, useApp } from "../ui.tsx";
import { Box } from "./conversa/campo.tsx";
import { Problem } from "./conversa/erro.tsx";
import { Wait, type Usual } from "./conversa/espera.tsx";
import { Event, Foot, Mine } from "./conversa/fala.tsx";
import { One } from "./conversa/perguntas.tsx";
import { Feed } from "./conversa/rolagem.tsx";
import { keepWish, readWish } from "./draft.ts";
import { AiPicker } from "./ias-chave-chat.tsx";

const hour = (at: number) => clockTime(at).slice(0, 5);
/** What happened, in the order it happened, as a conversation: the AIs speak first, the operator answers here or by the buttons. Made of the same pieces of the conversation of the Início. */
export function Conversation({ detail, busy, command }: { detail: RunDetail; busy: boolean; command: (action: string, body: unknown, done?: string) => Promise<boolean> }) {
  const { run, outputs, stages, decisions, messages = [], working, talking, answering } = detail, { state } = useApp(), kept = `fala-${run.id}`;
  // What was written stays here when the person leaves, as in every conversation.
  const [text, write] = useState(() => readWish(kept)), setText = (v: string) => { write(v); keepWish(kept, v); }, field = useRef<HTMLTextAreaElement>(null), [chosen, setChosen] = useState(""), [stopping, setStopping] = useState(false);
  useEffect(() => { if (!talking) setStopping(false); }, [talking]);
  // Each answer has a record of the AI that gave it, in the same order.
  const records = outputs.filter(o => o.kind === "agent" && o.stageId.endsWith("-conversa")), spoke = records.filter(o => o.body.outcome === "answered"), said = messages.filter(m => m.author === "ia"), nameOf = (id: string) => PROVIDER[id] ?? "IA";
  // The AI of this conversation is never changed for the person: without it, they choose who goes on.
  const ready = state.real.ais.filter(a => a.ready), mine = answering?.ai ?? records.at(-1)?.body.provider as string | undefined, ai = ready.find(a => a.id === chosen)?.id ?? (mine ? ready.find(a => a.id === mine)?.id : ready[0]?.id), talkers = ready.map(a => ({ id: a.id, name: aiChoice(state.real, a.id, true) }));
  const usualOf = (id: string): Usual | null => { const last = spoke.filter(o => o.body.provider === id && o.body.elapsedMs > 0).slice(-5); return last.length ? { ms: last.reduce((sum, o) => sum + o.body.elapsedMs, 0) / last.length, of: last.length } : null; };
  const why = talking ? "" : state.settings.paused ? "Tudo está parado. Volte a trabalhar para conversar." : working ? "A IA está trabalhando nesta etapa. Você pode enviar quando ela terminar." : !run.workspace ? "A conversa começa quando o pedido começar." : !ready.length ? "Nenhuma IA está ativada e ligada para conversar. Veja em Configurações, IAs." : run.uncertain ? "Diga antes o que aconteceu na etapa anterior." : !ai ? `${nameOf(mine!)}, que responde nesta conversa, não está pronta. Escolha quem responde.` : "";
  const send = async () => { if (!text.trim() || busy || talking || why) return; const sent = text; if (await command("ask", { body: sent, ai })) { setText(""); field.current?.focus(); } };
  const lastSaid = messages.findLast(m => !m.question), again = (other?: string) => { if (other) setChosen(other); void command("ask", { again: true, ai: other ?? mine ?? ai }); };
  const lines: { key: string; at: number; body: ReactNode }[] = [
    ...outputs.filter(o => !["agent", "claude", "design"].includes(o.kind)).map((o, i) => {
      const stage = stages.find(s => s.id === o.stageId), checks = o.kind === "checks", name = `${checks || !stage?.provider ? "Primorion" : nameOf(stage.provider)}, em ${stage?.name ?? "uma etapa"}${stage && stage.visit > 1 ? `, rodada ${stage.visit}` : ""}`;
      return { key: `o${i}`, at: o.at, body: <article className="talk2-ai" aria-label={name}><div className="talk2-text cnv-stage" data-copy>{checks ? (o.body as StageChecks).checks.map(c => <div key={c.command}><p className="row"><Badge tone={c.passed ? "ok" : "bad"}>{c.passed ? "Passou" : "Falhou"}</Badge><code>{checkName(c.command)}</code><small>{c.detail} · {duration(c.elapsedMs)}</small></p>{c.output && <details><summary>Ver a saída</summary><pre className="diff output">{c.output}</pre></details>}</div>) : <Answer kind={o.kind} body={o.body} />}</div><Foot who={name} ms={null} at={hour(o.at)} text={checks ? "" : String(o.body.resumo ?? "")} /></article> };
    }),
    // An answer that was asked again leaves only the last try.
    ...messages.filter((m, i) => !m.ended || !messages.slice(i + 1).some(n => !n.question) || messages.slice(i + 1).find(n => !n.question)!.author === "voce").filter(m => !(m.ended && talking && m === lastSaid)).map(m => {
      const by = m.author === "ia" ? spoke[said.indexOf(m)]?.body : undefined, name = by ? nameOf(String(by.provider)) : "IA";
      return { key: `m${m.id}`, at: m.at, body: m.author === "voce" ? <Mine text={m.body} about={m.question} /> : m.author === "ia" ? <article className="talk2-ai" aria-label={name}><div className="talk2-text"><Markdown text={m.body} /></div><Foot who={name} ms={by?.elapsedMs > 0 ? by.elapsedMs : null} at={hour(m.at)} text={m.body} /></article>
        : <article className="talk2-ai" aria-label="Primorion"><Problem text={m.ended === "parada" ? "Você parou a resposta." : m.body.replace(/^Não consegui a resposta: /, "")} stopped={m.ended === "parada"} last={m === lastSaid && !working} name={nameOf(mine ?? "")} others={talkers.filter(a => a.id !== mine)} at={m.at} busy={busy || !!why && !!ai} account={state.real.ais.some(a => a.id === mine && a.signedOut)} again={again} /></article> };
    }),
    ...decisions.filter(d => !["answers", "edit"].includes(d.kind)).map((d, i) => { const alone = d.kind.endsWith("-auto"); return { key: `d${i}`, at: d.at, body: <Event icon={d.decision === "rejected" || d.kind === "cancel" ? "stop" : "check"}><b>{d.kind === "ai" ? "IA escolhida" : DECIDED[`${d.kind.replace("-auto", "")}:${d.decision}`] ?? "Decisão registrada"}{alone ? ", pelo Primorion, sozinho" : ""}.</b>{!alone && d.reason && ` ${d.reason}`} <small>{hour(d.at)}</small></Event> }; }),
  ].sort((a, b) => a.at - b.at);
  if (run.state === "BLOCKED" && !detail.questions?.length && run.blockedReason) lines.push({ key: "parou", at: Infinity, body: <Event icon="alert">{!["interrompida", "negada"].includes(run.stopped ?? "") && <b>Parou aqui. </b>}{run.blockedReason}</Event> });
  return <section className="talk2 cnv-run" aria-label="Conversa com a IA"><div className="talk2-room">
    <Feed first={1} mark={`${lines.length} ${lines.at(-1)?.key}`} waiting={!!talking} jump={0} call={null} end={!!lines.length && !lines.at(-1)!.key.startsWith("m")}>
      {!lines.length && <div className="talk2-empty">{working ? <Empty title="A IA está nesta etapa">A primeira resposta dela aparece aqui quando a etapa terminar.</Empty> : <Empty title="A IA fala primeiro">Quando o pedido começar, o resultado de cada etapa e as perguntas aparecem aqui.</Empty>}</div>}
      {lines.map(l => <Fragment key={l.key}>{l.body}</Fragment>)}
      {talking && <article className="talk2-ai" aria-label={nameOf(mine ?? "")} aria-busy="true"><Wait what={`${nameOf(mine ?? "")} está lendo o resultado para responder`} at={answering?.at ?? lastSaid?.at ?? Date.now()} usual={mine ? usualOf(mine) : null} /></article>}
    </Feed>
    <form className="talk2-write" onSubmit={e => { e.preventDefault(); void send(); }}>
      {!talking && !!ai && !!mine && ai !== mine && <p className="notice info talk2-swap" role="status">Você escolheu outra IA. Ao enviar, <b>esta conversa e o resultado do pedido</b> passam a ir para {nameOf(ai)}.</p>}
      <Box field={field} text={text} max={4000} onText={setText} onSend={() => void send()} off={busy || !text.trim()} why={why} hint="Pergunte ou diga o que pensa. Ex.: falta alguma coisa? Posso seguir?" stopping={stopping} onStop={talking ? () => { setStopping(true); void command("stop", {}).then(ok => { if (!ok) setStopping(false); }); } : undefined} />
      <footer>{(talkers.length > 1 || talkers.length > 0 && !ai) && <AiPicker ais={talkers} using={talkers.find(a => a.id === ai)} disabled={busy || !!talking} onPick={setChosen} />}<small>Aqui a IA só lê e responde. Para aprovar, use os botões. Cada mensagem usa a cota da sua IA.</small></footer>
    </form></div></section>;
}
export const checkName = (command: string) => command.replace(/harness:documentos$/, "conferência de documentos").replace(/harness:credenciais$/, "conferência de senhas e chaves");
const DECIDED: Record<string, string> = {
  "checks:approved": "Testes autorizados", "checks:rejected": "Testes não autorizados", "approval:approved": "Resultado aprovado", "approval:rejected": "Resultado negado", "cancel:cancelled": "Pedido cancelado",
  "comments:sent": "Comentários enviados", "apply:applied": "Resultado aplicado", "reconciliation:applied": "Efeito confirmado", "reconciliation:not-applied": "Nada tinha sido aplicado",
};
const LET_AI = "Decida você e registre a escolha.";
/** The questions that hold the run. Options are shortcuts: any answer can be typed. */
export const ASK = "ped-perguntas";
export function Questions({ questions, answers, onChange: setAnswers, send }: { questions: readonly OpenQuestion[]; answers: readonly string[]; onChange: (answers: readonly string[]) => void; send: (answers: readonly string[]) => void }) {
  const { setDirty } = useApp();
  const dirty = answers.some(a => a.trim());
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  const set = (i: number, value: string) => setAnswers(answers.map((a, n) => n === i ? value : a));
  return <form id={ASK} className="questions ped-ask" onSubmit={e => { e.preventDefault(); if (answers.every(a => a.trim())) send(answers); }}><h3>{questions.length === 1 ? "A IA precisa de uma resposta para continuar" : `A IA precisa de ${questions.length} respostas para continuar`}</h3>
    <div className="talk2-asks">{questions.map((q, i) => <One key={i} title={q.pergunta} reason={q.motivo} options={[...q.opcoes.slice(0, 6), LET_AI]} value={answers[i]!} alone={false} off={false} onPick={v => set(i, v)} label={(o, n) => <>{o === LET_AI ? "Decida você" : o}{n === 0 && q.opcoes.length > 1 && <small> recomendada</small>}</>}>
      <textarea aria-label={`Resposta: ${q.pergunta}`} rows={2} maxLength={2000} value={answers[i]} placeholder="Escolha acima ou escreva a sua resposta" onChange={e => set(i, e.target.value)} /></One>)}</div></form>;
}
export function Answer({ kind, body }: { kind: string; body: StagePlan | StageWork | StageReview }) {
  const items = (title: string, list: readonly string[]) => list.length > 0 && <div><b>{title}</b><ul className="bullets">{list.map((t, i) => <li key={i}>{t}</li>)}</ul></div>;
  return <><p className="pre">{body.resumo}</p>
    {kind === "plan" && <>{items("Passos", (body as StagePlan).passos)}{items("Riscos", (body as StagePlan).riscos)}</>}
    {kind === "review" && items("Achados", (body as StageReview).achados.map(a => `${a.gravidade === "bloqueante" ? "Bloqueante" : "Melhoria"} · ${a.arquivo}: ${a.descricao}`))}
    {"pendencias" in body && items("Pendências", body.pendencias)}</>;
}
