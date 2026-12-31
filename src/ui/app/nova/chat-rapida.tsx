/** What makes the conversation quick, on the screen: the answer that the Primorion gives by itself, and what it already knows while the AI thinks. */
import type { ChatAi, ChatDetail, ChatMessage } from "../../../chat/chats.ts";
import type { Times } from "../../../chat/rapida.ts";
import { useState } from "react";
import { Go, Markdown } from "../ui.tsx";
import "./chat-rapida.css";

type Links = NonNullable<ChatMessage["quick"]>["links"];
const Ways = ({ links }: { links: Links }) => links.length ? <div className="row">{links.map((l, i) => <Go key={l.path} to={l.path} kind={i ? "secondary" : "primary"}>{l.label}</Go>)}</div> : null;

/** An answer of the Primorion itself. It came at once and used nothing of the quota. */
export function Quickly({ message: m, last, busy, ask }: { message: ChatMessage; last: boolean; busy: boolean; ask: () => void }) {
  return <article className="talk2-ai talk2-quick" aria-label="Primorion">
    <div className="talk2-text"><Markdown text={m.text} /></div>
    <Ways links={m.quick!.links} />
    <footer><small>Primorion respondeu na hora, com o que ele já sabe. Não usou nenhuma IA.</small>
      {last && <button type="button" className="talk2-copy" disabled={busy} title="A IA responde à mesma pergunta. Usa uma mensagem da sua cota." onClick={ask}>Perguntar à IA mesmo assim</button>}</footer>
  </article>;
}
/** While the AI thinks: what is already known of what was asked. */
export function Meanwhile({ of }: { of: NonNullable<ChatDetail["answering"]> }) {
  return of.known && !of.partial ? <div className="talk2-known"><small>Enquanto a IA pensa, isto o Primorion já sabe:</small><div className="talk2-text"><Markdown text={of.known.text} /></div><Ways links={of.known.links} /></div> : null;
}

const secs = (ms: number) => ms < 950 ? "menos de 1 s" : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round(ms % 60_000 / 1000)} s`;
/** Where the time of an answer went, in one line. What the AI does not tell is not shown. */
export function timesLine(t: Times, total: number | null): string {
  const thinking = t.first === null && total !== null ? Math.max(0, total - t.prepare - (t.open ?? 0)) : null;
  return [`preparar ${secs(t.prepare)}`, t.open !== null && `abrir o programa da IA ${secs(t.open)}`, t.first !== null ? `até a primeira palavra ${secs(t.first)}` : thinking !== null && `pensar e responder ${secs(thinking)}`, t.write !== null && `escrever ${secs(t.write)}`].filter(Boolean).join(", ");
}
export const Spent = ({ message: m }: { message: ChatMessage }) => m.times ? <p className="talk2-times">Onde o tempo foi: {timesLine(m.times, m.ms)}.{m.opened ? " A IA abriu uma cópia da pasta do projeto." : ""}{m.deep ? " Você pediu para ela pensar mais." : ""}</p> : null;
/** The conversation asks the AI to think little, which is quick. Here the person asks the same question again, with more thinking. */
export function Deeper({ message: m, ais, busy, again }: { message: ChatMessage; ais: readonly ChatAi[]; busy: boolean; again: () => void }) {
  return !m.deep && m.proposal?.state !== "aceita" && ais.find(a => a.id === m.ai)?.thinks ? <button type="button" className="talk2-copy" disabled={busy} title="Pergunta de novo, com a IA pensando mais antes de responder. Demora mais e usa outra mensagem da sua cota." onClick={again}>Pensar mais</button> : null;
}

const about = (ms: number) => ms < 10_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : ms < 90_000 ? `${Math.round(ms / 5000) * 5} s` : `${Math.round(ms / 60_000)} min`;
const SEEN = "primorion-dica-chave";
/**
 * Learned from the real time of the answers on this computer: when another AI that is ready usually answers much sooner, it is said, with the numbers.
 * Nothing is changed by itself: the person chooses in “Quem responde”. The AIs by key are suggested once, with what goes to them.
 */
export function Faster({ message: m, ais }: { message: ChatMessage; ais: readonly ChatAi[] }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(SEEN) === "1"; } catch { return true; } });
  const mine = ais.find(a => a.id === m.ai), slow = mine?.usual && mine.usual.of >= 3 ? mine.usual.ms : null;
  if (!mine || slow === null) return null;
  const best = ais.filter(a => a.ready && a.id !== mine.id && a.usual && a.usual.of >= 3 && a.usual.ms < slow * 0.6 && slow - a.usual.ms > 8000).sort((a, b) => a.usual!.ms - b.usual!.ms)[0];
  if (best) return <p className="talk2-faster"><small>Neste computador, {best.name} costuma responder em cerca de {about(best.usual!.ms)}, e {mine.name}, em {about(slow)}. Para trocar, escolha em “Quem responde”.{!best.readsFolder && " Ela não abre a pasta do projeto: recebe a conversa e, se você permitir, um resumo."}</small></p>;
  // Once: who only has programs, and waits more than 20 s for each answer.
  if (hidden || slow < 20_000 || ais.some(a => !a.readsFolder && a.ready)) return null;
  const close = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* it is shown again */ } setHidden(true); };
  return <div className="notice info talk2-faster"><p>Aqui, {mine.name} leva cerca de {about(slow)} por resposta. Para conversar, uma IA por chave (como a Groq) costuma responder em poucos segundos, porque não abre um programa a cada mensagem. O que vai para ela: o texto desta conversa e, só se você permitir em cada projeto, um resumo dele. Ela não abre a pasta nem trabalha nos pedidos.</p>
    <div className="row"><Go to="configuracoes/ias" before={close}>Ver as IAs por chave</Go><button type="button" className="secondary" onClick={close}>Agora não</button></div></div>;
}

/**
 * The AI of a conversation is only changed by the person. When it cannot answer, this says why and what to do, and no other is chosen in its place.
 * When the person picks another, this says before the sending that everything said here goes to the company of the new one.
 */
export function Swap({ chat, all, using }: { chat: ChatDetail | null; all: readonly ChatAi[]; using: ChatAi | undefined }) {
  if (!chat?.ai || chat.answering) return null;
  const mine = all.find(a => a.id === chat.ai);
  // The change of who answers is told by BeforeSending, once.
  if (using && using.id !== chat.ai) return null;
  // With no AI at all, the way to activate the first one is already on the screen.
  if (using || mine?.ready || !all.some(a => a.ready)) return null;
  const reason = (mine?.reason ?? "").trim();
  return <div className="notice warn talk2-swap" role="alert"><p>{mine ? `${mine.name}, que responde nesta conversa, não pode responder agora${reason ? `: ${reason.replace(/\.$/, "")}` : ""}.` : "A IA desta conversa não existe mais neste computador."} O Primorion não troca de IA sozinho.</p>
    <div className="row"><Go to="configuracoes/ias">Resolver em Configurações, IAs</Go></div>
    <small>Você também pode esperar e tentar de novo, ou escolher outra em “Quem responde”. Com outra IA, tudo o que foi dito nesta conversa passa a ir para a empresa dela.</small></div>;
}
