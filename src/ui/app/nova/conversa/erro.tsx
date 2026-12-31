/** An answer that did not come: why, and the button that asks again. The AI is only changed by a click that says its name. */
import type { ReactNode } from "react";
import { SignIn } from "../chat-acts.tsx";
import { Go } from "../../ui.tsx";

type Ai = Readonly<{ id: string; name: string }>;
export function Problem({ text, stopped, last, name, others, carries = "", at, busy, signIn, account, again }: { text: string; /** The person stopped it: it is not a failure. */ stopped: boolean; /** Nothing came after it, so it can be asked again. */ last: boolean; /** Of the AI that was asked. */ name: string; /** Who else can answer, when it is a conversation. */ others?: readonly Ai[]; /** What was attached to this question, that goes with it: “e a imagem”. */ carries?: string; at: number; busy: boolean; /** The program whose account is missing. */ signIn?: string | undefined; /** The way to the AIs is shown. */ account?: boolean; again: (other?: string) => void }) {
  const instead: ReactNode = !stopped && others?.slice(0, 2).map(a => <button type="button" key={a.id} className="secondary" disabled={busy} onClick={() => again(a.id)}>Responder com {a.name}</button>);
  return <div className={`notice ${stopped ? "info" : "warn"} talk2-problem`} role={last && !stopped ? "alert" : undefined}><p>{text}</p>
    {last && (signIn ? <SignIn tool={signIn} since={at} busy={busy} again={() => again()}>{instead}</SignIn> : <div className="row"><button type="button" className="secondary" title={`Pergunta de novo: ${name}`} disabled={busy} onClick={() => again()}>Tentar de novo</button>{instead}{account && <Go to="configuracoes/ias">Ver as IAs</Go>}</div>)}{last && !stopped && others && <small>{signIn && "“Entrar na conta” abre o seu navegador. "}“Tentar de novo” pergunta à mesma IA.{others.length > 0 && ` Com outra IA, as falas desta conversa vão para ela${carries}.`}</small>}</div>;
}
