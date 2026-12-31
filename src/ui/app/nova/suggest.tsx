/** The help of an AI to write a request: up to three questions with answers to click, and how to know it is ready, already ticked. It only suggests, and only when asked. */
import { useEffect } from "react";
import { api } from "../api.ts";
import { begin, cancel, change, helpId, useTask } from "./activity.ts";
import { Problem } from "./conversa/erro.tsx";
import { Wait } from "./conversa/espera.tsx";
import { One, Own } from "./conversa/perguntas.tsx";
import { Icon } from "./icons.tsx";

export type Choice = Readonly<{ text: string; on: boolean }>;
type Help = Readonly<{ /** What was already answered here, not sent yet. */ answers?: readonly string[]; questions: readonly Readonly<{ question: string; reason: string; options: readonly string[] }>[]; criteria: readonly string[]; tokens: number | null }>;
/** `why`: what keeps it from being asked now. `onAnswers` receives what was decided, to be written in the request. */
export function Suggest({ projectId, moduleId, objective, title, from, why, onCriteria, onAnswers, onBusy }: { projectId: string; moduleId: string | null; objective: string; /** To name it and to bring the box back, if the person leaves. */ title: string; from: string; why: string; onCriteria: (criteria: readonly string[]) => void; onAnswers: (said: readonly (readonly [string, string])[]) => string; onBusy: (busy: boolean) => void }) {
  // It goes on with the box closed. The answer waits here for the person.
  const id = helpId(projectId, moduleId), task = useTask<Help>(id, from), asking = task?.state === "running" ? task.at : 0, help = task?.value ?? null, failed = task?.state === "failed" ? task.said : "", answers = help?.answers ?? [], one = help?.questions.length === 1;
  useEffect(() => { onBusy(!!asking); }, [asking]);
  useEffect(() => { if (task?.state === "done" && help && !task.given) { change(id, { given: true }); onCriteria(help.criteria); } }, [task]);
  const ask = (text: string, said: readonly (readonly [string, string])[] = []) => begin({ id, title: `Sugestões da IA: ${title}`, doing: "Lendo o projeto e o seu pedido", done: "As sugestões estão prontas no seu pedido.", back: { projectId, moduleId, from } },
    signal => api<Help>(`projects/${projectId}/request-advice`, { objective: text, ...(moduleId ? { moduleId } : {}), ...(said.length ? { answers: said.map(([question, answer]) => ({ question, answer })) } : {}) }, signal));
  const set = (i: number, v: string) => change(id, { value: { ...help, answers: help!.questions.map((_, n) => n === i ? v : answers[n] ?? "") } }), said = (help?.questions ?? []).flatMap((q, i) => answers[i]?.trim() ? [[q.question, answers[i]!.trim()] as const] : []);
  const reply = (list: typeof said) => { if (!list.length) return; const text = onAnswers(list); change(id, { value: { ...help, questions: [] } }); void ask(text, list); };
  if (asking) return <div className="suggest"><div className="cnv-going"><Wait what="A IA está lendo o projeto e o seu pedido" at={asking} before="Pode fechar esta caixa: ela continua, e o aviso no canto traz você de volta." /><button type="button" className="secondary" onClick={() => cancel(id)}><Icon name="stop" />Parar</button></div></div>;
  return <div className="suggest">
    <div className="row"><button type="button" className="secondary" disabled={!!why} onClick={() => void ask(objective)}><Icon name="spark" />{help ? "Sugerir de novo" : "Sugerir com a IA"}</button><small className="muted">{why || "Opcional. Lê o projeto, pergunta o que faltar e propõe a lista abaixo. Usa a sua cota e não começa o trabalho."}</small></div>
    {failed && <Problem text={failed} stopped={false} last name="a IA" at={0} busy={!!why} again={() => void ask(objective)} />}
    {help && <p className="muted" role="status">{help.criteria.length ? "As sugestões estão marcadas em “Pronto quando”. Desmarque o que não quiser." : "A IA não teve o que sugerir."}{help.tokens !== null && ` Gastou ${help.tokens.toLocaleString("pt-BR")} tokens.`}</p>}
    {!!help?.questions.length && <div className="questions" role="group" aria-label="Perguntas da IA"><h3>{help.questions.length === 1 ? "Uma pergunta para acertar o pedido" : `${help.questions.length} perguntas para acertar o pedido`}</h3>
      <div className="talk2-asks">{help.questions.map((q, i) => <One key={i} title={q.question} reason={q.reason} options={q.options.slice(0, 6)} value={answers[i] ?? ""} alone={one} off={!!why} onPick={v => one ? reply([[q.question, v]]) : set(i, v)}>
        <Own title={q.question} value={answers[i] ?? ""} options={q.options} onText={v => set(i, v)} onEnter={() => reply(said)} /></One>)}
      <div className="row">{(!one || !!said.length) && <button type="button" className="primary" disabled={!said.length || !!why} onClick={() => reply(said)}>Responder</button>}<small className="muted">{one && !said.length ? "Clique em uma resposta, ou escreva a sua. Ela entra no pedido, e a IA revê a lista." : said.length ? "Elas entram no pedido, e a IA revê a lista." : "Responda as que quiser. Elas entram no pedido, e a IA revê a lista."}</small></div></div></div>}
  </div>;
}
