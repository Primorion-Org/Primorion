import { useEffect, useState } from "react";
import type { RunSummary } from "../api.ts";
import { dateTime, Head, isLive, projectName, useApp } from "../ui.tsx";
import { NewRun } from "./feature.tsx";
import { ago, Mark, waitOf } from "./common.tsx";
import { Pick } from "./view.tsx";
import { Icon } from "./icons.tsx";
import { Trace } from "./etapas.tsx";
import { byNeed, situationOf, SitPill, SolveButton } from "./situacao.tsx";

const SHOW = [["all", "Todos"], ["bad", "Com problema"], ["waiting", "Esperando você"], ["live", "Andando"], ["done", "Encerrados"]] as const;
export type Show = (typeof SHOW)[number][0];
/** On a narrow window a table does not fit, so it begins as cards. */
type View = "table" | "cards";
const VIEWS = [["table", "details", "Tabela"], ["cards", "icons", "Cartões"]] as const;
const remembered = (): View => { try { const v = localStorage.getItem("harness-ver-execucoes"); if (v === "table" || v === "cards") return v; } catch { /* the usual one */ } return matchMedia("(max-width: 760px)").matches ? "cards" : "table"; };
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function RunTable({ projectId, first = "all", onNew }: { projectId?: string; first?: Show | undefined; onNew?: () => void }) {
  const { state, go } = useApp(), of = (r: RunSummary) => situationOf(r, state.real);
  const [show, setShow] = useState<Show>(first), [project, setProject] = useState(""), [search, setSearch] = useState(""), [many, setMany] = useState(30);
  const [view, setView] = useState(remembered), choose = (next: View) => { setView(next); try { localStorage.setItem("harness-ver-execucoes", next); } catch { /* the choice holds until the page closes */ } };
  const all = state.runs.filter(r => !projectId || r.projectId === projectId);
  const broken = all.filter(r => of(r).kind === "problema").length, shows = SHOW.filter(([key]) => key !== "bad" || broken > 0 || show === "bad");
  // What waits is `waitOf`, the same that the menu, the Início and the Painel count: their number is the one of the lines here. What went wrong comes first, whatever its age.
  const rows = byNeed(all.filter(r => (show === "all" || (show === "bad" ? of(r).kind === "problema" : show === "waiting" ? !!waitOf(r) : show === "live" ? r.working : !isLive(r))) && (!project || r.projectId === project) && plain(`${r.id} ${r.title} ${projectName(state.projects, r.projectId)}`).includes(plain(search.trim()))), state.real, true);
  const owner = (id: string) => state.projects.find(p => p.id === id) ?? { id, name: projectName(state.projects, id) };
  if (!all.length) return <div className="card empty big-empty"><span className="empty-art"><Icon name="play" /></span><strong>Nenhum pedido ainda</strong><p>Um pedido é o que você manda fazer: criar uma tela, corrigir um erro, escrever a documentação. As IAs planejam, fazem e testam, e o resultado aparece aqui para você aprovar.</p>{onNew && <button className="primary" onClick={onNew}>Fazer o primeiro pedido</button>}</div>;
  return <>
    <div className="toolbar sit-bar"><label className="search"><Icon name="search" /><input aria-label="Buscar pedido" placeholder="Buscar pedido" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <div className="seg" role="group" aria-label="Situação">{shows.map(([key, label]) => <button key={key} aria-pressed={show === key} onClick={() => setShow(key)}>{label}{key === "bad" && <em className="sit-number">{broken}</em>}</button>)}</div>
      <span className="row right">{!projectId && <Pick label="Projeto" value={project} onChange={setProject} options={[["", "Todos"], ...state.projects.filter(p => all.some(r => r.projectId === p.id)).map(p => [p.id, p.name] as const)]} />}<div className="seg right" role="group" aria-label="Forma de ver">{VIEWS.map(([key, icon, label]) => <button key={key} aria-pressed={view === key} title={`Ver em ${label.toLowerCase()}`} onClick={() => choose(key)}><Icon name={icon} />{label}</button>)}</div></span></div>
    {rows.length && view === "cards" ? <><div className="run-cards">{rows.slice(0, many).map(r => { const sit = of(r), at = r.finishedAt ?? r.startedAt ?? r.createdAt; return <article key={r.id} className="card run-card"><button className="run-open" onClick={() => go(`execucoes/${r.id}`)}><span className="who"><Mark project={owner(r.projectId)} /><span><b>{r.title}</b><small>{owner(r.projectId).name} · {r.id}{r.mode === "simulation" ? " · simulação" : ""}</small></span></span>
        <span className="sit-cell"><SitPill sit={sit} />{sit.kind !== "pronto" && <small className={sit.kind === "problema" ? "sit-says" : ""}>{sit.why}</small>}</span><footer><span>{isLive(r) && r.nodeName ? `${r.nodeName}${r.step ? `, ${r.step[0]} de ${r.step[1]}` : ""}` : "Encerrado"}</span><span title={dateTime(at)}>{ago(state, at)}</span></footer></button>{sit.kind !== "pronto" && sit.kind !== "parado" && sit.kind !== "anda" && <SolveButton run={r} main={sit.kind === "problema"} />}</article>; })}</div>{rows.length > many && <button className="link fit" onClick={() => setMany(many + 30)}>Mostrar mais {Math.min(30, rows.length - many)}</button>}</>
      : rows.length ? <div className="card scroll runs-table sit-table"><table className="list"><thead><tr><th>Pedido</th>{!projectId && <th>Projeto</th>}<th>Situação</th><th>Etapa</th><th>Quando</th><th><span className="hush">Ação</span></th></tr></thead>
      <tbody>{rows.slice(0, many).map(r => { const sit = of(r), at = r.finishedAt ?? r.startedAt ?? r.createdAt; return <tr key={r.id} className={sit.kind === "problema" ? "sit-line" : ""}><td><button className="who" onClick={() => go(`execucoes/${r.id}`)}><span><b>{r.title}</b><small>{r.id}{r.mode === "simulation" ? " · simulação" : ""}</small></span></button></td>
        {!projectId && <td><span className="who"><Mark project={owner(r.projectId)} /><span>{owner(r.projectId).name}</span></span></td>}
        <td><span className="sit-cell"><SitPill sit={sit} />{["problema", "espera"].includes(sit.kind) && <small className={sit.kind === "problema" ? "sit-says" : ""}>{sit.why}</small>}</span></td><td>{isLive(r) && r.nodeName ? <>{r.nodeName}<Trace run={r} kind={sit.kind} /></> : <small>Encerrado</small>}</td><td title={dateTime(at)}>{ago(state, at)}</td><td className="does"><SolveButton run={r} main={sit.kind === "problema"} /></td></tr>; })}</tbody></table>
        {rows.length > many && <button className="link fit" onClick={() => setMany(many + 30)}>Mostrar mais {Math.min(30, rows.length - many)}</button>}</div>
      : <div className="card empty"><strong>Nenhum pedido com esse filtro</strong><button className="link" onClick={() => { setSearch(""); setShow("all"); setProject(""); }}>Limpar os filtros</button></div>}
  </>;
}
export function RunList({ start = false, show }: { show?: Show | undefined; /** Opened by its address, as the search does. */ start?: boolean }) {
  const { go } = useApp(), [creating, setMade] = useState(start), setCreating = (on: boolean) => { setMade(on); if (!on && start) go("execucoes"); };
  useEffect(() => { if (start) setMade(true); }, [start]);
  return <><Head icon="play" title="Pedidos" sub="Tudo o que você mandou fazer, do plano à sua aprovação."><button className="primary" onClick={() => setCreating(true)}><Icon name="plus" />Novo pedido</button></Head><RunTable first={show} onNew={() => setCreating(true)} />{creating && <NewRun onClose={() => setCreating(false)} />}</>;
}
