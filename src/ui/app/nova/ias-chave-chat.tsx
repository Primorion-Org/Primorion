/** What the conversation says about an AI by key or of this computer: what goes to it, how much was used, and the yes of each project. */
import { AIS } from "../../../catalog/ais.ts";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { ChatAi, ChatDetail } from "../../../chat/chats.ts";
import type { Project } from "../../../catalog/registry.ts";
import { keyedAi } from "../../../chat/providers.ts";
import { readsWhat } from "../../../chat/visao.ts";
import { api } from "../api.ts";
import type { AiUse } from "../../../chat/usage.ts";
import { Dialog, Go } from "../ui.tsx";
import { Bar, lineText, renewsAt, tightest, Used } from "./ias-chave-quota.tsx";
import { Skeleton } from "./motion.tsx";

type Answerer = Pick<ChatAi, "id" | "name" | "facts" | "sees">;
/** The choice of who answers. The ones that only converse are apart, by where they are. */
export function AiPicker({ ais, using, disabled, onPick }: { ais: readonly Answerer[]; using: Answerer | undefined; disabled: boolean; onPick: (id: string) => void }) {
  const groups = ([["Conversam e programam", undefined], ["Só conversam, pela internet", "chave"], ["Só conversa, neste computador", "computador"]] as const).map(([label, place]) => [label, ais.filter(a => a.facts?.place === place)] as const).filter(([, list]) => list.length), reads = (a: Answerer | undefined) => a?.sees ? `${a.name} ${readsWhat(a.sees)} que você anexar` : undefined, option = (a: Answerer) => <option key={a.id} value={a.id} title={reads(a)}>{a.name}{a.sees && a.id !== using?.id ? " · lê imagem" : ""}</option>;
  return <label><span>Quem responde</span><select className="aik-who" value={using?.id ?? ""} title={reads(using)} disabled={disabled} onChange={e => onPick(e.target.value)}>{!using && <option value="" disabled>Escolha</option>}{groups.length > 1 || groups[0]?.[1][0]?.facts ? groups.map(([label, list], n) => <Fragment key={label}>{n > 0 && <hr />}<optgroup label={label}>{list.map(option)}</optgroup></Fragment>) : ais.map(option)}</select></label>;
}
/** The use of today in one line. The rest opens with a click. */
export function AiQuota({ of: ai, named, project, changed }: { of: ChatAi; /** Nothing beside says who answers. */ named: boolean; project: Project | undefined; changed: () => void }) {
  const [open, setOpen] = useState(false), [asking, setAsking] = useState(false), box = useRef<HTMLSpanElement>(null), f = ai.facts!, q = f.quota;
  useEffect(() => { if (!open) return; const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }; addEventListener("pointerdown", out); addEventListener("keydown", key, true); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key, true); }; }, [open]);
  const top = q && tightest(q);
  return <span className="aik-chip" ref={box}><button type="button" aria-expanded={open} title={`Uso e regras: ${ai.name}`} onClick={() => setOpen(!open)}>{q && top ? <>{top.limit ? <Bar line={top} level={q.level} /> : null}{named ? `${ai.name}, hoje` : "Hoje"}: {lineText(top)}</> : `${named ? `${ai.name}, neste` : "Neste"} computador, sem limite`}</button>
    {open && <span className="aik-panel" role="group" aria-label={`Uso de hoje: ${ai.name}`}><span><b>{ai.name}</b><br />{f.model}. Só conversa: não abre pastas nem programa.</span>{q ? <Used of={q} /> : null}<span>{f.care}</span>{mayAsk(ai, project) && <span>Só sabe o nome de “{project!.name}”.<br /><button type="button" className="secondary" onClick={() => { setOpen(false); setAsking(true); }}>Ver o que iria no resumo</button></span>}<span><Go to="configuracoes/ias">Ajustar</Go></span></span>}
    {asking && project && <Consent ai={ai} project={project} onClose={() => setAsking(false)} onDone={() => { setAsking(false); changed(); }} />}</span>;
}
/** The same line for the programs, that do not say their limit: what the Primorion counted. */
export function AiCount({ of: ai, changed }: { of: ChatAi; /** Counts again when it changes. */ changed: unknown }) {
  const [use, setUse] = useState<AiUse | null>(null);
  useEffect(() => { let live = true; void api<{ ais: AiUse[] }>("ais/usage").then(v => { if (live) setUse(v.ais.find(a => a.id === ai.id) ?? null); }, () => {}); return () => { live = false; }; }, [ai.id, changed]);
  return use ? <span className="aik-count" title={`${ai.name} não informa o limite. Esta é a conta do Primorion, só do que saiu daqui.`}>Hoje: {use.messages} {use.messages === 1 ? "mensagem" : "mensagens"}, {use.tokens.toLocaleString("pt-BR")} tokens. Limite não informado.</span> : null;
}
/** A service by key, and a project that the AIs may know, without its yes yet. */
const mayAsk = (ai: ChatAi, project: Project | undefined) => ai.facts?.place === "chave" && !!project?.rootPath && project.allowAgents && !ai.facts.knows.includes(project.id);
const later = (id: string) => `primorion-resumo-depois-${id}`, put = (id: string) => { try { return localStorage.getItem(later(id)) === "1"; } catch { return false; } };
/** Only tells, and leaves by itself, as the ones of the corner. The mouse over it, or the keyboard in it, keeps it. */
function Passing({ children }: { children: ReactNode }) {
  const [gone, setGone] = useState(false), [held, setHeld] = useState(false);
  useEffect(() => { if (held) return; const t = setTimeout(() => setGone(true), 14_000); return () => clearTimeout(t); }, [held]);
  return gone ? null : <div className="aik-passing" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>{children}</div>;
}
/** One notice at a time, above the field: the most important one before this message leaves. */
export function BeforeSending({ using, chat, project, busy, changed }: { using: ChatAi | undefined; chat: ChatDetail | null; project: Project | undefined; busy: boolean; changed: () => void }) {
  const key = `${using?.id}-${project?.id}`, [hidden, setHidden] = useState(""), [asking, setAsking] = useState(false), f = using?.facts, q = f?.quota;
  if (!using) return null;
  const outside = f?.place === "chave", before = chat?.ai && chat.ai !== using.id && chat.messages.some(m => m.author === "voce"), sent = chat?.messages.flatMap(m => m.files ?? []) ?? [];
  if (before) return <Passing key={`${chat.id} ${using.id}`}><div className={`aik-ask ${outside ? "aik-warn" : ""}`} role="status"><p><b>Agora quem responde é {using.name}.</b> Pode continuar aqui: para entender o assunto, ela recebe o que já foi dito nesta conversa{sent.some(x => x.kind === "texto") && ", com os textos anexados"}.{sent.some(x => x.kind !== "texto") && " As imagens e os PDFs de antes não vão: se ela precisar de um, anexe de novo."} {f?.place === "computador" ? "Tudo fica neste computador." : `(Isso vai também ${f ? f.sentTo : AIS.find(a => a.id === using.id)?.sentTo ?? `para a empresa do ${using.name}`}. Se há algo que você não quer mandar, comece outra conversa.)`}</p></div></Passing>;
  if (q?.level === "acabou") return <div className="aik-ask aik-warn" role="status"><p><b>{q.lines.some(l => l.source === "servico") ? "A cota de hoje acabou." : "Pela conta do Primorion, a cota de hoje acabou."}</b> {renewsAt(q)} A mensagem pode não passar. Você pode esperar ou escolher outra IA.</p></div>;
  if (q?.level === "perto") return <div className="aik-ask aik-warn" role="status"><p><b>Perto do limite de hoje.</b> {q.tight || `${lineText(tightest(q))}. ${renewsAt(q)}`}</p></div>;
  if (!project || !mayAsk(using, project) || hidden === key || put(key)) return null;
  return <><div className="aik-ask"><p>{using.name} só sabe o nome de “{project.name}”. Com um resumo dele, as respostas ficam melhores.</p><span className="row"><button type="button" className="secondary" disabled={busy} onClick={() => setAsking(true)}>Ver o que vai</button><button type="button" className="ghost" onClick={() => { try { localStorage.setItem(later(key), "1"); } catch { /* it holds until the screen closes */ } setHidden(key); }}>Agora não</button></span></div>
    {asking && <Consent ai={using} project={project} onClose={() => setAsking(false)} onDone={() => { setAsking(false); changed(); }} />}</>;
}
export function Consent({ ai, project, onClose, onDone }: { ai: ChatAi; project: Project; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState<string | null>(null), [error, setError] = useState(""), [working, setWorking] = useState(false), f = ai.facts!;
  const look = () => { if (text === null) void api<{ text: string }>(`ais/digest/${project.id}`).then(v => setText(v.text), e => setError((e as Error).message)); };
  const allow = async () => { setWorking(true); setError(""); try { await api(`ais/keyed/${ai.id}/projects`, { projectId: project.id, allow: true }); onDone(); } catch (e) { setError((e as Error).message); setWorking(false); } };
  return <Dialog title={`Enviar o resumo de “${project.name}”?`} onClose={onClose}><div className="stack aik-box"><p>Vai <b>{f.sentTo}</b>, pela internet, a cada mensagem sobre este projeto.</p>
    <section><h3>O que vai</h3><ul className="bullets"><li>Os textos de README, AGENTS e CLAUDE, com senhas e chaves tiradas.</li><li>Os nomes das pastas.</li><li>As descrições do projeto e das funcionalidades, os pedidos e o que as etapas contaram.</li></ul></section>
    <section><h3>O que não vai</h3><p>O código e os outros arquivos.</p></section>
    <details onToggle={e => { if (e.currentTarget.open) look(); }}><summary>Ver o texto dos documentos</summary>{text === null ? !error && <Skeleton rows={3} /> : <div className="aik-preview" tabIndex={0}>{text || "Nenhum documento encontrado."}</div>}</details>
    <p className="notice warn"><b>O que {ai.name} faz com isso:</b> {keyedAi(ai.id)?.facts.training.text ?? "não informado na página oficial."}</p>{error && <p className="notice bad" role="alert">{error}</p>}
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Agora não</button><button type="button" className="primary" disabled={working} onClick={() => void allow()}>Permitir neste projeto</button></footer><small className="muted">Vale só para este projeto e para {ai.name}. Você muda em Configurações, IAs.</small></div></Dialog>;
}
