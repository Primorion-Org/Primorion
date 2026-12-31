/** What the AI proposes inside a conversation: a card, and only a click of the person makes it. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PartKind } from "../../../../catalog/parts.ts";
import { sameName } from "../../../../catalog/request.ts";
import type { Accepted, ChatDetail, ChatMessage, Proposal, TestPlan } from "../../../../chat/chats.ts";
import { api, ApiError } from "../../api.ts";
import { Area, Go, Input, Lacks, Ref, Select, useApp } from "../../ui.tsx";
import { Act, Acts } from "../chat-acts.tsx";
import { NewRun } from "../feature.tsx";
import { FolderPicker } from "../folder.tsx";
import { Icon } from "../icons.tsx";

const WHAT: readonly (readonly [PartKind, string])[] = [["completo", "Um programa ou site completo"], ["front", "Só as telas"], ["back", "Só a parte que as telas usam"], ["banco", "Um banco de dados"], ["documentos", "Documentos"], ["outro", "Outra coisa"]];
type OfferProps<T extends Proposal> = Readonly<{ chat: ChatDetail; message: ChatMessage; proposal: T; busy: boolean; send: (text: string) => void; changed: (chat: ChatDetail) => void }>;
export function Offer(props: OfferProps<Proposal>) {
  const { proposal } = props;
  if (proposal.kind === "tela") return <div className="row"><Go to={proposal.path}>{`Abrir ${proposal.label}`}</Go></div>;
  if (proposal.state === "trocada") return <details className="talk2-old"><summary>{proposal.kind === "projeto" ? `Proposta anterior: projeto “${proposal.name}”` : `Proposta anterior: “${proposal.title}”`}</summary><p className="pre">{proposal.kind === "projeto" ? proposal.description : proposal.objective}</p></details>;
  return proposal.kind === "projeto" ? <NewProject {...props} proposal={proposal} /> : <NewRequest {...props} proposal={proposal} />;
}
/** Accepts, and tells apart what the person has to solve. */
function useAccept({ chat, message, changed }: OfferProps<Proposal>) {
  const { refresh } = useApp(), [working, setWorking] = useState(false), [refused, setRefused] = useState<Readonly<{ text: string; data: Record<string, any> }> | null>(null);
  const accept = async (body: object) => {
    setWorking(true); setRefused(null);
    try { const done = await api<Accepted>(`chats/${chat.id}/proposals/${message.id}/accept`, body); await refresh(); changed(done.chat); return done; }
    catch (e) { setRefused({ text: (e as Error).message, data: e instanceof ApiError ? e.data ?? {} : {} }); return null; } finally { setWorking(false); }
  };
  return { accept, working, refused, setRefused };
}
/** What was accepted takes one line. What it was stays inside. */
const Kept = ({ label, children }: { label: string; children: ReactNode }) => <details className="talk2-old talk2-kept"><summary><Icon name="check" /><span>{label}</span></summary><div>{children}</div></details>;
const After = ({ children }: { children: string }) => <p className="talk2-after"><Icon name="forward" /><span>Depois, a IA continua sozinha com o que você já pediu: “{children}”. Usa mais uma mensagem da sua cota, e dá para parar.</span></p>;
function NewProject(props: OfferProps<Extract<Proposal, { kind: "projeto" }>>) {
  const { proposal: p, busy } = props, { state } = useApp(), { accept, working, refused, setRefused } = useAccept(props), root = state.settings.projectsRoot ?? "";
  const [name, setName] = useState(p.name), [description, setDescription] = useState(p.description), [folder, setFolder] = useState(p.folder), [content, setContent] = useState<PartKind>(p.content), [inside, setInside] = useState(root), [allow, setAllow] = useState(true), [editing, setEditing] = useState(false), [picking, setPicking] = useState(false);
  const made = p.state === "aceita", project = state.projects.find(x => x.id === p.result?.projectId), separator = inside.includes("\\") ? "\\" : "/", twin = made ? undefined : state.projects.find(x => sameName(x.name, name)), lacks = [!inside && "onde guardar", !name.trim() && "o nome", !folder.trim() && "o nome da pasta"];
  // The folder refused is the one thing to change, so its box opens.
  useEffect(() => { if (refused?.data.taken) setEditing(true); }, [refused]);
  if (picking) return <FolderPicker start={inside} onClose={() => setPicking(false)} onPick={path => { setInside(path); setRefused(null); setPicking(false); }} />;
  if (made) return <Kept label={`Projeto “${p.name}” criado`}>{p.description && <p className="pre" data-copy>{p.description}</p>}<p>{WHAT.find(([k]) => k === p.content)?.[1]}</p>{project ? <Ref to={`projetos/${project.id}`}>Abrir o projeto</Ref> : <p>Este projeto não está mais aqui.</p>}</Kept>;
  return <section className="talk2-offer" aria-label={`Projeto novo: ${p.name}`}><header><Icon name="folder" /><div><small>Projeto novo</small><h3>{name || p.name}</h3></div></header>
    {editing ? <div className="talk2-form"><Input label="Nome" value={name} onChange={setName} max={120} /><Area label="O que é" value={description} onChange={setDescription} max={1500} rows={4} /><div className="talk2-two"><Input label="Nome da pasta" value={folder} onChange={setFolder} max={120} /><Select label="O que vai ter" value={content} onChange={setContent} options={WHAT} /></div></div>
      : <>{description && <p className="pre" data-copy>{description}</p>}<dl><div><dt>O que vai ter</dt><dd>{WHAT.find(([k]) => k === content)?.[1]}</dd></div></dl></>}
    <div className="talk2-where"><Icon name="folder" /><p>{inside ? <><span>Vai ficar em</span><code>{`${inside.replace(/[\\/]$/, "")}${separator}${folder}`}</code></> : <span>Escolha em qual pasta do computador ele vai ficar.</span>}</p><button type="button" className="secondary" onClick={() => setPicking(true)}>{inside ? "Mudar o lugar" : "Escolher a pasta"}</button></div>
        <label className="check"><input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} />Permitir que as IAs trabalhem nele, sempre em uma cópia</label>
        {p.first ? <p className="talk2-after"><Icon name="forward" /><span>Depois de criar, já mostro o pedido “{p.first.title}” para você conferir.</span></p> : p.then && <After>{p.then}</After>}
        {twin && <p className="notice info">Já existe um projeto chamado “{twin.name}”. Dois nomes iguais confundem nas listas.</p>}
        {refused && <p className="notice warn" role="alert">{refused.text}</p>}
        <Lacks of={lacks} />
        <Acts><Act main label={working ? "Criando…" : "Criar projeto"} does="Cria a pasta, um README com esta descrição e o projeto. Nada mais." disabled={busy || working || lacks.some(Boolean)} onClick={() => void accept({ name, description, folder, content, inside, allowAgents: allow })} />
          <Act label={editing ? "Fechar a edição" : "Mudar nome ou pasta"} does={editing ? "O que você mudou continua aqui no cartão." : "Edite também a descrição e o que ele vai ter."} aria-expanded={editing} onClick={() => setEditing(!editing)} /></Acts>
  </section>;
}
/** Four lines, and the rest with a click. The button only appears when there is a rest. */
function Short({ text }: { text: string }) {
  const box = useRef<HTMLParagraphElement>(null), [all, setAll] = useState(false), [more, setMore] = useState(false);
  useEffect(() => { const e = box.current!, look = () => { if (!all) setMore(e.scrollHeight > e.clientHeight + 2); }, watch = new ResizeObserver(look); watch.observe(e); return () => watch.disconnect(); }, [all, text]);
  return <div className="talk2-short"><p ref={box} className={`pre ${all ? "" : "talk2-clamp"}`} data-copy>{text}</p>{more && <button type="button" className="ref" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Ver menos" : "Ver tudo"}</button>}</div>;
}
const codes = (all: readonly string[]) => all.map((c, i) => <span key={c}>{i ? i === all.length - 1 ? " e " : ", " : ""}<code>{c}</code></span>);
/** How it will be tested, said before the click. It only asks when there is a real doubt. */
function Tests({ plans, picked, off, pick }: { plans: readonly TestPlan[]; picked: Readonly<Record<string, string>>; off: boolean; pick: (partId: string, language: string) => void }) {
  const [open, setOpen] = useState(""), alone = useApp().state.settings.pace === "fim";
  return <div className="talk2-tests">{plans.map(p => { const mine = p.choices.find(c => c.language === picked[p.partId]), language = mine?.language ?? p.language, commands = mine?.commands ?? p.commands, where = plans.length > 1 ? ` em ${p.name}` : "";
    return p.state === "duvida" && !mine ? <fieldset key={p.partId}><legend>Encontrei mais de uma linguagem{where}. Com qual devo testar?</legend><div className="row">{p.options.map(o => <button key={o.language} type="button" className="talk2-pick" disabled={off} onClick={() => pick(p.partId, o.language)}>{o.language}</button>)}</div></fieldset>
      : <div key={p.partId}><p><b>Como vou testar{where}:</b> {commands.length ? <>{language && `${language}, com `}{codes(commands)}. {alone ? "Rodam sem perguntar, como você escolheu em “Só no fim”." : "Peço a sua autorização antes de rodar."}</> : "as IAs escolhem a linguagem no plano, e eu olho a pasta de novo antes de testar."} <button type="button" className="ref" disabled={off} aria-expanded={open === p.partId} onClick={() => setOpen(open === p.partId ? "" : p.partId)}>Mudar</button></p>
        {open === p.partId && <label><span>Linguagem</span><select value={language} disabled={off} onChange={e => { pick(p.partId, e.target.value); setOpen(""); }}>{!p.choices.some(c => c.language === language) && <option value={language}>{commands.length ? "A que está no projeto" : "As IAs escolhem"}</option>}{p.choices.map(c => <option key={c.language}>{c.language}</option>)}</select></label>}</div>; })}</div>;
}
function NewRequest(props: OfferProps<Extract<Proposal, { kind: "pedido" }>>) {
  const { proposal: p, busy, chat, message } = props, { state } = useApp(), { accept, working, refused, setRefused } = useAccept(props), [plans, setPlans] = useState<readonly TestPlan[] | null>(null), [picked, setPicked] = useState<Readonly<Record<string, string>>>({}), [box, setBox] = useState(false), made = p.state === "aceita", run = state.runs.find(r => r.id === p.result?.runId), existing = typeof refused?.data.existing === "string" ? refused.data.existing as string : "", off = busy || working, lacks = !!plans?.some(t => t.state === "duvida" && !picked[t.partId]), tests = Object.keys(picked).length ? { tests: picked } : {};
  // Asked once, with the card open. Without an answer the click still works: the same look is made there.
  useEffect(() => { if (made) return; let live = true; void api<{ tests: readonly TestPlan[] }>(`chats/${chat.id}/proposals/${message.id}/tests`).then(r => { if (live) setPlans(r.tests); }, () => { if (live) setPlans([]); }); return () => { live = false; }; }, [made, chat.id, message.id]);
  const about = <><dl><div><dt>Onde</dt><dd>{p.projectName}{p.moduleName && `, em “${p.moduleName}”`}{!p.moduleName && p.partNames.length > 0 && (state.projects.find(x => x.id === p.projectId)?.parts.length ?? 0) > 0 && `, em ${p.partNames.join(" e ")}`}</dd></div>{p.documents && <div><dt>Entrega</dt><dd>Só documentos</dd></div>}</dl>
    <Short text={p.objective} />{!!p.criteria.length && <div data-copy><b>Pronto quando</b><ul>{p.criteria.map(c => <li key={c}>{c}</li>)}</ul></div>}</>;
  if (made) return <Kept label={`Pedido “${p.title}” criado`}>{about}{run ? <Ref to={`execucoes/${run.id}`}>Abrir o pedido</Ref> : <p>Este pedido não está mais aqui.</p>}</Kept>;
  return <section className="talk2-offer" aria-label={`Pedido: ${p.title}`}><header><Icon name="play" /><div><small>Pedido pronto para começar</small><h3>{p.title}</h3></div></header>
    {about}
    {!!plans?.length && <Tests plans={plans} picked={picked} off={off} pick={(part, language) => { setRefused(null); setPicked({ ...picked, [part]: language }); }} />}
    {p.then && <After>{p.then}</After>}
    {refused && <div className="notice warn talk2-problem" role="alert"><p>{refused.text}</p>{existing && <><Acts><Act label="Criar assim mesmo" does="Ficam dois pedidos parecidos, e este já começa." disabled={off} onClick={() => void accept({ start: true, again: true, ...tests })} /></Acts><div className="row"><Go to={`execucoes/${existing}`}>{`Abrir o pedido ${existing}`}</Go></div></>}</div>}
        <Acts>{refused?.data.box ? <Act main label="Completar o pedido" does="Abre o pedido para você preencher o que falta." disabled={off} onClick={() => setBox(true)} />
          : <Act main label={working ? "Criando…" : "Começar agora"} does="As IAs já começam a trabalhar em uma cópia, com a sua cota." disabled={off || !!existing || lacks} onClick={() => void accept({ start: true, ...tests })} />}
          {!refused && <Act label="Salvar sem começar" does="Fica em Pedidos. Você começa quando quiser." disabled={off || lacks} onClick={() => void accept({ start: false, ...tests })} />}
          {!refused?.data.box && <Act label="Mudar o pedido" does="Edite o texto e o que precisa ficar pronto." disabled={off} onClick={() => setBox(true)} />}</Acts>
        <small>Nada muda na pasta do projeto sem você aprovar.</small>
    {box && <NewRun projectId={p.projectId} moduleId={p.moduleId} {...(p.documents ? { start: "documentos" as const } : {})} seed={{ title: p.title, objective: p.objective, criteria: p.criteria.join("\n") }} onMade={made => { void accept({ runId: made.id }); }} onClose={() => { setBox(false); setRefused(null); }} />}
  </section>;
}
