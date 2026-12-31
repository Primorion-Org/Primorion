/** The conversation with the AI: the same piece in the Início, in a project, in a feature, in an execution and in its own screen.
 * The AI only writes. What it proposes is a card, and only a click of the person makes it. */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sameName } from "../../../catalog/request.ts";
import type { ChatAi, ChatDetail, ChatList, ChatMessage, ChatPart, ChatPulse, Made } from "../../../chat/chats.ts";
import { refusal } from "../../../chat/visao.ts";
import { api, ApiError } from "../api.ts";
import { dateTime, Dialog, Empty, Go, Markdown, Ref, useApp } from "../ui.tsx";
import { begin, forget, taskOf, useWatch } from "./activity.ts";
import { Deeper, Faster, Meanwhile, Quickly, Spent, Swap } from "./chat-rapida.tsx";
import { keepWish, readWish } from "./draft.ts";
import { AiCount, AiPicker, AiQuota, BeforeSending, Consent } from "./ias-chave-chat.tsx";
import { LeftNotice } from "./ias-chave-left.tsx";
import { BankPicker } from "./bancos-chat.tsx";
import { Act, Acts } from "./chat-acts.tsx";
import { SentFiles, useAttached, WhereItGoes } from "./conversa/anexos.tsx";
import { Box } from "./conversa/campo.tsx";
import { Problem } from "./conversa/erro.tsx";
import { length, Wait } from "./conversa/espera.tsx";
import { Event, Foot, Mine } from "./conversa/fala.tsx";
import { Ask } from "./conversa/perguntas.tsx";
import { Offer } from "./conversa/propostas.tsx";
import { Feed } from "./conversa/rolagem.tsx";
import { Watched } from "./home-side.tsx";
import { Reactivate, toRenew } from "./ias-reativar.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { placeSaid } from "./search.tsx";
import { Skeleton } from "./motion.tsx";
import { callOf, LiveBlock, LiveCard, NewsLine, newsOf, useLive, type Live } from "./pedido-vivo.tsx";

type Place = Readonly<{ projectId?: string; moduleId?: string; runId?: string }>;
export type ChatProps = Readonly<{
  /** Where it is. With a project, the conversation is about it and the list shows only the ones of this place. */ place?: Place;
  /** Given together, who uses it says which one is open. Without them, the piece remembers the last one of this place. */ id?: string | null; onOpen?: (id: string | null) => void;
  /** Shown before the first message. */ title?: string; lead?: string; ideas?: readonly (readonly [icon: IconName, label: string, text: string])[];
  /** Beside Enviar, as a microphone one day. `insert` writes where the cursor is. */ tools?: ReactNode | ((insert: (text: string) => void) => ReactNode);
  /** Told what the list has each time that it is asked: who shows the conversations beside does not ask again. */ onList?: (list: ChatList) => void; /** Written in another field, for a new conversation: it is sent as soon as this opens. What cannot go stays in the box. */ first?: string; onFirst?: () => void; /** Fills the height that it receives. */ tall?: boolean;
}>;
const IDEAS: NonNullable<ChatProps["ideas"]> = [["spark", "Tenho uma ideia nova", "Tenho uma ideia de sistema: "], ["plus", "Mudar um projeto", "Quero mudar no meu projeto: "], ["help", "O que está esperando por mim?", "O que está esperando por mim agora?"]];
const ABOUT: NonNullable<ChatProps["ideas"]> = [["plus", "Pedir algo novo", "Quero criar "], ["alert", "Corrigir um erro", "Está dando este erro: "], ["help", "Como ele está?", "Explique como este projeto está hoje, em poucas linhas."]];
const placeKey = (p: Place) => p.runId ?? (p.moduleId ? `${p.projectId}-${p.moduleId}` : p.projectId ?? "inicio");
const taskId = (id: string) => `conversa-${id}`;
const tokens = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "token" : "tokens"}`;
/** Two projects of the same name are told apart by the day. */
const called = (p: { id: string; name: string; createdAt: number }, all: readonly { id: string; name: string }[]) => all.some(x => x.id !== p.id && sameName(x.name, p.name)) ? `${p.name} (criado em ${dateTime(p.createdAt)})` : p.name;
const remembered = { get: (key: string) => { try { return localStorage.getItem(`primorion-conversa-${key}`); } catch { return null; } }, set: (key: string, id: string | null) => { try { if (id) localStorage.setItem(`primorion-conversa-${key}`, id); else localStorage.removeItem(`primorion-conversa-${key}`); } catch { /* it holds until the screen closes */ } } };
const pause = (ms: number, signal: AbortSignal) => new Promise<void>(done => { const t = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(t); done(); }, { once: true }); });

/** Goes on with the screen closed, and the corner tells how it ended. */
function follow(chat: ChatDetail): void {
  void begin({ id: taskId(chat.id), title: chat.title, doing: "A IA está respondendo", done: "A resposta chegou.", back: { path: `inicio/${chat.id}` } }, async signal => {
    signal.addEventListener("abort", () => { void api(`chats/${chat.id}/stop`, {}).catch(() => {}); }, { once: true });
    for (;;) {
      await pause(2500, signal); if (signal.aborted) return;
      const now = await api<ChatPulse>(`chats/${chat.id}/pulse`).catch(e => { if (e instanceof ApiError && /não existe mais/.test(e.message)) throw e; return null; });
      if (now && !now.answering) { const last = (await api<ChatDetail>(`chats/${chat.id}`)).messages.at(-1); if (last?.state === "falhou") throw new Error(last.problem?.text ?? "A resposta não chegou."); return; }
    }
  });
}

export function Chat({ place = {}, id: given, onOpen, title, lead, ideas, tools, onList, first = "", onFirst, tall = false }: ChatProps) {
  const { state, busy } = useApp(), key = placeKey(place), controlled = given !== undefined;
  const [own, setOwn] = useState<string | null>(() => controlled ? null : remembered.get(key)), id = controlled ? given : own;
  const [chat, setChat] = useState<ChatDetail | null>(null), [list, setList] = useState<ChatList | null>(null), [error, setError] = useState(""), [lost, setLost] = useState(""), [sending, setSending] = useState(false), [ai, setAi] = useState(""), [chosen, setChosen] = useState("");
  const draft = id ? `conversa-${id}` : `conversa-nova-${key}`, [text, write] = useState(() => readWish(draft)), [removing, setRemoving] = useState(false), [naming, setNaming] = useState<string | null>(null), [jump, setJump] = useState(0), [looked, setLooked] = useState(false), [opening, setOpening] = useState(first);
  const attached = useAttached(id ?? "nova"), field = useRef<HTMLTextAreaElement>(null), now = useRef(id), wrote = useRef(draft); now.current = id;
  const setText = (value: string) => { write(value); keepWish(wrote.current, value); };
  useWatch(id ? taskId(id) : "");
  const told = useRef(onList); told.current = onList;
  const lists = useCallback(() => api<ChatList>("chats").then(l => { setList(l); told.current?.(l); }, () => {}).finally(() => setLooked(true)), []);
  // Another AI activated, or everything stopped: who can answer changed.
  const ready = JSON.stringify([state.settings.paused, state.real.ais.map(a => a.ready)]); useEffect(() => { void lists(); }, [ready]);
  /** What was already brought from before stays in front of what arrives. */
  const join = (old: ChatDetail | null, next: ChatDetail): ChatDetail => { const kept = old?.id === next.id && next.messages.length ? old.messages.filter(m => m.id < next.messages[0]!.id) : []; return kept.length ? { ...next, messages: [...kept, ...next.messages], earlier: Math.max(0, next.earlier - kept.length) } : next; };
  const show = (next: ChatDetail) => { if (now.current !== next.id) return; setChat(old => join(old, next)); if (next.answering && taskOf(taskId(next.id))?.state !== "running") follow(next); };
  const load = useCallback(async (which: string) => {
    try { const next = await api<ChatDetail>(`chats/${which}`); setLost(""); show(next); }
    catch (e) { if (now.current === which) { setLost((e as Error).message); if (!controlled && /não existe mais/.test((e as Error).message)) move(null); } }
  }, []);
  const move = (next: string | null) => { if (controlled) onOpen?.(next); else { remembered.set(key, next); setOwn(next); } };
  useEffect(() => { wrote.current = draft; write(readWish(draft)); setError(""); setNaming(null); if (!id) { setChat(null); setLost(""); return; } if (chat?.id !== id) setChat(null); void load(id); }, [id]);
  const answering = chat?.id === id ? chat?.answering ?? null : null;
  // Only while an answer is on its way, and only its state. The words come once, when it ends.
  useEffect(() => { if (!answering || !id) return; const t = setInterval(() => { if (!document.hidden) void api<ChatPulse>(`chats/${id}/pulse`).then(p => { if (now.current !== id) return; if (!p.answering) void load(id); else setChat(c => c?.id === id && (c.answering?.doing !== p.answering!.doing || c.answering.partial !== p.answering!.partial || c.answering.until !== p.answering!.until || c.answering.silent !== p.answering!.silent || c.answering.steps.at(-1)?.at !== p.answering!.steps.at(-1)?.at) ? { ...c, answering: p.answering } : c); }, () => {}); }, 1000); return () => clearInterval(t); }, [!!answering, id]);
  const older = async () => { const first = chat?.messages[0]; if (!chat || !first) return; setSending(true); try { const part = await api<ChatPart>(`chats/${chat.id}/before/${first.id}`); setChat(c => c?.id === chat.id && c.messages[0]?.id === first.id ? { ...c, messages: [...part.messages, ...c.messages], earlier: part.earlier } : c); } catch (e) { setError((e as Error).message); } finally { setSending(false); } };
  useEffect(() => { if (chat && !answering) void lists(); }, [chat?.id, !!answering, chat?.updatedAt]);

  const ais = (list?.ais ?? []).filter(a => a.ready), out = new Set<string>(state.real.ais.filter(a => a.signedOut).map(a => a.id)), usual = ais.find(a => a.id === chat?.ai);
  // The AI of a conversation is never changed for the person: another one is another company reading all that was said. Only a new conversation gets one chosen, and first one with its account.
  const using = ais.find(a => a.id === ai) ?? usual ?? (chat?.ai ? undefined : ais.find(a => a.readsFolder && !out.has(a.id)) ?? ais.find(a => a.readsFolder) ?? ais[0]), paused = !!state.settings.paused, noAi = !!list && !paused && !ais.length;
  const run = async (work: () => Promise<ChatDetail>, words = (e: Error) => e.message) => { setSending(true); setError(""); try { const next = await work(); if (now.current === next.id) show(next); return next; } catch (e) { setError(words(e as Error)); return null; } finally { setSending(false); } };
  const why = paused ? "Tudo está parado. Volte a trabalhar para conversar." : ais.length && !using ? "A IA desta conversa não está pronta. Escolha quem responde." : "";
  const blind = (a: ChatAi | undefined) => !!a && !!refusal(a, attached.files);
  /** What was written only leaves the box after it is kept by the Primorion. */
  const send = async (said: string, fromBox: boolean, other?: ChatAi) => {
    if (!said.trim() && fromBox && attached.files.length) said = attached.files.length > 1 ? "Veja o que anexei." : "Veja este anexo.";
    if (!said.trim() || sending || answering || why || attached.coming) return;
    const who = other ?? using; if (fromBox && blind(who)) return; if (other) setAi(other.id);
    const box = wrote.current, files = fromBox ? attached.files.map(f => f.id) : [], body = { text: said, ...(who ? { ai: who.id } : {}), ...(files.length ? { files } : {}) }, next = await run(async () => { if (files.length) await attached.fit(who); return id ? api<ChatDetail>(`chats/${id}/messages`, body) : api<ChatDetail>("chats", { ...body, ...place, ...(!place.projectId && chosen ? { projectId: chosen } : {}) }); }, /* What the Primorion knows is answered without an AI. The rest waits for one, and nothing is lost. */ e => noAi && e instanceof ApiError && e.data ? "Isto só uma IA responde, e nenhuma está pronta agora. A sua mensagem ficou na caixa: ative uma IA e clique em Enviar." : e.message);
    if (!next) { if (!fromBox && !field.current?.value.trim()) setText(said); return; }
    if (fromBox) { attached.sent(); keepWish(box, ""); if (wrote.current === box) write(""); }
    if (!id) { now.current = next.id; setChat(next); /* What came at once has nobody to follow. */ if (next.answering) follow(next); move(next.id); }
    field.current?.focus();
  };
  useEffect(() => { if (!opening || !looked) return; onFirst?.(); if (why) setText(opening); else void send(opening, false).finally(() => setOpening("")); if (why) setOpening(""); }, [looked]);
  const insert = (more: string) => { const e = field.current, at = e?.selectionStart ?? text.length, end = e?.selectionEnd ?? at, next = `${text.slice(0, at)}${more}${text.slice(end)}`.slice(0, 8000); setText(next); requestAnimationFrame(() => { e?.focus(); e?.setSelectionRange(at + more.length, at + more.length); }); };
  const start = () => { move(null); requestAnimationFrame(() => field.current?.focus()); };
  const projects = state.projects.filter(p => !p.archived), about = chat ? chat.projectId ?? "" : chosen, setAbout = (projectId: string) => { if (!chat) { setChosen(projectId); return; } void run(() => api<ChatDetail>(`chats/${chat.id}`, { projectId: projectId || null })); };
  const messages = chat?.messages ?? [], last = messages.at(-1);
  // The requests that were born here. Old conversations have them too: only the click was kept, and the rest is asked now.
  const born = new Map<string, number>(); for (const m of messages) { const runId = m.made?.runId ?? (m.proposal?.kind === "pedido" && m.proposal.state === "aceita" ? m.proposal.result?.runId : undefined); if (runId && (m.made?.runId || !born.has(runId))) born.set(runId, m.id); }
  // Its beginning is not on the screen, or the conversation is about a request that was already there.
  if (chat?.runId && !place.runId && messages[0] && !born.has(chat.runId)) born.set(chat.runId, messages[0].id);
  const lives = useLive([...born.keys()]), news = [...lives.values()].filter(l => l.summary).flatMap(l => newsOf(l).map(n => ({ ...n, live: l, /* What needs the person stays at the end, under what was said after it. */ after: n.card && l.summary!.waits && !l.summary!.working ? last!.id : messages.findLast(m => m.id >= born.get(l.id)! && m.at <= n.at)?.id ?? born.get(l.id)! }))).sort((a, b) => a.at - b.at);
  // Its questions are answered with the box too. While nobody spoke after them, that is what the box does.
  const asks = news.findLast(n => n.card && !n.live.summary?.working && n.live.detail?.questions?.length), round = asks ? `${asks.live.id} ${asks.live.detail!.questions![0]!.round}` : "", [replies, setReplies] = useState<Readonly<{ round: string; values: readonly string[]; to: "ia" | "pedido" | "" }>>({ round: "", values: [], to: "" }), mineNow = replies.round === round ? replies : { round, values: [], to: "" as const };
  const toRun = !!asks && !answering && (mineNow.to || (messages.some(m => m.author === "voce" && m.at > asks.at) ? "ia" : "pedido")) === "pedido", questions = asks?.live.detail?.questions ?? [], nextOne = Math.max(0, questions.findIndex((_, i) => !mineNow.values[i]?.trim()));
  // What was already being written when the question came was meant for the AI.
  useEffect(() => { if (round && text.trim()) setReplies({ round, values: [], to: "ia" }); }, [round]);
  const reply = async () => {
    const said = text.trim(), live = asks!.live; if (!said) return; if (said.length > 2000) { setError("Para responder ao pedido, use até 2000 letras."); return; }
    const values = questions.map((_, i) => i === nextOne ? said : mineNow.values[i] ?? ""); setError("");
    if (values.some(v => !v.trim())) { setReplies({ ...mineNow, values }); setText(""); return; }
    // Filling one more is only of this screen. Sending waits for what is on its way.
    if (busy) { setError("O Primorion ainda está terminando outra coisa. O que você escreveu está aqui: tente de novo em um instante."); return; }
    if (await live.command("answers", { answers: values, round: questions[0]!.round }, "Resposta enviada. A IA continua.")) { setText(""); setReplies({ round: "", values: [], to: "" }); } else setReplies({ ...mineNow, values: values.map((v, i) => i === nextOne ? "" : v) });
    field.current?.focus();
  };
  const call = news.findLast(n => n.card && callOf(n.live));

  return <section className={`talk2 ${tall ? "talk2-tall" : ""}`} aria-label="Conversa com a IA"><div className="talk2-room">
    <header className="talk2-top">
      {naming === null ? <h2 title={chat?.title}>{chat?.title ?? (id ? "Conversa" : "Nova conversa")}</h2>
        : <form onSubmit={e => { e.preventDefault(); if (naming.trim()) void run(() => api<ChatDetail>(`chats/${chat!.id}`, { title: naming })).then(ok => { if (ok) { setNaming(null); void lists(); } }); }}><input aria-label="Nome da conversa" autoFocus maxLength={80} value={naming} onChange={e => setNaming(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); setNaming(null); } }} /><button className="secondary" disabled={!naming.trim() || sending}>Salvar</button></form>}
      {chat && naming === null && <><button className="talk2-tool" aria-label="Mudar o nome da conversa" title="Mudar o nome" onClick={() => setNaming(chat.title)}><Icon name="pen" /></button><button className="talk2-tool" aria-label="Apagar a conversa" title="Apagar a conversa" onClick={() => setRemoving(true)}><Icon name="trash" /></button></>}
    </header>
    <Feed key={id ?? "nova"} first={messages[0]?.id ?? 0} mark={`${last?.id}${last?.state}${answering?.partial.length ?? 0} ${news.map(n => n.key + (n.card ? n.live.summary?.version : "")).join()}`} waiting={!!answering} jump={jump} call={call ? { id: call.live.id, words: callOf(call.live), bad: call.live.summary?.waits === "attention" && ["falha", "incerta"].includes(call.live.summary.stopped ?? "falha") } : null} end={!!last && news.some(n => n.at > last.at + (last.ms ?? 0))}>
      {!!chat?.earlier && <button type="button" className="secondary talk2-older" disabled={sending} onClick={() => void older()}>Ver as falas anteriores ({chat.earlier})</button>}
      {lost && !chat ? <div className="talk2-empty"><Empty title={lost}><button className="secondary" onClick={start}>Começar outra conversa</button></Empty></div>
        : id && !chat ? <Skeleton rows={4} label="Abrindo a conversa" />
        : opening && !messages.length ? <Skeleton rows={4} label="Enviando a sua mensagem" />
        : !messages.length ? <div className="talk2-empty"><Icon name="talk" /><h3>{title ?? "Sobre o que vamos conversar?"}</h3><p>{lead ?? "Conte com as suas palavras. A IA responde aqui, pergunta o que faltar e monta o projeto ou o pedido para você aprovar."}</p>
          <div className="talk2-ideas" role="group" aria-label="Começar com um exemplo">{(ideas ?? (place.projectId ? ABOUT : IDEAS)).map(([icon, label, words]) => <button key={label} type="button" onClick={() => { setText(words); field.current?.focus(); }}><Icon name={icon} />{label}</button>)}</div></div>
        : messages.map((m, i) => <Fragment key={m.id}><Said message={m} live={m.made?.runId ? lives.get(m.made.runId) : undefined} chat={chat!} ais={list?.ais ?? []} busy={sending || !!answering || !!why} last={i === messages.length - 1} fresh={!messages.slice(i + 1).some(x => x.author !== "primorion")}
            summary={chat!.summarizedUpTo !== null && m.id === messages.findLast(x => x.id <= chat!.summarizedUpTo!)?.id} send={said => void send(said, false)} work={(way, body) => void run(() => api<ChatDetail>(`chats/${chat!.id}${way}`, body))} retry={other => void run(() => api<ChatDetail>(`chats/${chat!.id}/retry`, other ? { ai: other } : {}))} changed={next => { show(next); setJump(next.messages.findLast(x => x.made)?.id ?? 0); }} />
          {!m.made && [...born].filter(([, at]) => at === m.id).map(([runId]) => <LiveBlock key={runId} live={lives.get(runId)!} quiet={i === messages.length - 1} />)}
          {news.filter(n => n.after === m.id).map(n => n.card ? <LiveCard key={n.key} live={n.live} box={n === asks} answering={n === asks ? { values: mineNow.values, set: values => setReplies({ ...mineNow, values }) } : undefined} /> : <NewsLine key={n.key}>{n.line}</NewsLine>)}</Fragment>)}
      {[...lives.values()].filter(l => l.summary).map(l => <Watched key={l.id} id={`execucao-${l.id}`} />)}
    </Feed>
    <form className="talk2-write" onSubmit={e => { e.preventDefault(); void (toRun ? reply() : send(text, true)); }}>
      {noAi && <NoAi ais={list!.ais} wrote={!!text.trim()} />}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <Swap chat={chat} all={list?.ais ?? []} using={using} />
      <LeftNotice />
      {!answering && <BeforeSending using={using} chat={chat} project={projects.find(p => p.id === (about || place.projectId))} busy={sending} changed={() => void lists()} />}
      {asks && !answering && <p className="viv-to"><Icon name="talk" /><span>{toRun ? <>Sua mensagem responde ao pedido {asks.live.id}: <b>“{questions[nextOne]?.pergunta}”</b></> : `Sua mensagem vai para a IA da conversa. O pedido ${asks.live.id} espera uma resposta.`}</span><button type="button" className="ref" onClick={() => { setReplies({ ...mineNow, to: toRun ? "ia" : "pedido" }); field.current?.focus(); }}>{toRun ? "Falar com a IA" : "Responder ao pedido"}</button></p>}
      <Box field={field} label={toRun ? "Escreva a resposta ao pedido" : "Escreva para a IA"} text={text} onText={setText} onSend={() => void (toRun ? reply() : send(text, true))} hint={toRun ? "Escreva a sua resposta" : messages.length ? chat?.projectName ? `Continue a conversa sobre ${chat.projectName}` : "Continue a conversa" : place.projectId ? "Ex.: quero uma tela de cadastro de produtos" : "Ex.: quero um sistema para o meu mercadinho, com estoque e vendas"}
        send={toRun ? "Responder" : "Enviar"} attached={toRun ? undefined : attached} off={sending || attached.coming || !text.trim() && (toRun || !attached.files.length) || (toRun ? busy && questions.filter((_, i) => !mineNow.values[i]?.trim()).length < 2 : !!why || blind(using))} note={!toRun && !answering && <WhereItGoes of={attached} using={using} others={ais.filter(a => !out.has(a.id))} busy={sending || !!why} send={a => void send(text, true, a)} />} why={!toRun && paused ? why : ""} onStop={answering ? () => void run(() => api<ChatDetail>(`chats/${id}/stop`, {})) : undefined}>{tools && <span className="talk2-tools">{typeof tools === "function" ? tools(insert) : tools}</span>}</Box>
      <footer>
        {!place.projectId && projects.length > 0 && <label><span>Projeto</span><select value={about} disabled={sending || !!answering} onChange={e => setAbout(e.target.value)}><option value="">A IA descobre</option>{[...projects, ...state.projects.filter(p => p.archived && p.id === about)].map(p => <option key={p.id} value={p.id}>{called(p, state.projects)}</option>)}</select></label>}
        {(ais.length > 1 || ais.length > 0 && !using) && <AiPicker ais={ais.map(a => out.has(a.id) ? { ...a, name: `${a.name} (falta entrar na conta)` } : a)} using={using} disabled={sending || !!answering} onPick={setAi} />}
        <BankPicker chat={chat?.id ?? null} using={using?.id} disabled={sending || !!answering} />
        {using?.facts && <AiQuota key={using.id} of={using} named={ais.length < 2} project={projects.find(p => p.id === (about || place.projectId))} changed={() => void lists()} />}
        {using && !using.facts && <AiCount of={using} changed={`${chat?.messages.length ?? 0} ${!!answering}`} />}
        <small>{toRun ? "Vai para o pedido, e ele continua daí." : !paused && why ? why : noAi ? "Sem uma IA pronta, o Primorion responde só o que ele já sabe, como a situação dos pedidos." : text.length > 7500 ? `${text.length} de 8000 letras.` : <Sees chat={chat} projectId={about || place.projectId || ""} using={using} />}</small></footer>
    </form></div>
    {removing && chat && <Dialog title="Apagar esta conversa?" onClose={() => setRemoving(false)}><div className="stack"><p>“{chat.title}” e tudo o que foi dito nela saem deste computador, e não voltam. Os projetos e os pedidos que nasceram dela continuam.</p>
      <footer className="row end"><button className="ghost" onClick={() => setRemoving(false)}>Voltar</button><button className="danger" disabled={sending} onClick={() => { const gone = chat.id; setRemoving(false); void (async () => { try { await api(`chats/${gone}/remove`, {}); keepWish(`conversa-${gone}`, ""); forget(taskId(gone)); await lists(); move(null); } catch (e) { setError((e as Error).message); } })(); }}>Apagar</button></footer></div></Dialog>}
  </section>;
}

/** What the AI knows of the project, and the cost: always said, and never in the way. */
function Sees({ chat, projectId, using }: { chat: ChatDetail | null; projectId: string; using: ChatAi | undefined }) {
  const { state } = useApp(), p = state.projects.find(x => x.id === projectId), spent = " Cada mensagem usa a cota da sua IA.";
  if (!p) return <>{spent.trim()}</>;
  if (chat?.projectId === p.id ? chat.reads.on : p.allowAgents && !!p.rootPath) { const said = `${using?.readsFolder === false ? using.facts?.place === "computador" || using.facts?.knows.includes(p.id) ? `${using.name} recebe um resumo deste projeto, e não abre a pasta.` : "" : "A IA lê uma cópia da pasta, sem mudar nada."}${spent}`; return <span title={said}>{said}</span>; }
  return <>A IA não vê os arquivos deste projeto. <Ref to={`projetos/${p.id}`}>{p.rootPath ? "Permitir no projeto" : "Escolher a pasta dele"}</Ref></>;
}
/** Nobody can answer yet: the way to the first one, without losing what was written. */
function NoAi({ ais, wrote }: { ais: readonly ChatAi[]; wrote: boolean }) {
  const { state } = useApp(); if (toRenew(state).length) return <Reactivate />;
  const off = ais.length > 0 && ais.some(a => /desligad/.test(a.reason));
  return <div className="notice info talk2-noai" role="status"><p><b>{off ? "As suas IAs estão desligadas." : "Para conversar, ative a sua primeira IA."}</b> {off ? "Ligue uma para ela responder aqui." : "O Primorion usa a conta que você já tem, como a do Claude ou a do ChatGPT."}{wrote && " O que você escreveu fica guardado aqui."}</p><div className="row">{!off && <Go to="configuracoes/ias">Usar uma chave ou o Ollama</Go>}<Go kind="primary" to={off ? "configuracoes/ias" : "comecar/ia"}>{off ? "Ligar uma IA" : "Ativar uma IA"}</Go></div></div>;
}

/** What this conversation knows of the answer that is on its way. */
function Waiting({ of: a, name, at }: { of: NonNullable<ChatDetail["answering"]> | null; name: string; at: number }) {
  const until = a?.doing === "espera" ? a.until : null, what = until ? `Limite por minuto: ${name} continua sozinha em` : a?.doing === "carregando" ? "Abrindo o modelo neste computador. Pode passar de um minuto" : a?.partial ? "Escrevendo a resposta" : a?.steps.at(-1)?.text ?? `${name} está pensando na resposta`;
  return <Wait what={what} at={at} until={until} usual={a?.usual} steps={a?.steps ?? []} before={a?.silent && !a.partial ? `O ${name} não conta os passos dele, só a resposta pronta.` : ""} unknown={a?.silent ? "É a primeira vez aqui, então ainda não sei quanto leva." : ""} />;
}
/** What the click made, and the one thing to do next. */
function Done({ message: m, made, live, last, fresh, busy, send, children }: { message: ChatMessage; made: Made; /** The request, as it is now. */ live: Live | undefined; last: boolean; fresh: boolean; busy: boolean; send: (text: string) => void; children: ReactNode }) {
  const { state } = useApp(), project = state.projects.find(p => p.id === made.projectId), run = state.runs.find(r => r.id === made.runId), isRun = made.kind === "pedido", here = isRun ? run : project, lead = fresh && !m.proposal && !made.goes;
  const open = here && <Go to={`projetos/${made.projectId}`}>Abrir o projeto</Go>;
  return <article className="talk2-done" data-said={m.id} tabIndex={-1} aria-label="Primorion"><Icon name="check" /><div>
    <h3>{isRun ? `Pedido ${made.runId} criado` : project ? `Projeto “${project.name}” criado` : "Projeto criado"}</h3>
    {!isRun && made.folder && <p className="talk2-folder">Fica em <code>{made.folder}</code></p>}
    {isRun ? run && live && <LiveBlock live={live} quiet={last} note={made.warning ?? "Ele está guardado. Comece quando quiser."} /> : made.warning && <p className="notice warn">{made.warning}</p>}
    {!here && <p>{isRun ? "Este pedido não está mais aqui." : "Este projeto não está mais aqui."}</p>}
    {made.goes ? <p>Agora continuo com o que você já tinha pedido: “{made.goes}”.</p>
      : made.next && fresh ? <p>Falta o que você já tinha pedido: “{made.next}”.</p>
      : m.proposal ? m.proposal.state === "aberta" && <p>Você já tinha explicado o primeiro pedido. Confira e, se estiver bom, clique em “Começar agora”.</p>
      : !isRun && lead && project && <p>Agora, diga o que fazer primeiro nele. Escreva aqui embaixo, ou peça uma sugestão.</p>}
    {m.proposal && children}
    {lead && here && (made.next ? <Acts><Act main={!isRun} label="Continuar com isso" does="Envia à IA. Usa uma mensagem da sua cota." disabled={busy} onClick={() => send(made.next!)} /></Acts> : !isRun && <Acts><Act main label="Montar o primeiro pedido" does="A IA sugere um pedido, e você confere antes. Usa uma mensagem da sua cota." disabled={busy} onClick={() => send("Vamos montar o primeiro pedido deste projeto.")} /></Acts>)}
    {here && !isRun && <div className="row">{open}</div>}</div></article>;
}
function MovedLine({ message: m, chat, busy, work }: { message: ChatMessage; chat: ChatDetail; busy: boolean; work: SaidProps["work"] }) {
  const to = m.moved!; return <p className="talk2-moved"><Icon name="folder" /><span>{to.undone ? `Desfeito: a conversa voltou para ${to.fromName}.` : `Agora a conversa é sobre ${to.name}.`}</span>{!to.undone && chat.projectId === to.to && <button type="button" className="ref" disabled={busy} title={`Voltar a conversa para ${to.fromName}`} onClick={() => work("", { undo: m.id })}>Desfazer</button>}</p>;
}
/** The project cannot be opened yet. What is missing is solved here, and the answer comes right after. */
function Closed({ message: m, ais, busy, work }: { message: ChatMessage; ais: readonly ChatAi[]; busy: boolean; work: SaidProps["work"] }) {
  const { state, refresh } = useApp(), [asking, setAsking] = useState(false), b = m.blocked!, project = state.projects.find(p => p.id === b.projectId), ai = ais.find(a => a.id === m.ai), without = <Act label="Responder sem abrir" does="A IA responde sem ver os arquivos." disabled={busy} onClick={() => work("/open", { allow: false })} />;
  return <div className="notice info talk2-problem"><p>{b.why === "permissao" ? `As IAs ainda não têm a sua permissão para abrir “${b.name}”.` : b.why === "pasta" ? `“${b.name}” não tem uma pasta que dê para abrir.` : `${ai?.name ?? "Esta IA"} só sabe o nome de “${b.name}”.`}</p>
    <Acts>{b.why === "permissao" ? <Act main label="Permitir e responder" does="As IAs passam a ler este projeto e a trabalhar em uma cópia dele. Você muda isso na tela do projeto." disabled={busy} onClick={() => { work("/open", { allow: true }); setTimeout(() => void refresh(), 600); }} /> : b.why === "resumo" && ai && project && <Act main label="Ver o que iria no resumo" does="Nada é enviado antes de você permitir." disabled={busy} onClick={() => setAsking(true)} />}{without}</Acts>
    {b.why === "pasta" && project && <div className="row"><Go to={`projetos/${project.id}`}>Escolher a pasta do projeto</Go></div>}
    {asking && ai && project && <Consent ai={ai} project={project} onClose={() => setAsking(false)} onDone={() => { setAsking(false); work("/open", { allow: false }); }} />}</div>;
}
/** The conversation always has a way to go on. When the AI gave none, these are of the program, in turns. */
const NEXT = (name: string | null): readonly string[] => name ? [`Montar um pedido para ${name}`, "O que dá para melhorar primeiro?", "Explique as partes principais em poucas linhas", "O que está esperando por mim neste projeto?", "Que riscos você vê hoje?", "Sugira uma funcionalidade nova"] : ["Tenho uma ideia de projeto novo", "Quero mudar um projeto que já tenho", "O que está esperando por mim agora?", "Explique isso com um exemplo", "Resuma o que falamos até aqui"];
function Next({ message: m, chat, busy, send }: { message: ChatMessage; chat: ChatDetail; busy: boolean; send: (text: string) => void }) {
  const { state, go } = useApp();
  const pool = NEXT(chat.projectName).filter(t => !chat.messages.some(x => x.author === "voce" && x.text === t)), at = chat.messages.filter(x => x.author === "ia").length * 3 - 3, mine = m.ideas?.length ? m.ideas : pool.length ? [...new Set([0, 1, 2].map(i => pool[(at + i) % pool.length]!))] : [];
  return mine.length ? <div className="talk2-next" role="group" aria-label="Continuar a conversa"><small>Para continuar, clique em uma ou escreva abaixo:</small><div className="row">{mine.map(t => { const to = placeSaid(state, t); return to !== null ? <button key={t} type="button" className="talk2-pick talk2-goes" title="Abre a tela. Não usa a sua cota." onClick={() => go(to)}>{t}<Icon name="forward" /></button> : <button key={t} type="button" className="talk2-pick" disabled={busy} title="Envia esta mensagem à IA" onClick={() => send(t)}>{t}</button>; })}</div></div> : null;
}
type SaidProps = Readonly<{ live?: Live | undefined; message: ChatMessage; chat: ChatDetail; ais: readonly ChatAi[]; busy: boolean; last: boolean; /** Nobody said anything after it. */ fresh: boolean; summary: boolean; send: (text: string) => void; work: (way: string, body: object) => void; retry: (ai?: string) => void; changed: (chat: ChatDetail) => void }>;
function Said({ live, message: m, chat, ais, busy, last, fresh, summary, send, work, retry, changed }: SaidProps) {
  const [more, setMore] = useState(false), name = ais.find(a => a.id === m.ai)?.name ?? "IA", body = useMemo(() => <Markdown text={m.text} />, [m.text]);
  const asked = chat.messages.findLast(x => x.author === "voce" && x.id < m.id)?.files?.filter(f => f.kind !== "texto") ?? [], others = ais.filter(a => a.ready && a.id !== m.ai && !refusal(a, asked));
  const offer = m.proposal && <Offer chat={chat} message={m} proposal={m.proposal} busy={busy} send={send} changed={changed} />;
  const what = m.made ? <Done message={m} made={m.made} live={live} last={last} fresh={fresh} busy={busy} send={send}>{offer}</Done> : m.quick ? <Quickly message={m} last={last} busy={busy} ask={() => work("/retry", { ask: true })} /> : m.author === "primorion" ? <Event>{m.text}</Event>
    : m.author === "voce" ? <Mine text={m.text} files={m.files?.length ? <SentFiles chat={chat.id} files={m.files} /> : undefined}>{m.hidden && <small>Tirei daqui o que parecia uma senha ou chave. Ela não foi guardada nem enviada.</small>}</Mine>
    : <article className="talk2-ai" aria-label={name} aria-busy={m.state === "respondendo"}>
      {m.moved && <MovedLine message={m} chat={chat} busy={busy} work={work} />}
      {m.state === "respondendo" ? <>{chat.answering && <Meanwhile of={chat.answering} />}{chat.answering?.partial && <div className="talk2-text" aria-live="off"><Markdown text={chat.answering.partial} /></div>}<Waiting of={chat.answering} name={name} at={m.at} /></>
        : m.problem ? <Problem text={m.problem.text} stopped={m.state === "parada"} last={last} name={name} others={others} carries={asked.length ? `, com ${asked.length > 1 ? "os anexos" : "o anexo"} desta pergunta` : ""} at={m.at} busy={busy} signIn={m.problem.signIn} account={m.problem.kind === "conta"} again={retry} />
        : m.blocked ? last ? <Closed message={m} ais={ais} busy={busy} work={work} /> : <small>“{m.blocked.name}” não foi aberto.</small>
        : <>{m.text && <div className="talk2-text">{body}</div>}{m.note && <small className="talk2-note">{m.note}</small>}
          {!!m.questions?.length && <Ask questions={m.questions} open={fresh} busy={busy} send={send} />}
          {offer}</>}
      {m.state === "pronta" && !m.blocked && <Foot who={name} ms={m.ms} text={m.text}>{m.ms !== null && <button type="button" className="talk2-copy" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Fechar detalhes" : "Ver detalhes"}</button>}{last && <Deeper message={m} ais={ais} busy={busy} again={() => work("/retry", { more: true })} />}</Foot>}
      {m.state === "pronta" && more && <div className="talk2-more">{!!m.steps?.length && <ol>{m.steps.map((s, i) => <li key={i}><Icon name="check" /><span>{s.text}</span><small>{length(s.ms)}</small></li>)}</ol>}<Spent message={m} />
        <p>{m.tokens !== null ? `Esta resposta usou ${tokens(m.tokens)} da sua cota.` : "A IA não informou quanto esta resposta usou da sua cota."}{chat.tokens > (m.tokens ?? 0) && ` A conversa toda, ${tokens(chat.tokens)}${chat.unknown ? ", fora o que a IA não informou" : ""}.`} Token é um pedaço de palavra: é assim que as IAs medem o que leem e escrevem.</p></div>}
      {last && m.state === "pronta" && !m.blocked && <Faster message={m} ais={ais} />}
      {last && m.state === "pronta" && !m.blocked && !m.questions?.length && (!m.proposal || m.proposal.kind === "tela") && <Next message={m} chat={chat} busy={busy} send={send} />}
    </article>;
  return <>{what}{summary && <p className="talk2-cut"><span>Daqui para cima, a IA recebe um resumo. Você continua vendo tudo.</span></p>}</>;
}
