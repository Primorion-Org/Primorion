/** The questions of an AI, with buttons, the same in every place. */
import { useState, type ReactNode } from "react";

/** One question and what to click. `alone`: a click already answers, so nothing stays marked. */
export function One({ title, reason, options, value, alone, off, onPick, label = o => o, here, children }: { title: ReactNode; reason?: string | undefined; options: readonly string[]; value: string; alone: boolean; off: boolean; onPick: (value: string) => void; /** What the button says, when it is not the answer itself. */ label?: (option: string, at: number) => ReactNode; /** The one that the box of writing answers now. */ here?: boolean; children?: ReactNode }) {
  return <fieldset aria-current={here ? "step" : undefined}><legend>{title}</legend>{reason && <p className="muted">{reason}</p>}
    {!!options.length && <div className="row">{options.map((o, i) => <button type="button" key={o} className="talk2-pick" disabled={off} {...(alone ? {} : { "aria-pressed": value === o })} onClick={() => onPick(!alone && value === o ? "" : o)}>{label(o, i)}</button>)}</div>}{children}</fieldset>;
}
/** Another answer, in the words of the person, where there is no conversation field to write it. Enter answers. */
export const Own = ({ title, value, options, onText, onEnter }: { title: string; value: string; options: readonly string[]; onText: (text: string) => void; onEnter: () => void }) => <input className="cnv-own" aria-label={`Outra resposta: ${title}`} maxLength={500} value={value} placeholder={options.length ? "Escolha acima ou escreva outra resposta" : "Escreva a resposta"} onChange={e => onText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(); } }} />;
/** One question is answered with one click. With more, each one is chosen and they go together. */
export function Ask({ questions, open, busy, send }: { questions: readonly Readonly<{ question: string; options: readonly string[] }>[]; open: boolean; busy: boolean; send: (text: string) => void }) {
  const [picked, setPicked] = useState<readonly string[]>(questions.map(() => "")), one = questions.length === 1, some = picked.some(Boolean);
  return <div className="talk2-asks">{questions.map((q, i) => <One key={i} title={q.question} options={q.options} value={picked[i]!} alone={one} off={!open || busy} onPick={v => one ? send(v) : setPicked(picked.map((p, n) => n === i ? v : p))} />)}
    {open && <div className="row">{!one && <button type="button" className="primary" disabled={busy || !some} onClick={() => send(questions.flatMap((q, i) => picked[i] ? [`${q.question} ${picked[i]}`] : []).join("\n"))}>Responder</button>}<small>{one ? "Clique em uma resposta, ou escreva a sua abaixo." : "Responda as que quiser, ou escreva abaixo."}</small></div>}</div>;
}
