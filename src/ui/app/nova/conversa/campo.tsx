/** The field of a conversation: Enter sends, Shift and Enter break the line, and the button is Parar while an answer is on its way. */
import type { ReactNode, RefObject } from "react";
import { Icon } from "../icons.tsx";
import { AttachButton, AttachedList, takes, type Attached } from "./anexos.tsx";

export function Box({ field, label = "Escreva para a IA", hint, text, max = 8000, onText, onSend, off, why = "", send = "Enviar", onStop, stopping = false, attached, note, children }: { field?: RefObject<HTMLTextAreaElement | null>; label?: string; /** An example, in the empty field. */ hint: string; text: string; max?: number; onText: (text: string) => void; onSend: () => void; /** It cannot be sent now. */ off: boolean; /** Why it cannot, in one line above the field: never inside it, and never without a word. */ why?: string; send?: string; /** Given while an answer is on its way. */ onStop?: (() => void) | undefined; stopping?: boolean; /** Pictures, PDF and text that go along. Without it, this box has no attachments. */ attached?: Attached | undefined; /** Said beside what is attached. */ note?: ReactNode; /** Beside the button. */ children?: ReactNode }) {
  return <>{why && <p className="cnv-why" role="status"><Icon name="alert" /><span>{why}</span></p>}<div className="talk2-box" {...takes(attached)}>{attached && <AttachedList of={attached} note={note} />}{attached && <AttachButton of={attached} off={!!why} />}<textarea ref={field} aria-label={label} rows={1} maxLength={max} value={text} placeholder={hint} onChange={e => onText(e.target.value)}
    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); } }} />
    {children}
    {onStop ? <button type="button" className="secondary" disabled={stopping} onClick={onStop}><Icon name="stop" />Parar</button> : send === "Enviar" || send === "Responder" ? <button className="cnv-round cnv-go" aria-label={send} title={`${send} (Enter)`} disabled={off || !!why}><Icon name="send" /></button> : <button className="primary" disabled={off || !!why}>{send}</button>}</div></>;
}
