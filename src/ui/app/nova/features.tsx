/** The functions of a project, one line each, with every attempt inside. Doing it again never makes another line. */
import { useState } from "react";
import { projectParts, type Module } from "../../../catalog/parts.ts";
import { sameName } from "../../../catalog/request.ts";
import { api, type Project, type Run, type RunDetail, type RunSummary, type State } from "../api.ts";
import { Dialog, isLive, useApp } from "../ui.tsx";
import { ago } from "./common.tsx";
import { Icon } from "./icons.tsx";
import { Trace } from "./etapas.tsx";
import { SitPill, situationOf, SolveButton } from "./situacao.tsx";

type Known = RunSummary & Readonly<{ moduleId?: string | null; from?: string | null }>;
export type Feature = Readonly<{ key: string; title: string; module: Module | undefined; runs: readonly RunSummary[] }>;
/** Together: the same function of the project, what was done again from another, and requests with the same name. The newest first. */
export function featuresOf(state: Pick<State, "runs" | "modules">, projectId: string): readonly Feature[] {
  const groups: { key: string; title: string; module: Module | undefined; runs: Known[]; at: number }[] = state.modules.filter(m => m.projectId === projectId).map(module => ({ key: module.id, title: module.name, module, runs: [], at: module.createdAt }));
  for (const run of [...state.runs].filter(r => r.projectId === projectId).sort((a, b) => a.number - b.number) as Known[]) {
    const mine = groups.find(g => run.moduleId ? g.key === run.moduleId : (!!run.from && g.runs.some(r => r.id === run.from)) || (!g.module && sameName(g.title, run.title)));
    if (mine) { mine.runs.unshift(run); mine.at = run.createdAt; if (!mine.module) mine.title = run.title; } else groups.push({ key: run.moduleId ?? run.id, title: run.title, module: undefined, runs: [run], at: run.createdAt });
  }
  return groups.sort((a, b) => b.at - a.at);
}
const SHOW = [["", "Todas"], ["problema", "Com problema"], ["espera", "Esperam você"], ["anda", "Andando"], ["pronto", "Prontas"], ["depois", "Para depois"]] as const;
type Show = (typeof SHOW)[number][0];
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function Features({ project, onNew, onAgain }: { project: Project; onNew: (moduleId: string | null) => void; /** The whole request, to be made again with adjustments. */ onAgain: (run: Run) => void }) {
  const { state, go, act, busy } = useApp(), all = featuresOf(state, project.id), [open, setOpen] = useState<readonly string[]>([]), [leaving, setLeaving] = useState<Module | null>(null), [show, setShow] = useState<Show>(""), [search, setSearch] = useState(""), [many, setMany] = useState(30);
  const parts = projectParts(project), sitOf = (r: RunSummary) => situationOf(r, state.real), kindOf = (f: Feature): Show => { const last = f.runs[0]; if (!last || last.state === "PENDING") return "depois"; const { kind } = sitOf(last); return kind === "parado" ? "depois" : kind; };
  const said = (r: RunSummary) => { const sit = sitOf(r); return <span className="sit-cell"><SitPill sit={sit} />{["problema", "espera", "anda"].includes(sit.kind) && <small className={sit.kind === "problema" ? "sit-says" : ""}>{sit.why}</small>}</span>; };
  if (!all.length) return <div className="card empty big-empty"><span className="empty-art"><Icon name="box" /></span><strong>Nenhuma funcionalidade ainda</strong><p>Uma tela, um relatório, uma correção: cada coisa que você pedir neste projeto aparece aqui, com tudo o que foi tentado.</p>{!project.archived && <button className="primary" onClick={() => onNew(null)}><Icon name="plus" />Novo pedido</button>}</div>;
  // What went wrong comes first, whatever its age.
  const rows = all.filter(f => (!show || kindOf(f) === show || show === "espera" && kindOf(f) === "problema") && plain(f.title).includes(plain(search.trim()))).sort((a, b) => Number(kindOf(b) === "problema") - Number(kindOf(a) === "problema")), shows = SHOW.filter(([key]) => !key || key === show || all.some(f => kindOf(f) === key));
  const again = (r: RunSummary) => void act(async () => onAgain((await api<RunDetail>(`runs/${r.id}`)).run));
  return <><div className="toolbar sit-bar"><label className="search"><Icon name="search" /><input aria-label="Buscar funcionalidade" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} /></label><div className="seg" role="group" aria-label="Situação">{shows.map(([key, label]) => <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)}>{label}</button>)}</div></div>
    {!rows.length ? <div className="card empty"><strong>Nenhuma funcionalidade com esse filtro</strong><button className="link" onClick={() => { setSearch(""); setShow(""); }}>Limpar os filtros</button></div> : <ul className="ped-sheet ped-features" aria-label="Funcionalidades do projeto">{rows.slice(0, many).map(f => { const last = f.runs[0], shown = open.includes(f.key), separate = f.module?.targets.some(t => t.partId !== parts[0]?.id), ready = ((f.module as { criteria?: string } | undefined)?.criteria || last?.criteria || "").split("\n").map(l => l.trim()).filter(Boolean), sit = last && sitOf(last);
    return <li key={f.key} className="ped-feature"><div className="ped-line"><button type="button" className="secondary ped-turn" aria-expanded={shown} aria-label={`Tentativas de ${f.title}`} title={shown ? "Fechar" : "Ver o pedido, as tentativas e o que dá para fazer"} onClick={() => setOpen(shown ? open.filter(k => k !== f.key) : [...open, f.key])}><Icon name="right" /></button>
      <div className="ped-told"><b>{f.title}</b><small>{f.module?.description || (last && last.objective !== last.title ? last.objective.split("\n")[0]!.slice(0, 140) : "") || (last ? "" : "Nenhum pedido ainda")}{separate && f.module && ` · em ${[...new Set(f.module.targets.map(t => parts.find(p => p.id === t.partId)?.name ?? "uma pasta que saiu"))].join(", ")}`}</small></div>
      {last ? said(last) : <span />}{last && sit && isLive(last) ? <Trace run={last} kind={sit.kind} /> : <span />}<small className="ped-when">{last && ago(state, last.finishedAt ?? last.startedAt ?? last.createdAt)}</small>
      <span className="ped-solve">{last ? <SolveButton run={last} main={sit!.kind === "problema"} /> : !project.archived && f.module && <button type="button" className="secondary" aria-label={`Pedir mais: ${f.title}`} onClick={() => onNew(f.module!.id)}>Fazer o pedido</button>}</span></div>
      {shown && <div className="ped-inside"><div><h3>Pronto quando</h3>{ready.length ? <ul className="ped-list">{ready.map(t => <li key={t}>{t}</li>)}</ul> : <small>Nada foi escrito.</small>}</div>
        <div><h3>{f.runs.length === 1 ? "1 tentativa" : `${f.runs.length} tentativas`}</h3><ul className="ped-tries">{f.runs.map(r => <li key={r.id}><button type="button" onClick={() => go(`execucoes/${r.id}`)}><SitPill sit={sitOf(r)} /><span><b>{r.id}</b><small>{ago(state, r.finishedAt ?? r.startedAt ?? r.createdAt)}{["problema", "espera"].includes(sitOf(r).kind) && ` · ${sitOf(r).why}`}</small></span></button></li>)}</ul></div>
        <div className="row">{last && <button type="button" className="secondary" aria-label={`Abrir: ${f.title}`} onClick={() => go(`execucoes/${last.id}`)}>Abrir o pedido<Icon name="forward" /></button>}{last && !last.working && !last.uncertain && ["COMPLETED", "CANCELLED", "BLOCKED"].includes(last.state) && !project.archived && <button type="button" className="secondary" disabled={busy} aria-label={`Fazer de novo: ${f.title}`} onClick={() => again(last)}><Icon name="loop" />Fazer de novo, com ajustes</button>}
          {last && f.module && !isLive(last) && !project.archived && <button type="button" className="secondary" aria-label={`Pedir mais: ${f.title}`} onClick={() => onNew(f.module!.id)}><Icon name="plus" />Pedir mais</button>}{f.module && <button type="button" className="secondary ped-bad" aria-label={`Tirar da lista: ${f.title}`} disabled={busy} onClick={() => setLeaving(f.module!)}><Icon name="trash" />Tirar da lista</button>}</div></div>}</li>; })}</ul>}
    {rows.length > many && <button type="button" className="secondary fit" onClick={() => setMany(many + 30)}>Mostrar mais {Math.min(30, rows.length - many)}</button>}
    {leaving && <Dialog title={`Tirar “${leaving.name}” da lista?`} onClose={() => setLeaving(null)}><div className="stack"><p>Os pedidos já feitos e os seus arquivos continuam. Se uma pasta foi criada só para ela, sai do projeto, e do computador apenas se estiver vazia.</p>
      <footer className="row end"><button className="ghost" onClick={() => setLeaving(null)}>Voltar</button><button className="danger" disabled={busy} onClick={() => void act(() => api(`modules/${leaving.id}/remove`, {}), `“${leaving.name}” saiu da lista.`).then(() => setLeaving(null))}>Tirar da lista</button></footer></div></Dialog>}</>;
}
