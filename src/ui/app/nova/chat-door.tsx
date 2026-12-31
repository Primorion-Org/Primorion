/** The conversation, brought only when a screen that has it opens. Every screen uses this one, and never chat.tsx. */
import { Component, lazy, Suspense, type ReactNode } from "react";
import type { ChatProps } from "./chat.tsx";
import { Skeleton } from "./motion.tsx";
import "./chat.css";
import "./conversa/conversa.css";
import "./ias-chave.css";

const Piece = lazy(() => import("./chat.tsx").then(m => ({ default: m.Chat })));
/** The Primorion was updated with this page open: the piece of before is not there anymore. */
class Safe extends Component<{ children: ReactNode }, { lost: boolean }> {
  override state = { lost: false };
  static getDerivedStateFromError() { return { lost: true }; }
  override render() { return this.state.lost ? <div className="card" role="alert"><p>A conversa não abriu. O que você escreveu está guardado.</p><div className="row"><button type="button" className="secondary" onClick={() => location.reload()}>Abrir de novo</button></div></div> : this.props.children; }
}
export const Chat = (props: ChatProps) => <Safe><Suspense fallback={<div className={`talk2 ${props.tall ? "talk2-tall" : ""}`}><div className="talk2-room"><Skeleton rows={4} label="Abrindo a conversa" /></div></div>}><Piece {...props} /></Suspense></Safe>;
