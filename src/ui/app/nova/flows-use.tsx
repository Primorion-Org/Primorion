/** From a flow to a project: what it lacks, which project, what changes, and the change. It is the same change that “Configurar” of a project makes. */
import { useEffect, useState } from "react";
import { api, type Project, type WorkflowProblem } from "../api.ts";
import { Dialog, plural, useApp } from "../ui.tsx";
import { flowItems } from "./flows.tsx";
import { Icon } from "./icons.tsx";
import { NewProject } from "./project-new.tsx";
import { bodyOf, setupOf } from "./project-setup.tsx";

/** The flow that Montar has to open with the list of what is missing. */
export const wantMissing = { id: "" };
export const USE = "Usar em um projeto";
export const EFFECT = "Os próximos pedidos deste projeto seguem este fluxo. Os que já começaram não mudam.";

export function UseInProject({ id: asked, onClose }: { id: string; onClose: () => void }) {
  // A first version has a name of its own: the box goes on with it.
  const [id, setId] = useState(asked), { state, act, busy, go, refresh } = useApp(), flow = flowItems(state).find(f => f.id === id), saved = state.workflows.find(w => w.id === id);
  const [chosen, setChosen] = useState(""), [creating, setCreating] = useState(false), [done, setDone] = useState<Project | null>(null), [problems, setProblems] = useState<readonly WorkflowProblem[] | null>(null), [error, setError] = useState("");
  const body = saved?.body ?? flow?.body, text = saved ? "" : JSON.stringify(body);
  // Only one that was never saved can lack something: a saved version is always whole.
  useEffect(() => { if (saved || !body) return; api<{ problems: WorkflowProblem[] }>("workflows/check", body).then(r => setProblems(r.problems), e => setError((e as Error).message)); }, [text, !!saved]);
  if (creating) return <NewProject onClose={() => setCreating(false)} onSaved={setChosen} />;
  if (!body || !flow) return null;
  const name = flow.name, title = `Usar “${name}” em um projeto`;
  const toMissing = () => { wantMissing.id = id; onClose(); go(`workflows/${id}`); };
  if (done) return <Dialog title="Pronto" onClose={onClose}><div className="stack"><p role="status">O projeto <b>{done.name}</b> agora usa o fluxo <b>{name}</b>. Crie um pedido nele para o trabalho seguir este caminho.</p>
    <footer className="row end"><button className="secondary" onClick={onClose}>Fechar</button><button className="primary" data-first onClick={() => { onClose(); go(`projetos/${done.id}`); }}>Abrir o projeto<Icon name="forward" /></button></footer></div></Dialog>;
  if (!saved) {
    const draft = flow.draft!, publish = () => void act(async () => { const made = await api<{ id: string }>("workflows", { id: null, expectedVersion: 0, body: draft.body, draft: draft.id }); await refresh(); setId(made.id); }, "Versão salva. Agora escolha o projeto.");
    return <Dialog title={title} onClose={onClose}><div className="stack">{error ? <p className="notice bad" role="alert">{error}</p> : !problems ? <p className="muted">Conferindo o fluxo…</p> : problems.length ? <>
      <p>Ele ainda não pode ser usado. {problems.length === 1 ? "Falta" : "Faltam"} {plural(problems.length, "ponto", "pontos")}:</p><ul className="bullets flx-missing">{problems.map((p, i) => <li key={i}>{p.message}</li>)}</ul>
      <footer className="row end"><button className="secondary" onClick={onClose}>Voltar</button><button className="primary" data-first onClick={toMissing}>Abrir o fluxo nesses pontos<Icon name="forward" /></button></footer></> : <>
      <p>O fluxo está completo, mas ainda é um rascunho. Para um projeto usar, salve a primeira versão.</p>
      <footer className="row end"><button className="secondary" onClick={onClose}>Voltar</button><button className="primary" data-first disabled={busy} onClick={publish}>Salvar a versão dele</button></footer></>}</div></Dialog>;
  }
  const projects = state.projects.filter(p => !p.archived), project = projects.find(p => p.id === chosen && p.workflowId !== id);
  const needed = [...new Set(saved.body.nodes.filter(n => !n.off).flatMap(n => n.agentId ? [n.agentId] : []))], joins = project ? needed.filter(a => !project.team.includes(a)) : [], agents = joins.map(a => state.agents.find(x => x.id === a)?.body.name ?? a);
  const flowName = (of: string) => state.workflows.find(w => w.id === of)?.body.name ?? of;
  const use = () => void act(async () => { const now = setupOf(project!); await api(`projects/${project!.id}`, bodyOf({ ...now, workflowId: id, team: [...now.team, ...joins] })); setDone(project!); }, `O projeto “${project?.name}” agora usa o fluxo “${name}”.`);
  return <Dialog title={title} onClose={onClose}><div className="stack">
    {flow.draft && <p className="notice warn">Este fluxo tem mudanças por salvar. O projeto usa a última versão salva.</p>}
    {!projects.length ? <><p>Você ainda não tem um projeto. Crie um e volte para cá: o fluxo continua escolhido.</p><footer className="row end"><button className="secondary" onClick={onClose}>Voltar</button><button className="primary" data-first onClick={() => setCreating(true)}><Icon name="plus" />Criar um projeto</button></footer></> : <>
      <fieldset className="flx-projects"><legend>Em qual projeto?</legend>{projects.map(p => <label key={p.id}><input type="radio" name="flx-project" checked={project?.id === p.id} disabled={p.workflowId === id} onChange={() => setChosen(p.id)} /><span><b>{p.name}</b><small>{p.workflowId === id ? "Já usa este fluxo" : `Hoje usa “${flowName(p.workflowId)}”`}</small></span></label>)}</fieldset>
      <button type="button" className="link" onClick={() => setCreating(true)}><Icon name="plus" />Criar um projeto novo</button>
      <p>{EFFECT}{agents.length > 0 && ` ${agents.length === 1 ? "Entra" : "Entram"} na equipe do projeto: ${agents.join(", ")}.`}</p>
      <footer className="row end"><button className="secondary" onClick={onClose}>Voltar</button><button className="primary" disabled={busy || !project} onClick={use}>{project ? `Usar em “${project.name}”` : "Escolha um projeto"}</button></footer></>}</div></Dialog>;
}
