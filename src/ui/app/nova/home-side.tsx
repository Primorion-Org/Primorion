/** The column of the conversations, at the left as in every other AI: the only one of the program. What is running now stays on top of the list. */
import { useEffect, useState } from "react";
import type { ChatList, ChatSummary } from "../../../chat/chats.ts";
import type { RunSummary, State } from "../api.ts";
import { duration, Go, projectName, useApp } from "../ui.tsx";
import { useWatch } from "./activity.ts";
import { doing, Mark, StepDashes, waitOf } from "./common.tsx";
import { Icon } from "./icons.tsx";
import { Spinner } from "./motion.tsx";

const NUMBERS = ["", "Uma coisa espera", "Duas coisas esperam", "Três coisas esperam", "Quatro coisas esperam", "Cinco coisas esperam", "Seis coisas esperam", "Sete coisas esperam", "Oito coisas esperam", "Nove coisas esperam", "Dez coisas esperam"], PAGE = 30;
export const countWaiting = (n: number) => NUMBERS[n] ?? `${n} coisas esperam`;
/** Today, the hour. Yesterday, the word. Before, the day. */
export const when = (at: number, now: number) => { const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000); return days < 1 ? `hoje, ${new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : days === 1 ? "ontem" : new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };
export const owner = (state: State, run: RunSummary) => state.projects.find(p => p.id === run.projectId) ?? { id: run.projectId, name: projectName(state.projects, run.projectId) };
/** What is on this screen is not said again in the corner. */
export const Watched = ({ id }: { id: string }) => { useWatch(id); return null; };
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Side({ list, open, over, onPick, onHide, onHalt }: { list: ChatList | null; open: string | null; /** It is over the conversation: Esc and a click outside close it. */ over: boolean; onPick: (id: string | null) => void; onHide: () => void; onHalt: (run: RunSummary) => void }) {
  const { state, go } = useApp(), [search, setSearch] = useState(""), [most, setMost] = useState(PAGE), working = state.runs.filter(r => r.working), waiting = state.runs.filter(waitOf), chats = list?.chats ?? [], found = chats.filter(c => plain(`${c.title} ${c.projectName ?? ""} ${c.last}`).includes(plain(search.trim())));
  const mark = (c: ChatSummary) => { const p = state.projects.find(x => x.id === c.projectId); return p ? <Mark project={p} /> : <span className="inicio-icon"><Icon name="chat" /></span>; };
  useEffect(() => { if (!over) return; const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".modal-layer")) { e.preventDefault(); onHide(); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, [over]);
  return <>{over && <div className="inicio-veil" aria-hidden="true" onClick={onHide} />}<div role="complementary" className="inicio-side" aria-label="Conversas"><header><h2>Conversas</h2><button aria-label="Esconder as conversas" title="Esconder esta coluna" onClick={onHide}><Icon name="menu" /></button></header>
    <button className="secondary" onClick={() => onPick(null)}><Icon name="plus" />Nova conversa</button>
    {open && waiting.map(run => <Watched key={run.id} id={`execucao-${run.id}`} />)}{open && waiting.length > 0 && <button className="inicio-talk" onClick={() => onPick(null)}><span className="inicio-icon"><i className="mold-dot mold-warn" /></span><span><b>{countWaiting(waiting.length)} você</b><small>Voltar para a abertura do dia</small></span></button>}
    {working.length > 0 && <><h3>Rodando agora</h3>{working.slice(0, 2).map(run => <article key={run.id} className="inicio-going"><Watched id={`execucao-${run.id}`} /><div><Mark project={owner(state, run)} /><p><b title={run.title}>{run.title}</b><small>{run.going?.queued ? "Esperando a vez da IA" : `${doing(run)}${run.going?.at ? `. ${duration(state.now - run.going.at)}` : ""}`}</small></p></div><StepDashes run={run} />
      <footer><button className="secondary" aria-label={`Acompanhar: ${run.title}`} onClick={() => go(`execucoes/${run.id}`)}>Acompanhar<Icon name="forward" /></button><button className="secondary" aria-label={`Interromper: ${run.title}`} title="Pergunta antes" onClick={() => onHalt(run)}>Interromper</button></footer></article>)}{working.length > 2 && <Go to="execucoes/andando">Ver os {working.length} que estão andando</Go>}</>}
    <h3>Recentes</h3>{chats.length > 5 && <input type="search" aria-label="Buscar nas conversas" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} />}
    {chats.length ? <nav aria-label="Conversas recentes">{found.slice(0, most).map(c => <button key={c.id} className="inicio-talk" aria-current={c.id === open ? "true" : undefined} title={c.title} onClick={() => onPick(c.id)}>{mark(c)}<span><b>{c.title}</b><small>{c.answering ? <><Spinner /> Respondendo agora</> : `${when(c.updatedAt, state.now)}${c.projectName ? `, ${c.projectName}` : ""}`}</small></span></button>)}</nav> : <p>{list ? "As suas conversas ficam guardadas aqui, para rever e continuar." : "Abrindo as conversas."}</p>}
    {!!chats.length && !found.length && <p>Nenhuma conversa com isso.</p>}{found.length > most && <button type="button" className="secondary" onClick={() => setMost(most + PAGE)}>Mostrar mais conversas</button>}</div></>;
}
