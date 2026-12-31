/** “Configurar” of a project: everything is changed right there, section by section, and saved together at the foot. What cannot wait, as archiving, acts at once and asks. */
import { FoundFace } from "./project-new.tsx";
import { useEffect, useState, type ReactNode } from "react";
import { MAIN_PART, PART_KINDS } from "../../../catalog/parts.ts";
import { sameName } from "../../../catalog/request.ts";
import type { PartKind, Project, ProjectContext, RepositoryState } from "../api.ts";
import { aiChoice, Area, Input, Lacks, Select, useApp } from "../ui.tsx";
import { Mark } from "./common.tsx";
import { FolderPicker } from "./folder.tsx";
import { Icon } from "./icons.tsx";
import { PieceTile, roleOf } from "./piece.tsx";

type Folder = Readonly<{ id: string; name: string; kind: PartKind; path: string; checks: string }>;
export type Setup = Readonly<{ name: string; description: string; allowAgents: boolean; workflowId: string; team: readonly string[]; main: Folder; parts: readonly Folder[] }>;
const KINDS = Object.entries(PART_KINDS) as [PartKind, string][], lines = (v: string) => v.split("\n").map(c => c.trim()).filter(Boolean);
export const setupOf = (p: Project): Setup => ({ name: p.name, description: p.description, allowAgents: p.allowAgents, workflowId: p.workflowId, team: p.team, main: { id: MAIN_PART, name: "Principal", kind: p.mainKind, path: p.rootPath ?? "", checks: p.checks.join("\n") }, parts: p.parts.map(x => ({ id: x.id, name: x.name, kind: x.kind, path: x.path, checks: x.checks.join("\n") })) });
const parts: readonly (readonly [keyof Setup | "tests", string])[] = [["name", "Projeto"], ["main", "Pastas"], ["allowAgents", "O que as IAs podem"], ["workflowId", "Fluxo e equipe"], ["tests", "Testes"]];
/** In which sections something changed, by their names. */
export function changesOf(a: Setup, b: Setup): readonly string[] {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y), bare = (f: Folder) => ({ ...f, checks: "" }), tests = (s: Setup) => [s.main, ...s.parts].map(f => lines(f.checks));
  const by = { name: same([a.name, a.description], [b.name, b.description]), main: same([a.main, ...a.parts].map(bare), [b.main, ...b.parts].map(bare)), allowAgents: a.allowAgents === b.allowAgents, workflowId: same([a.workflowId, [...a.team].sort()], [b.workflowId, [...b.team].sort()]), tests: same(tests(a), tests(b)) };
  return parts.filter(([key]) => !by[key as keyof typeof by]).map(([, name]) => name);
}
export const bodyOf = (s: Setup) => ({ name: s.name, description: s.description, rootPath: s.main.path, mainKind: s.main.kind, checks: lines(s.main.checks), workflowId: s.workflowId, team: s.team, allowAgents: s.allowAgents && !!s.main.path, parts: s.parts.map(p => ({ id: p.id, name: p.name, kind: p.kind, path: p.path, checks: lines(p.checks) })) });

const Block = ({ title, about, children, risk = false }: { title: string; about: string; children: ReactNode; risk?: boolean }) => <section className={`ped-set ${risk ? "ped-risk" : ""}`} aria-label={title}><header><h2>{risk && <Icon name="alert" />}{title}</h2><p>{about}</p></header><div className={risk ? "danger-zone" : "ped-sheet"}>{children}</div></section>;
const Switch = ({ label, on, off, onChange }: { label: string; on: boolean; off?: boolean; onChange: (on: boolean) => void }) => <label className="switch"><input type="checkbox" aria-label={label} checked={on} disabled={off} onChange={e => onChange(e.target.checked)} />{on ? "Ligado" : "Desligado"}</label>;

export function ProjectSetup({ project, now, onChange, context, repository, onRepository, onImage, notes, risk }: { project: Project; now: Setup; onChange: (s: Setup) => void; context: ProjectContext | null; repository: RepositoryState | null; /** Makes the first version in Git. */ onRepository: () => void; /** It is kept at once, in a box of its own. */ onImage: () => void; /** What was found in the folders and has to be said. */ notes: ReactNode; risk: ReactNode }) {
  const { state, go, busy } = useApp(), [picking, setPicking] = useState<number | "main" | null>(null), set = (patch: Partial<Setup>) => onChange({ ...now, ...patch });
  const all = [now.main, ...now.parts], change = (i: number, patch: Partial<Folder>) => i === 0 ? set({ main: { ...now.main, ...patch } }) : set({ parts: now.parts.map((p, n) => n === i - 1 ? { ...p, ...patch } : p) });
  const flow = state.workflows.find(w => w.id === now.workflowId), needed = new Set(flow?.body.nodes.filter(n => !n.off).flatMap(n => n.agentId ? [n.agentId] : []) ?? []), twin = state.projects.find(p => p.id !== project.id && sameName(p.name, now.name));
  const branches = context?.repositories ?? [], git = repository?.folder ? "sem Git" : repository?.status === "ready" ? `com Git${branches[0] ? `, no ramo ${branches[0].branch}` : ""}` : "";
  // Nothing of a box is lost when the person is asked to leave with something to save: the picker of folders opens over it.
  const picker = picking !== null && <FolderPicker start={(picking === "main" ? now.main.path : now.parts[picking]?.path) || state.settings.projectsRoot || ""} onClose={() => setPicking(null)} onPick={path => {
    const last = path.split(/[\\/]/).filter(Boolean).pop() ?? "";
    if (picking === "main") change(0, { path }); else if (picking >= now.parts.length) set({ parts: [...now.parts, { id: "", name: last.slice(0, 60), kind: now.parts.some(p => p.kind === "back") ? "front" : "back", path, checks: "" }] }); else change(picking + 1, { path });
    setPicking(null);
  }} />;
  return <div className="ped-setup">
    <Block title="Projeto" about="Como ele aparece nas telas, e o que as IAs sabem dele."><div className="ped-line"><Mark project={project} /><div className="ped-told"><b>Imagem</b><small>Aparece no menu, nas listas e nos pedidos. Sem uma, ficam as letras.</small></div><button type="button" className="secondary" onClick={onImage}>Trocar a imagem</button></div><FoundFace project={project} /><div className="ped-line ped-fields"><Input label="Nome" value={now.name} onChange={name => set({ name })} max={120} /><Area label="O que é" value={now.description} onChange={description => set({ description })} max={1500} rows={1} placeholder="Em uma frase, para que ele serve" /></div>
      {twin && <div className="ped-line"><small>Já existe um projeto chamado “{twin.name}”. Dois nomes iguais confundem nas listas.</small></div>}</Block>
    <Block title="Pastas" about="Onde o projeto mora no seu computador.">
      {all.map((f, i) => <div key={f.id || i} className="ped-line ped-folder"><Icon name="folder" /><div className="ped-told">{i ? <Input label="Nome da pasta" value={f.name} onChange={name => change(i, { name })} max={60} /> : <b>Principal</b>}<small className="path">{f.path || "Sem pasta vinculada. É nela que o resultado entra, quando você aprovar."}{!i && git && f.path === project.rootPath && ` · ${git}`}</small></div>
        {(!!now.parts.length || f.kind !== "completo") && <Select label="O que há nela" value={f.kind} onChange={kind => change(i, { kind })} options={KINDS} />}
        <button type="button" className="secondary" aria-label={`${f.path ? "Trocar" : "Escolher"} a pasta: ${f.name}`} onClick={() => setPicking(i ? i - 1 : "main")}>{f.path ? "Trocar" : "Escolher"}</button>{i > 0 && <button type="button" className="secondary ped-bad" aria-label={`Tirar a pasta: ${f.name}`} title="Sai do projeto. Nada muda no computador" onClick={() => set({ parts: now.parts.filter((_, n) => n !== i - 1) })}>Tirar</button>}</div>)}
      <div className="ped-line"><button type="button" className="secondary" disabled={!now.main.path || now.parts.length >= 12} onClick={() => setPicking(now.parts.length)}><Icon name="plus" />Juntar outra pasta</button>{branches.length > 1 && <small>Repositórios: {branches.map(b => `${b.name} (${b.branch})`).join(", ")}</small>}</div>
      {repository && !repository.folder && repository.status !== "ready" && project.allowAgents && <div className="ped-line"><Icon name="branch" /><div className="ped-told"><b>{repository.status === "inside-another" ? "Dentro de outro repositório Git" : "Falta a primeira versão no Git"}</b><small>{repository.status === "inside-another" ? "Para usar as IAs, escolha uma pasta separada." : "Para usar as IAs, a pasta precisa de um repositório com um commit inicial."}</small></div>{repository.status !== "inside-another" && <button type="button" className="secondary" disabled={busy} onClick={onRepository}>Criar repositório</button>}</div>}
      {notes}</Block>
    <Block title="O que as IAs podem" about="Vale só para este projeto. Você muda quando quiser."><div className="ped-line"><div className="ped-told"><b>Trabalhar neste projeto</b><small>{now.main.path ? "Sempre em uma cópia. A pasta só muda quando você aprovar e mandar trazer." : "Escolha antes a pasta do projeto."}</small></div><Switch label="Permitir que as IAs trabalhem neste projeto" on={now.allowAgents && !!now.main.path} off={!now.main.path} onChange={allowAgents => set({ allowAgents })} /></div></Block>
    <Block title="Fluxo e equipe" about="A ordem do trabalho e quem faz cada parte.">
      <div className="ped-line"><PieceTile kind="flow" size={34} /><div className="ped-told"><b>Fluxo</b><small>{flow?.body.description}</small></div><Select label="Fluxo do projeto" value={now.workflowId} onChange={workflowId => set({ workflowId })} options={state.workflows.map(w => [w.id, `${w.body.name} v${w.version}`] as const)} /><button type="button" className="secondary" title="Abre a tela Montar, no Estúdio" onClick={() => go(`workflows/${now.workflowId}`)}>Abrir<Icon name="forward" /></button></div>
      {state.agents.map(a => { const on = now.team.includes(a.id), wanted = needed.has(a.id); return <div key={a.id} className="ped-line"><PieceTile kind="agent" role={roleOf(a.body.name)} size={34} /><div className="ped-told"><b>{a.body.name}</b><small>{a.body.role}{wanted && !on && <strong className="t-warn"> · O fluxo escolhido precisa dele</strong>}{!wanted && on && " · Este fluxo não o usa"}</small></div><small className="ped-ai">{aiChoice(state.real, a.body.bindings[0]!.provider)}</small><button type="button" className="secondary" aria-label={`Mudar o agente ${a.body.name}`} title="Abre o agente no Estúdio. A IA dele vale em todos os projetos" onClick={() => go(`agentes/${a.id}`)}>Mudar<Icon name="forward" /></button><Switch label={`Na equipe: ${a.body.name}`} on={on} onChange={x => set({ team: x ? [...now.team, a.id] : now.team.filter(t => t !== a.id) })} /></div>; })}</Block>
    <Block title="Testes" about="Comandos que o próprio Primorion roda para conferir, depois que você autorizar em cada pedido.">{all.map((f, i) => <div key={f.id || i} className="ped-line"><Icon name="check" /><div className="ped-told"><Area label={all.length > 1 ? `Comandos de ${f.name}` : "Comandos"} hint="Um por linha. Rodam no seu computador, com o seu acesso." value={f.checks} onChange={checks => change(i, { checks })} rows={2} placeholder={"npm test\nnpm run build"} /></div></div>)}</Block>
    <Block title="Área de risco" about="Amarelo tem volta. Vermelho não tem." risk>{risk}</Block>
    {picker}</div>;
}
/** At the foot while something was changed and not saved. */
export function SaveBar({ changed, now, busy, onUndo, onSave }: { changed: readonly string[]; now: Setup; busy: boolean; onUndo: () => void; onSave: () => void }) {
  const lacks = [!now.name.trim() && "Nome", now.parts.some(p => !p.name.trim()) && "o nome de uma pasta"];
  const { setDirty } = useApp(); useEffect(() => { setDirty("O que você mudou em Configurar ainda não foi salvo. Se sair agora, essas mudanças se perdem."); return () => setDirty(false); }, []);
  return <><div className="ped-ask-text"><h3>{changed.length === 1 ? `Mudança em “${changed[0]}”` : `Mudanças em ${changed.length} partes`}</h3><small>{changed.length > 1 ? `${changed.join(", ")}. ` : ""}Ainda não foi salvo.</small></div><div className="ped-do"><Lacks of={lacks} /><button type="button" className="secondary" disabled={busy} onClick={onUndo}><Icon name="undo" />Desfazer</button><button type="button" className="primary" disabled={busy || lacks.some(Boolean)} onClick={onSave}><Icon name="save" />Salvar</button></div></>;
}
