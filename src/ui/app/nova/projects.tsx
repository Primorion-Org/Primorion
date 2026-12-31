/** The projects: how each one is, in words, and its next step. A new one is made from nothing, or it is a folder that is already there. */
import { useMemo, useState } from "react";
import { api, type Project } from "../api.ts";
import { OPEN } from "../projects.tsx";
import { dateTime, Go, Head, useApp } from "../ui.tsx";
import { useWatch } from "./activity.ts";
import { ago, Mark, outcome, runsBy, standingOf, StepDashes, Tagged, useGoOn, type Standing } from "./common.tsx";
import { showMenu } from "./desk.ts";
import { keepWish, readWish } from "./draft.ts";
import { NewRun } from "./feature.tsx";
import { Icon } from "./icons.tsx";
import { ProjectPage } from "./project.tsx";
import { AddFolder, ImageBox, NewProject } from "./project-new.tsx";
import { Pick, ViewSwitch, type View } from "./view.tsx";

const ORDERS = [["date", "Mais recentes"], ["old", "Mais antigos"], ["name", "Nome, de A a Z"], ["eman", "Nome, de Z a A"], ["status", "Quem pede atenção"], ["folder", "Pasta"]] as const;
type Order = (typeof ORDERS)[number][0];
const PLACE = "harness-ver-projetos", MANY = 48, RANK = { bad: 0, warn: 1, info: 2, idle: 3, ok: 4 } as const;
/** “Ícones” and “Detalhes” were the names of before: the choice made then still holds. */
const remembered = (): View => { try { const v = localStorage.getItem(PLACE); return v === "list" || v === "details" ? "list" : "cards"; } catch { return "cards"; } };
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
type Row = Readonly<{ p: Project; s: Standing; date: number }>;

export function Projects({ id }: { id?: string }) {
  const { state, go } = useApp(), project = state.projects.find(p => p.id === id);
  if (project) return <ProjectPage key={project.id} project={project} />;
  return <>{id === "novo" && <NewProject onClose={() => go("projetos")} />}{id === "pasta" && <AddFolder onClose={() => go("projetos")} />}<ProjectList lost={!!id && id !== "novo" && id !== "pasta"} /></>;
}
function ProjectList({ lost }: { lost: boolean }) {
  const { state, go } = useApp(), [view, setView] = useState(remembered), [show, setShow] = useState<"" | "waiting" | "archived">(""), archived = show === "archived", [search, setSearch] = useState(""), [order, setOrder] = useState<Order>("date"), [many, setMany] = useState(MANY), [facing, setFacing] = useState<Project | null>(null), [asking, setAsking] = useState<Project | null>(null);
  const choose = (next: View) => { setView(next); try { localStorage.setItem(PLACE, next === "list" ? "list" : "icons"); } catch { /* the choice holds until the page closes */ } };
  const all = state.projects.filter(p => p.archived === archived), rows = useMemo(() => {
    const runs = runsBy(state), by: Record<Order, (a: Row, b: Row) => number> = { date: (a, b) => b.date - a.date, old: (a, b) => a.date - b.date, name: () => 0, eman: (a, b) => b.p.name.localeCompare(a.p.name, "pt-BR"), status: (a, b) => RANK[a.s.tone] - RANK[b.s.tone], folder: (a, b) => (a.p.rootPath ?? "").localeCompare(b.p.rootPath ?? "") };
    const found = all.filter(p => plain(`${p.name} ${p.description}`).includes(plain(search.trim()))).map((p): Row => { const s = standingOf(state, runs.get(p.id) ?? []); return { p, s, date: s.last ? s.last.finishedAt ?? s.last.startedAt ?? s.last.createdAt : 0 }; }).filter(r => show !== "waiting" || r.s.tone === "warn" || r.s.tone === "bad");
    found.sort((a, b) => by[order](a, b) || a.p.name.localeCompare(b.p.name, "pt-BR")); return found;
  }, [state, search, show, order]);
  const buttons = <div className="projetos-ways"><button className="secondary" onClick={() => go("projetos/pasta")}><Icon name="folder" />Adicionar pasta que já existe</button><button className="primary" onClick={() => go("projetos/novo")}><Icon name="plus" />Novo projeto</button></div>;
  const Item = view === "cards" ? Card : Line, listed = rows.slice(0, many).map(r => <Item key={r.p.id} row={r} onFace={() => setFacing(r.p)} onAsk={() => setAsking(r.p)} />);
  return <>
    {lost && <p className="notice bad" role="alert">Este projeto não existe mais.</p>}
    <Head icon="folder" title="Projetos" sub="Cada projeto é uma pasta sua. As IAs trabalham em uma cópia dela.">{state.projects.length > 0 && buttons}</Head>
    {!state.projects.length ? <Doors /> : <>
      <div className="toolbar"><label className="search"><Icon name="search" /><input aria-label="Buscar projeto" placeholder="Buscar projeto" value={search} onChange={e => { setSearch(e.target.value); setMany(MANY); }} /></label>
        <div className="seg" role="group" aria-label="Quais projetos">{([["", "Ativos"], ["waiting", "Esperando você"], ["archived", "Arquivados"]] as const).map(([key, label]) => <button key={key} aria-pressed={show === key} onClick={() => setShow(key)}>{label}</button>)}</div>
        <span className="row right"><Pick label="Ordenar por" value={order} onChange={setOrder} options={ORDERS} /><ViewSwitch views={["cards", "list"]} view={view} onChange={choose} /></span></div>
      {rows.length ? <>{view === "cards" ? <div className="projetos-cards">{listed}</div> : <ul className="projetos-list">{listed}</ul>}{rows.length > many && <p className="projetos-rest"><button className="secondary" onClick={() => setMany(many + MANY)}>Mostrar mais {Math.min(MANY, rows.length - many)}</button></p>}</>
        : <div className="card empty big-empty"><span className="empty-art"><Icon name="folder" /></span><strong>{search.trim() && all.length ? `Nenhum projeto com “${search.trim()}”` : archived ? "Nenhum projeto arquivado" : show === "waiting" ? "Nada espera você agora" : "Todos os seus projetos estão arquivados"}</strong>{archived && !search.trim() && <p>O que você arquivar sai da lista de ativos e fica guardado aqui.</p>}{search.trim() && all.length > 0 && <button className="secondary" onClick={() => setSearch("")}>Limpar a busca</button>}</div>}</>}
    {facing && <ImageBox project={facing} onClose={() => setFacing(null)} />}{asking && <NewRun projectId={asking.id} onClose={() => setAsking(null)} />}
  </>;
}
type ItemProps = Readonly<{ row: Row; onFace: () => void; onAsk: () => void }>;
/** The one thing to do now, with the words of what happens. Everything else opens the project. */
function Next({ row: { p, s }, onAsk }: ItemProps) {
  const { go, busy } = useApp(), goOn = useGoOn(); useWatch(s.run?.waits === "resume" ? `execucao-${s.run.id}` : "");
  if (s.run?.waits === "resume") return <button className="secondary" disabled={busy} aria-label={`Continuar: ${s.run.title}`} title={s.run.mode === "real" ? "As IAs seguem para a próxima etapa, com a sua cota" : "A simulação segue, sem gastar nada"} onClick={() => goOn(s.run!)}><Icon name="play" />Continuar</button>;
  if (s.run) return <button className="secondary" aria-label={`${s.button}: ${s.run.title}`} onClick={() => go(`execucoes/${s.run!.id}`)}>{s.button}<Icon name="forward" /></button>;
  return p.archived ? <button className="secondary" aria-label={`Abrir ${p.name}`} onClick={() => go(`projetos/${p.id}`)}>Abrir<Icon name="forward" /></button> : <button className="secondary" aria-label={`Novo pedido em ${p.name}`} onClick={onAsk}><Icon name="plus" />Novo pedido</button>;
}
function Tools({ row: { p } }: { row: Row }) {
  const { act, busy, go } = useApp();
  // It only writes in the box of the Início. Nothing goes without the person sending it.
  const talk = () => { const key = "conversa-nova-inicio"; if (!readWish(key)) keepWish(key, `Sobre o projeto ${p.name}: `); go(""); };
  return <>{!p.archived && <button className="projetos-tool projetos-open" aria-label={`Conversar sobre ${p.name}`} title="Conversar sobre ele, no Início" onClick={talk}><Icon name="chat" />Conversar</button>}
    {p.rootPath && <button className="projetos-tool projetos-open" disabled={busy} aria-haspopup="menu" aria-label={`Abrir ${p.name} em`} title="Abre a pasta do projeto em outro programa" onClick={e => { const b = e.currentTarget.getBoundingClientRect(); showMenu(b.left, b.bottom + 4, OPEN.map(([target, label]) => ({ label, does: () => { void act(() => api(`projects/${p.id}/open`, { in: target }), `Abrindo: ${label}.`); } }))); }}>Abrir em<Icon name="down" /></button>}</>;
}
const Face = ({ p, onFace, size = "" }: { p: Project; onFace: () => void; size?: "mid" | "" }) => <button className="projetos-image" aria-label={`Trocar a imagem de ${p.name}`} title="Trocar a imagem" onClick={onFace}><Mark project={p} size={size} /><i><Icon name="pen" /></i></button>;
const Name = ({ p }: { p: Project }) => { const { go } = useApp(); return <button className="projetos-name" title={`${p.name}: abrir o projeto`} onClick={() => go(`projetos/${p.id}`)}><b>{p.name}</b></button>; };
function Card(props: ItemProps) {
  const { state } = useApp(), { row: { p, s }, onFace } = props, went = outcome(state, p.id);
  return <article className="projetos-card" data-project={p.id}><header><Face p={p} onFace={onFace} size="mid" /><div><Name p={p} /><p>{p.description || (p.rootPath ? "Sem descrição." : "Sem pasta escolhida.")}</p></div></header>
    <div className="projetos-now"><Tagged tone={s.tone}>{s.tag}</Tagged><p title={s.about}>{s.about}</p>{s.run && s.run.step && s.run.waits !== "start" && <StepDashes run={s.run} />}</div>
    {went.length > 0 && <small className="projetos-went">{went.map(o => o.text).join(" · ")}</small>}
    <footer><Tools row={props.row} /><span><Next {...props} /></span></footer></article>;
}
function Line(props: ItemProps) {
  const { state } = useApp(), { row: { p, s, date }, onFace } = props;
  return <li data-project={p.id}><Face p={p} onFace={onFace} /><div className="projetos-who"><Name p={p} /><small>{p.description || "Sem descrição."}</small></div><div className="projetos-how"><Tagged tone={s.tone}>{s.tag}</Tagged><small title={s.about}>{s.about}</small></div>
    <code title={p.rootPath ?? undefined}>{p.rootPath ?? "Sem pasta"}</code><time title={date ? dateTime(date) : undefined}>{date ? ago(state, date) : "Nunca"}</time><span className="projetos-does"><Tools row={props.row} /><Next {...props} /></span></li>;
}
/** The first time: the two ways, of the same size. */
function Doors() {
  const { go } = useApp(), door = (icon: "plus" | "folder", title: string, about: string, gets: readonly string[], button: string, to: string) => <section><span className="empty-art"><Icon name={icon} /></span><h2>{title}</h2><p>{about}</p><ul>{gets.map(g => <li key={g}><Icon name="check" />{g}</li>)}</ul><button className={icon === "plus" ? "primary" : "secondary"} onClick={() => go(to)}><Icon name={icon} />{button}</button></section>;
  return <><div className="projetos-doors">{door("plus", "Começar do zero", "Você tem uma ideia e ainda não tem nada pronto.", ["O Primorion cria a pasta no seu computador", "Os detalhes que você der viram o README", "As IAs já começam sabendo o que é"], "Novo projeto", "projetos/novo")}{door("folder", "Trazer o que já existe", "O projeto já está em uma pasta do seu computador.", ["Nada na pasta muda ao adicionar", "O Primorion acha o README, os testes e o Git", "Funciona com qualquer linguagem"], "Adicionar pasta que já existe", "projetos/pasta")}</div>
    <p className="projetos-talk"><Icon name="chat" /><span>Prefere explicar com as suas palavras? Conte no Início, e a IA cria o projeto com você.</span><Go to="">Ir para o Início</Go></p></>;
}
