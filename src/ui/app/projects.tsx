import { useState } from "react";
import { sameName } from "../../catalog/request.ts";
import { api, ApiError, type PartKind, type Project } from "./api.ts";
import { Lacks, Area, Checks, Dialog, Input, Select, useApp } from "./ui.tsx";
import { FolderPicker } from "./nova/folder.tsx";
import { PART_KINDS } from "../../catalog/parts.ts";

export const OPEN = [
  ["workspace", "Workspace do VS Code", "Abre todas as pastas do projeto juntas. Usa o workspace que já existe na pasta do projeto ou cria um."], ["editor", "VS Code", "Abre uma janela nova do VS Code na pasta do projeto."],
  ["terminal", "Terminal", "Abre o terminal já na pasta do projeto."], ["folder", "Pasta", "Abre a pasta do projeto no explorador de arquivos."],
] as const;

type DraftPart = Readonly<{ id: string; name: string; kind: PartKind; path: string; checks: string }>;
const KINDS = Object.entries(PART_KINDS) as [PartKind, string][];
const lines = (value: string) => value.split("\n").map(c => c.trim()).filter(Boolean);

type Picking = "main" | number;
/** The less common choices of a project, the same in every box that makes or changes one. */
export function useMore(project?: Project) {
  const { state } = useApp();
  const [workflowId, setWorkflow] = useState(project?.workflowId ?? state.workflows[0]!.id), [team, setTeam] = useState<readonly string[]>(project?.team ?? state.agents.map(a => a.id)), [checks, setChecks] = useState(project?.checks.join("\n") ?? "");
  const [parts, setParts] = useState<readonly DraftPart[]>(project?.parts.map(p => ({ ...p, checks: p.checks.join("\n") })) ?? []), change = (i: number, patch: Partial<DraftPart>) => setParts(parts.map((p, n) => n === i ? { ...p, ...patch } : p));
  return { workflowId, setWorkflow, team, setTeam, checks, setChecks, parts, setParts, change, lacks: parts.some(p => !p.path.trim() || !p.name.trim()), body: { workflowId, team, checks: lines(checks), parts: parts.map(p => ({ ...p, checks: lines(p.checks) })) } };
}
export function More({ of: m, rootPath, onPick }: { of: ReturnType<typeof useMore>; /** Without a folder, no other one is linked. Null: other folders come later. */ rootPath: string | null; onPick?: (part: number) => void }) {
  const { state } = useApp();
  return <div className="stack">
    <Select label="Fluxo" value={m.workflowId} onChange={m.setWorkflow} options={state.workflows.map(w => [w.id, `${w.body.name} v${w.version}`] as const)} />
    <Checks label="Equipe" value={m.team} onChange={m.setTeam} options={state.agents.map(a => [a.id, a.body.name] as const)} empty="Nenhum agente." />
    <Area label="Verificações (um comando por linha)" hint="Rodam no seu computador, com o seu acesso, só depois que você autorizar em cada pedido." value={m.checks} onChange={m.setChecks} rows={3} placeholder={"dotnet build\ndotnet test"} />
    {rootPath !== null && m.parts.map((p, i) => <fieldset key={p.id || i} className="stack part"><legend>Outra pasta · {p.name || i + 1}</legend>
      <div className="with-action"><Input label="Pasta" value={p.path} onChange={path => m.change(i, { path })} max={500} placeholder="C:\Repos\..." /><button type="button" className="secondary" onClick={() => onPick?.(i)}>Procurar</button></div>
      <div className="form2"><Input label="Nome da pasta" value={p.name} onChange={n => m.change(i, { name: n })} max={60} /><Select label="O que há nela" value={p.kind} onChange={kind => m.change(i, { kind })} options={KINDS} /></div>
      <Area label="Verificações desta pasta" value={p.checks} onChange={c => m.change(i, { checks: c })} rows={2} />
      <button type="button" className="link" onClick={() => m.setParts(m.parts.filter((_, n) => n !== i))}>Desvincular pasta</button></fieldset>)}
    {rootPath !== null && <button type="button" className="secondary" disabled={!rootPath || m.parts.length >= 12} onClick={() => m.setParts([...m.parts, { id: "", name: "", kind: m.parts.some(p => p.kind === "back") ? "front" : "back", path: "", checks: "" }])}>+ Vincular outra pasta</button>}
  </div>;
}
/** Another project with the same name, or whose folder has this one inside. */
export function beside(projects: readonly Project[], name: string, rootPath: string) {
  const same = (a: string) => a.replace(/[\\/]+$/, "").toLowerCase();
  return { twin: projects.find(p => sameName(p.name, name)), above: rootPath.trim() ? projects.find(p => p.rootPath && same(rootPath) !== same(p.rootPath) && (same(rootPath).startsWith(`${same(p.rootPath)}\\`) || same(rootPath).startsWith(`${same(p.rootPath)}/`))) : undefined };
}
export function Beside({ of: { twin, above } }: { of: ReturnType<typeof beside> }) {
  return <>{above && <p className="notice info">Esta pasta fica dentro do projeto “{above.name}”. Para uma parte dele, use “Novo pedido” lá, sem cadastrar outro projeto.</p>}
    {twin && <p className="notice info">Já existe um projeto chamado “{twin.name}”{twin.rootPath ? <>, em <code>{twin.rootPath}</code></> : ", sem pasta"}. Dois nomes iguais confundem nas listas.</p>}</>;
}
export type Former = Readonly<{ id: string; name: string; runs: number }>;
/** A folder that was of a project of here: it comes back with its history. */
export function FormerNotice({ former, busy, back, fresh }: { former: Former; busy: boolean; back: () => void; fresh: () => void }) {
  return <div className="notice warn stack" role="alert"><p><b>Esta pasta já foi de um projeto daqui: “{former.name}”.</b> Você o removeu, e o histórico dele continua guardado{former.runs ? `, com ${former.runs} ${former.runs === 1 ? "pedido" : "pedidos"}` : ""}.</p><div className="row"><button type="button" className="primary" disabled={busy} onClick={back}>Trazer de volta</button><button type="button" className="ghost" disabled={busy} onClick={fresh}>Cadastrar como novo</button></div></div>;
}
/** Changing a project that is already here. A new one begins in nova/project-new.tsx. */
export function ProjectForm({ project, onClose }: { project: Project; onClose: () => void }) {
  const { state, act, busy, go } = useApp(), more = useMore(project), [name, setName] = useState(project.name), [description, setDescription] = useState(project.description), [rootPath, setRootPath] = useState(project.rootPath ?? ""), [allowAgents, setAllow] = useState(project.allowAgents), [mainKind, setMainKind] = useState<PartKind>(project.mainKind), [picking, setPicking] = useState<Picking | null>(null), [former, setFormer] = useState<Former | null>(null);
  const back = async () => { let saved: Project | undefined; if (await act(async () => { saved = await api<Project>(`projects/${former!.id}/restore`, {}); }, "O projeto voltou, com o histórico.")) { onClose(); go(`projetos/${saved!.id}`); } };
  const save = async (fresh = false) => {
    let saved: Project | undefined, was: Former | null = null;
    if (!await act(async () => { try { saved = await api<Project>(`projects/${project.id}`, { ...(fresh ? { fresh: true } : {}), name, description, rootPath, allowAgents: allowAgents && !!rootPath, mainKind, ...more.body }); } catch (e) { if (!(e instanceof ApiError) || !e.data?.removed) throw e; was = e.data.removed as Former; } })) return;
    if (was) { setFormer(was); return; }
    await act(async () => {}, "Projeto salvo."); onClose(); go(`projetos/${saved!.id}`);
  };
  if (picking !== null) return <FolderPicker start={(picking === "main" ? rootPath : more.parts[picking]!.path) || state.settings.projectsRoot || ""} onClose={() => setPicking(null)} onPick={path => { if (picking === "main") setRootPath(path); else more.change(picking, { path, name: more.parts[picking]!.name || (path.split(/[\\/]/).filter(Boolean).pop() ?? "") }); setPicking(null); }} />;
  return <Dialog wide title="Configurar projeto" onClose={onClose}><form className="project-form wide" onSubmit={e => { e.preventDefault(); if (!former) void save(); }}>
    <div className="feature-side"><div className="with-action"><Input label="Pasta do projeto" hint="Opcional. O Primorion lê README.md, AGENTS.md e CLAUDE.md." value={rootPath} onChange={v => { setRootPath(v); setFormer(null); }} max={500} placeholder="C:\Repos\..." />
      <button type="button" className="secondary" onClick={() => setPicking("main")}>Procurar</button></div>
    {former && <FormerNotice former={former} busy={busy} back={() => void back()} fresh={() => void save(true)} />}
    {(!!more.parts.length || mainKind !== "completo") && <Select label="O que há nesta pasta" value={mainKind} onChange={setMainKind} options={KINDS} />}
    <Input label="Nome" value={name} onChange={setName} max={120} /><Beside of={beside(state.projects.filter(p => p.id !== project.id), name, rootPath)} />
    <Area label="Descrição" value={description} onChange={setDescription} max={1500} rows={2} />
    <label className="check"><input type="checkbox" checked={allowAgents && !!rootPath} disabled={!rootPath} onChange={e => setAllow(e.target.checked)} />Permitir que as IAs trabalhem neste projeto</label>
    {allowAgents && !!rootPath && <p className="notice info">Elas trabalham em uma cópia separada. Os arquivos desta pasta só mudam quando você aprovar e mandar trazer. Funciona com ou sem Git.</p>}
    </div><div className="feature-side"><details open className="feature-more"><summary>Mais opções</summary><More of={more} rootPath={rootPath} onPick={setPicking} /></details></div>
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={[!name.trim() && "Nome", more.lacks && "nome e pasta do que foi vinculado"]} /><button className="primary" disabled={busy || !!former || !name.trim() || more.lacks}>Salvar projeto</button></footer>
  </form></Dialog>;
}
