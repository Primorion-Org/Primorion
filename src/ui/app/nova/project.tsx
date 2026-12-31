import { useEffect, useRef, useState, type ReactNode } from "react";
import { projectParts } from "../../../catalog/parts.ts";
import { api, type Landing, type Project, type ProjectContext, type RepositoryState, type Run, type RunDetail, type RunSummary } from "../api.ts";
import type { ChatSummary } from "../../../chat/chats.ts";
import { someOf } from "../../../telemetry/secret-files.ts";
import { OPEN, ProjectForm } from "../projects.tsx";
import { NewRun } from "./feature.tsx";
import { Badge, Dialog, duration, Go, Head, isLive, useApp } from "../ui.tsx";
import { ago, doing, Mark, waitOf } from "./common.tsx";
import { Chat } from "./chat-door.tsx";
import { Box } from "./conversa/campo.tsx";
import { DocsDoor, leaveDocs } from "./docs-door.tsx";
import { keepWish, readWish } from "./draft.ts";
import { Trace } from "./etapas.tsx";
import { Features, featuresOf } from "./features.tsx";
import { useFoot } from "./foot.ts";
import { Icon, type IconName } from "./icons.tsx";
import { Spinner } from "./motion.tsx";
import { ImageBox } from "./project-new.tsx";
import { bodyOf, changesOf, ProjectSetup, SaveBar, setupOf, type Setup } from "./project-setup.tsx";
import { looseErrors, SitBlocks, SitPill, situationOf } from "./situacao.tsx";
import "./pedido.css";

type Tab = "resumo" | "conversa" | "funcionalidades" | "documentos" | "configurar";
const files = (n: number) => n === 1 ? "1 arquivo mudou" : `${n} arquivos mudaram`;
/** The four ways of leaving to the files. In the first tab, all in sight; in the others, one button. */
const WAYS: Readonly<Record<string, IconName>> = { workspace: "layers", editor: "code", terminal: "terminal", folder: "folder" };
function OpenIn({ project, slim = false }: { project: Project; slim?: boolean }) {
  const { act, busy } = useApp(), box = useRef<HTMLDetailsElement>(null);
  useEffect(() => { const shut = (e: Event) => { if (box.current?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current.contains(e.target as Node))) box.current.open = false; }; addEventListener("pointerdown", shut); addEventListener("keydown", shut); return () => { removeEventListener("pointerdown", shut); removeEventListener("keydown", shut); }; }, []);
  const all = <div className="ped-ways">{OPEN.map(([target, label, does]) => <button key={target} type="button" aria-label={label} title={does} disabled={busy} onClick={() => { if (box.current) box.current.open = false; void act(() => api(`projects/${project.id}/open`, { in: target }), `Abrindo: ${label}.`); }}><Icon name={WAYS[target]!} /><span><b>{label}</b><small>{does}</small></span><Icon name="leave" /></button>)}</div>;
  return slim ? <details ref={box} className="ped-menu"><summary className="secondary">Abrir em<Icon name="down" /></summary>{all}</details> : <section className="ped-side"><h2>Abrir em</h2>{all}</section>;
}
/** What the last finished request brought, in its own words. */
function Delivery({ run, onAgain }: { run: RunSummary; onAgain: (run: Run) => void }) {
  const { state, act } = useApp(), [detail, setDetail] = useState<RunDetail | null>(null), [landing, setLanding] = useState<Landing | null>(null);
  useEffect(() => { let on = true; api<RunDetail>(`runs/${run.id}`).then(d => { if (on) setDetail(d); }, () => {}); if (run.mode === "real") api<Landing>(`runs/${run.id}/landing`).then(l => { if (on) setLanding(l); }, () => {}); return () => { on = false; }; }, [run.id, run.version]);
  const said = detail?.outputs.findLast(o => o.kind === "work" || o.kind === "plan")?.body?.resumo as string | undefined, tests = run.tests?.kind === "documentos" ? null : run.tests, used = detail?.used;
  return <section className="ped-block"><header><h2>Última entrega</h2><small>{ago(state, run.finishedAt ?? run.createdAt)}</small></header><div className="ped-sheet"><div className="ped-delivery"><b>{run.title}</b>{said ? <p>{said}</p> : detail && <p className="muted">{run.mode === "real" ? "A IA não deixou um resumo." : "Foi uma simulação: nenhum arquivo mudou."}</p>}
      <ul>{tests && tests.total > 0 && <li className={tests.failed ? "t-bad" : "t-ok"}><Icon name={tests.failed ? "close" : "check"} />{tests.failed ? `${tests.failed} de ${tests.total} testes não passaram` : tests.total === 1 ? "1 teste passou" : `${tests.total} testes passaram`}</li>}{landing?.kind && landing.files > 0 && <li><Icon name="doc" />{files(landing.files)}</li>}{landing?.kind && <li><Icon name="folder" />{landing.applied ? "Já está na sua pasta" : "Ainda não está na sua pasta"}</li>}{!!used?.ms && <li><Icon name="clock" />{duration(used.ms)} de trabalho</li>}</ul></div>
    <div className="ped-line ped-buttons"><Go to={`execucoes/${run.id}`} label={`Abrir a entrega: ${run.title}`}>Ver a entrega</Go><button type="button" className="secondary" disabled={!detail} onClick={() => { if (detail) onAgain(detail.run); else void act(async () => {}); }}><Icon name="loop" />Pedir um ajuste</button></div></div></section>;
}
function Now({ run, onHalt }: { run: RunSummary; onHalt: () => void }) {
  const { state } = useApp(), going = run.going;
  return <div className="ped-now"><div className="ped-line"><Spinner /><div className="ped-told"><b>{run.title}</b><small>{going?.queued ? "Esperando a vez: outro pedido usa esta IA agora" : going?.talking ? "Respondendo à sua mensagem" : `${going?.name ?? doing(run)}${going?.at ? `, há ${duration(state.now - going.at)}` : ""}`}</small></div><button type="button" className="secondary ped-bad" aria-label={`Interromper: ${run.title}`} onClick={onHalt}>Interromper</button><Go to={`execucoes/${run.id}`} label={`Acompanhar: ${run.title}`}>Acompanhar</Go></div><Trace run={run} kind="anda" named /></div>;
}
type Dialogs = "edit" | "image" | "archive" | "remove" | Readonly<{ new: string | null; text: string }> | Readonly<{ again: Run }> | Readonly<{ halt: RunSummary }> | null;
export function ProjectPage({ project }: { project: Project }) {
  const { state, go, act, busy } = useApp();
  const [tab, setTab] = useState<Tab>("resumo"), [text, write] = useState(() => readWish(project.id)), setText = (v: string) => { write(v); keepWish(project.id, v); };
  const [context, setContext] = useState<ProjectContext | null>(null), [repository, setRepository] = useState<RepositoryState | null>(null), [chats, setChats] = useState<readonly ChatSummary[]>([]);
  const talkKey = `primorion-conversa-${project.id}`, [chat, openChat] = useState<string | null>(() => { try { return localStorage.getItem(talkKey); } catch { return null; } }), setChat = (id: string | null) => { openChat(id); try { if (id) localStorage.setItem(talkKey, id); else localStorage.removeItem(talkKey); } catch { /* until the screen closes */ } };
  const [left, setLeft] = useState<readonly string[]>([]), [dialog, setDialog] = useState<Dialogs>(null), [setup, setSetup] = useState<Setup | null>(null);
  const load = () => { api<ProjectContext>(`projects/${project.id}/context`).then(setContext, () => setContext(null)); api<RepositoryState>(`projects/${project.id}/repository`).then(setRepository, () => setRepository(null)); };
  useEffect(load, [project.id, project.updatedAt]);
  useEffect(() => { if (tab !== "resumo") return; let on = true; api<{ chats: readonly ChatSummary[] }>("chats").then(l => { if (on) setChats(l.chats.filter(c => c.projectId === project.id && !c.runId).slice(0, 3)); }, () => {}); return () => { on = false; }; }, [project.id, tab]);
  const runs = state.runs.filter(r => r.projectId === project.id), waiting = runs.filter(waitOf), working = runs.filter(r => r.working), last = runs[0], delivered = runs.find(r => r.state === "COMPLETED"), errors = looseErrors(state, project.id);
  const features = featuresOf(state, project.id), parts = projectParts(project), said = text.trim(), live = runs.some(isLive), docs = context?.documents.filter(d => d.status === "loaded") ?? [];
  const body = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0);
  /** A tab changes only what is under it, and the screen stays where the person left it. `begin`: a button of the middle of the page, that opens another one from its beginning. */
  const pick = (next: Tab, begin = true) => leaveDocs(() => {
    const main = document.querySelector("main"), top = body.current?.getBoundingClientRect().top;
    // What is still being opened is short: without this room, the browser itself would pull the screen up.
    setRoom(!begin && main?.scrollTop && top !== undefined ? main.getBoundingClientRect().bottom - top : 0); setTab(next); if (begin) main?.scrollTo(0, 0);
  });
  const archive = (archived: boolean) => { setDialog(null); void act(() => api(`projects/${project.id}/archive`, { archived }), archived ? "Projeto arquivado. A pasta não foi alterada." : "Projeto reativado."); };
  const remove = () => void act(() => api(`projects/${project.id}/remove`, {}), `${project.name} saiu do Primorion. A pasta continua no computador.`).then(ok => { if (ok) go("projetos"); });
  const ask = () => { if (said && !project.archived) setDialog({ new: null, text: said }); };
  /** The same words, to a new conversation, that opens already answering. */
  const [first, setFirst] = useState(""), talk = () => { if (!said || project.archived) return; setChat(null); setFirst(said); pick("conversa"); setText(""); };
  /** Without what is in the small box: the big one keeps its own. */
  const fresh = (feature: string | null) => setDialog({ new: feature, text: "" });
  const loose = repository?.parts?.filter(r => r.status === "unavailable") ?? [], drop = (id: string) => void act(() => api(`projects/${project.id}/parts/${id}/remove`, { sure: true }), "A pasta saiu do projeto. Nada mudou no computador.").then(load);
  const makeGit = () => void act(async () => { const made = await api<RepositoryState>(`projects/${project.id}/repository`, {}); setRepository(made); setLeft(made.left ?? []); }, "Repositório criado com os arquivos atuais.");
  const kept = setupOf(project), now = setup ?? kept, changed = setup ? changesOf(kept, setup) : [], save = () => void act(() => api(`projects/${project.id}`, bodyOf(now)), "Projeto salvo.").then(ok => { if (ok) setSetup(null); });
  // What keeps the AIs from working is said in every tab. The rest is in “Configurar”, beside the folders.
  const stops = <>{project.allowAgents && repository && !repository.folder && repository.status !== "ready" && tab !== "configurar" && <p className="notice warn row">{repository.status === "inside-another" ? "Esta pasta fica dentro de outro repositório Git. Para usar agentes, escolha uma pasta separada." : <>Para usar agentes, a pasta precisa de um repositório Git com um commit inicial. <button type="button" className="secondary" disabled={busy} onClick={makeGit}>Criar repositório</button></>}</p>}
    {loose.map(r => <p key={r.id} className="notice warn row"><span><b>{parts.find(p => p.id === r.id)?.name}:</b> esta pasta não foi encontrada. Ela pode ter sido apagada ou mudado de lugar. Os pedidos que não mexem nela continuam funcionando.</span><button type="button" className="secondary" disabled={busy} onClick={() => drop(r.id)}>Tirar do projeto</button></p>)}</>;
  const note = (tone: "info" | "warn", words: ReactNode, key: string) => <div key={key} className="ped-line"><Icon name={tone === "warn" ? "alert" : "help"} /><small>{words}</small></div>, dirty = repository?.dirty && repository.status === "ready";
  const notes = project.allowAgents ? <>{repository?.folder && note("info", "Esta pasta não usa Git, e não precisa. As IAs trabalham em uma cópia, e o resultado só entra aqui quando você mandar trazer.", "folder")}{left.length > 0 && note("info", <>Ficaram fora do Git, porque podem guardar senhas ou dados de pessoas: {someOf(left)}. Eles continuam na sua pasta, e o Primorion os anotou no arquivo .gitignore.</>, "left")}{!!repository?.secrets?.length && note("warn", <>O Git deste projeto guarda arquivos que podem ter senhas ou dados de pessoas (bancos em arquivo e cópias de dados): {someOf(repository.secrets)}. Eles não vão para a cópia, e as IAs não os veem. Se há senhas neles, tire do Git e troque-as: elas continuam no histórico.</>, "secrets")}
    {dirty && note("info", "Há mudanças sem commit nesta pasta. As IAs partem do último commit e não veem essas mudanças.", "dirty")}{repository?.parts?.filter(r => r.status !== "unavailable" && !r.folder && (r.status !== "ready" || r.dirty)).map(r => note(r.status === "ready" ? "info" : "warn", <><b>{parts.find(p => p.id === r.id)?.name}:</b> {r.status !== "ready" ? "o repositório ainda não tem um commit inicial." : "há mudanças sem commit, que as IAs não veem."}</>, r.id))}</> : null;
  const risk = <><div className="zone-line warn"><div className="grow"><b>{project.archived ? "Reativar o projeto" : "Arquivar o projeto"}</b><small>{project.archived ? "Ele volta para a lista e pode trabalhar de novo." : "Ele sai da lista e para de receber pedidos. Dá para desfazer quando quiser."}</small></div><button type="button" className="zone-warn" disabled={busy} onClick={() => project.archived ? archive(false) : setDialog("archive")}>{project.archived ? "Reativar projeto" : "Arquivar projeto"}</button></div>
    <div className="zone-line bad"><div className="grow"><b>Remover do Primorion</b><small>O cadastro, a equipe e o histórico deste projeto somem das telas. Só um backup feito antes traz de volta. A pasta e os arquivos no computador continuam iguais.</small></div><button type="button" className="danger" disabled={busy || live} title={live ? "Há um pedido aberto neste projeto. Conclua ou cancele antes." : undefined} onClick={() => setDialog("remove")}><Icon name="trash" />Remover projeto</button></div>{live && <small className="t-bad">Para remover, conclua ou cancele antes o pedido aberto deste projeto.</small>}</>;
  const dock = (tab === "resumo" || tab === "funcionalidades") && !project.archived, saving = tab === "configurar" && changed.length > 0, foot = useFoot(dock || saving);
  return <>
    <Head mark={<Mark project={project} />} title={project.name} sub={project.description || "Sem descrição."} tabs={{ label: "Partes do projeto", at: tab, onPick: id => pick(id as Tab, false), tabs: [{ id: "resumo", label: "Resumo" }, { id: "conversa", label: "Conversa" }, { id: "funcionalidades", label: "Pedidos", count: features.length, quiet: true }, { id: "documentos", label: "Documentos" }, { id: "configurar", label: "Configurar" }] }}>
      {tab !== "resumo" && project.rootPath && <OpenIn project={project} slim />}{project.archived ? <Badge>Arquivado</Badge> : <button type="button" className="primary" onClick={() => fresh(null)}><Icon name="plus" />Novo pedido</button>}</Head>
    {tab === "conversa" ? <Chat place={{ projectId: project.id }} id={chat} onOpen={setChat} tall first={first} onFirst={() => setFirst("")} /> : <div ref={body} className="ped-body" style={room ? { minHeight: room } : undefined}><div className="ped-pane">
      {stops}
      {tab === "resumo" && <div className="ped-home"><div className="ped-column">
        {project.archived && <p className="notice info">Este projeto está arquivado. Reative em Configurar para trabalhar nele.</p>}
        <SitBlocks runs={waiting} errors={errors} where=" neste projeto" />
        {working.length > 0 ? <section className="ped-block"><header><h2>Agora</h2></header><div className="ped-sheet">{working.map(r => <Now key={r.id} run={r} onHalt={() => setDialog({ halt: r })} />)}</div></section>
          : !waiting.length && !errors.length && <section className="ped-block"><header><h2>Agora</h2></header><div className="ped-sheet"><div className="ped-line"><Icon name="check" /><div className="ped-told"><b>Nenhuma IA trabalha neste projeto</b><small>{last ? "Nada espera você neste projeto." : "Peça algo em “Novo pedido”, ou converse no campo aqui embaixo."}</small></div></div></div></section>}
        {delivered && <Delivery key={delivered.id} run={delivered} onAgain={run => setDialog({ again: run })} />}
        {last && last !== delivered && !waiting.includes(last) && !last.working && <section className="ped-block"><header><h2>Último pedido</h2></header><div className="ped-sheet"><div className="ped-line"><div className="ped-told"><b>{last.title}</b><small>{ago(state, last.finishedAt ?? last.createdAt)}</small></div><SitPill sit={situationOf(last, state.real)} /><Go to={`execucoes/${last.id}`} label={`Abrir: ${last.title}`}>Abrir</Go></div></div></section>}
      </div><div className="ped-column">
        {project.rootPath && <OpenIn project={project} />}
        <section className="ped-side"><header><h2>Conversas</h2><button type="button" className="secondary" onClick={() => pick("conversa")}>{chats.length ? "Ver" : "Começar"}</button></header>{chats.length ? chats.map(c => <button key={c.id} type="button" className="ped-link" onClick={() => { setChat(c.id); pick("conversa"); }}><Icon name="chat" /><span><b>{c.title}</b><small>{ago(state, c.updatedAt)}</small></span></button>) : <p className="muted">Pergunte sobre o projeto sem fazer um pedido.</p>}</section>
        {docs.length > 0 && <section className="ped-side"><header><h2>Documentos</h2><button type="button" className="secondary" onClick={() => pick("documentos")}>Ver</button></header>{docs.map(d => <button key={d.name} type="button" className="ped-link" onClick={() => pick("documentos")}><Icon name="doc" /><span><b>{d.name}</b>{d.modifiedAt && <small>Mudou {ago(state, d.modifiedAt)}</small>}</span></button>)}</section>}
      </div></div>}
      {tab === "funcionalidades" && <Features project={project} onNew={fresh} onAgain={run => setDialog({ again: run })} />}
      {tab === "documentos" && <DocsDoor project={project} repository={repository} onLink={() => setDialog("edit")} />}
      {tab === "configurar" && <ProjectSetup project={project} now={now} onChange={setSetup} context={context} repository={repository} onRepository={makeGit} onImage={() => setDialog("image")} notes={notes} risk={risk} />}
    </div></div>}
    {(dock || saving) && <section ref={foot} className="ped-foot" role="region" aria-label={saving ? "Mudanças não salvas" : "Pedir ou perguntar"} {...(saving ? { "data-tone": "espera" } : {})}>{saving ? <SaveBar changed={changed} now={now} busy={busy} onUndo={() => setSetup(null)} onSave={save} />
      : <form className="cnv-only" onSubmit={e => { e.preventDefault(); talk(); }}><Box text={text} max={4000} onText={setText} onSend={talk} off={!said} send="Só conversar" hint={`Pergunte ou conte uma ideia sobre ${project.name}`}><button type="button" className="secondary" disabled={!said} title="Abre o pedido com este texto, para você conferir antes de começar" onClick={ask}>Fazer um pedido</button></Box></form>}</section>}
    {dialog === "edit" && <ProjectForm project={project} onClose={() => setDialog(null)} />}
    {dialog === "image" && <ImageBox project={project} onClose={() => setDialog(null)} />}
    {dialog === "archive" && <Dialog title={`Arquivar ${project.name}?`} onClose={() => setDialog(null)}><div className="stack"><p>Ele sai da lista e não pode ser executado. A pasta e o histórico continuam, e você pode reativar quando quiser.</p><footer className="row end"><button className="ghost" onClick={() => setDialog(null)}>Voltar</button><button className="primary" disabled={busy} onClick={() => archive(true)}>Arquivar</button></footer></div></Dialog>}
    {dialog === "remove" && <Dialog title={`Remover ${project.name} do Primorion?`} onClose={() => setDialog(null)}><div className="stack"><p className="notice bad"><span><b>Não há botão para desfazer.</b> A equipe, as escolhas e {runs.length === 1 ? "o pedido" : `os ${runs.length} pedidos`} deste projeto somem das telas.</span></p><p>A pasta {project.rootPath && <code>{project.rootPath}</code>} e os arquivos dela não são tocados. Se quiser só tirar da lista, use “Arquivar”.</p><footer className="row end"><button className="ghost" onClick={() => setDialog(null)}>Voltar</button><button className="danger" disabled={busy} onClick={remove}>Remover projeto</button></footer></div></Dialog>}
    {dialog && typeof dialog === "object" && "halt" in dialog && <Dialog title="Interromper este pedido?" onClose={() => setDialog(null)}><div className="stack"><p>“{dialog.halt.title}” para agora. A etapa que não terminou é desfeita, e as anteriores ficam salvas. Dá para continuar depois.</p><footer className="row end"><button className="ghost" onClick={() => setDialog(null)}>Voltar</button><button className="danger" disabled={busy} onClick={() => { const { id } = dialog.halt; setDialog(null); void act(() => api(`runs/${id}/stop`, {}), "Interrompendo. O que não terminou é desfeito."); }}>Interromper</button></footer></div></Dialog>}
    {dialog && typeof dialog === "object" && "again" in dialog && <NewRun remake={{ run: dialog.again, how: "again" }} onClose={() => setDialog(null)} />}
    {dialog && typeof dialog === "object" && "new" in dialog && <NewRun projectId={project.id} moduleId={dialog.new} {...(dialog.text ? { seed: { objective: dialog.text, criteria: "" }, onMade: () => setText("") } : {})} onClose={() => setDialog(null)} />}
  </>;
}
