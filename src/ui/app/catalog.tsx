import { AIS } from "../../catalog/ais.ts";
import { AGENT_MODELS } from "../../catalog/templates.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type Agent, type Kind, type Mcp, type Revision, type Skill } from "./api.ts";
import { ExportButton, FromFile } from "./nova/installer.tsx";
import { McpGone, McpList } from "./nova/mcps.tsx";
import { McpLeaving } from "./nova/own.tsx";
import { Icon } from "./nova/icons.tsx";
import { PieceTile, roleOf } from "./nova/piece.tsx";
import { AgentShelf, LeaveButton, SkillShelf, StudioHead } from "./nova/studio.tsx";
import { ForProjects } from "./nova/contas.tsx";
import { aiChoice, Lacks, Area, Badge, Card, Checks, dateTime, Dialog, Empty, Input, Markdown, POLICY, PROVIDER, Select, StateBadge, useApp, Go } from "./ui.tsx";

/** Draft of one catalog item. Saving creates a version; runs in progress keep theirs. */
export function useDraft<K extends Kind>(items: readonly Revision<K>[], id: string | undefined, route: string, blank: Revision<K>["body"]) {
  const { act, go, setDirty } = useApp();
  const creating = id === "novo";
  const current = creating ? undefined : items.find(i => i.id === id) ?? (id ? undefined : items[0]);
  const base = current?.body ?? blank;
  const [draft, setDraft] = useState(base);
  const [edited, setEdited] = useState(current);
  const key = creating ? "novo" : `${current?.id}@${current?.version}`;
  const dirty = JSON.stringify(draft) !== JSON.stringify(edited?.body ?? blank);
  const keyRef = useRef(key);
  useEffect(() => {
    // A newer version arriving in the background never overwrites unsaved edits.
    const sameItem = keyRef.current.split("@")[0] === key.split("@")[0];
    if (sameItem && dirty) return;
    keyRef.current = key;
    setDraft(base);
    setEdited(current);
  }, [key]);
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  const save = () => act(async () => {
    const saved = await api<Revision<K>>(route, { id: edited?.id ?? null, expectedVersion: edited?.version ?? 0, body: draft });
    keyRef.current = `${saved.id}@${saved.version}`;
    setDraft(saved.body);
    setEdited(saved);
    setDirty(false);
    go(`${ROUTES[route]}/${saved.id}`);
  }, "Nova versão salva. Pedidos em andamento continuam na versão anterior.");
  return { draft, set: (patch: Partial<Revision<K>["body"]>) => setDraft({ ...draft, ...patch }), dirty, save, creating, current: edited, discard: () => { setDraft(edited?.body ?? blank); if (creating) go(ROUTES[route]!); } };
}
const ROUTES: Record<string, string> = { agents: "agentes", skills: "skills", mcps: "mcps", workflows: "workflows" };

function SaveBar({ dirty, lacks, onSave, onDiscard, children }: { dirty: boolean; lacks: readonly (string | false)[]; onSave: () => void; onDiscard: () => void; children?: ReactNode }) {
  const { busy } = useApp();
  return <footer className="row end bar">{children}{dirty && <Badge tone="warn">Alterações não salvas</Badge>}<button className="ghost" disabled={!dirty} onClick={onDiscard}>Descartar</button>{dirty && <Lacks of={lacks} />}<button className="primary" disabled={!dirty || lacks.some(Boolean) || busy} onClick={onSave}>Salvar versão</button></footer>;
}
function History({ route, id }: { route: string; id: string }) {
  const [items, setItems] = useState<readonly Revision[] | null>(null);
  return <><button className="link" onClick={() => void api<Revision[]>(`${route}/${id}/history`).then(setItems, () => setItems([]))}>Ver versões anteriores</button>
    {items && <Dialog title="Versões" onClose={() => setItems(null)}><p className="muted">Cada vez que você salva, o Primorion guarda uma versão nova deste item. Um pedido em andamento continua com a versão com que começou.</p><ul className="plain repos">{items.map((i, n) => <li key={i.version}><b>Versão {i.version}{n === 0 ? " (em uso)" : ""}</b><small>Salva em {dateTime(i.createdAt)}</small></li>)}</ul></Dialog>}</>;
}
function Search<T extends { id: string }>({ title, items, name, sub, route, selected, tile, extra, placeholder }: { title: string; items: readonly T[]; name: (i: T) => string; sub: (i: T) => string; route: string; selected?: string; tile: (i: T) => ReactNode; extra?: (i: T) => ReactNode; placeholder: string }) {
  const { go } = useApp();
  const [query, setQuery] = useState("");
  const shown = items.filter(i => `${name(i)} ${sub(i)}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Card title={title}><Input label="Buscar" value={query} onChange={setQuery} placeholder={placeholder} />
    <nav className="picker tiled" aria-label={title}>{shown.map(i => <button key={i.id} aria-current={i.id === selected} onClick={() => go(`${route}/${i.id}`)}>{tile(i)}<b>{name(i)}</b><small>{sub(i)}</small>{extra?.(i)}</button>)}</nav>
    {!shown.length && <Empty title={items.length ? "Nada encontrado" : "Nenhum item ainda"} />}</Card>;
}

/** What people read: the title written in the skill, not its file name. */
export const skillTitle = (skill: Skill) => /^#\s+(.+)$/m.exec(skill.files.find(f => f.path === "SKILL.md")?.content ?? "")?.[1]!.trim() || skill.name;
const NEW_AGENT: Agent = { name: "", role: "", instructions: "", skills: [], mcps: [], bindings: [{ provider: "claude-code", model: "" }], permissions: { read: "allow", write: "deny", network: "approval" } };
export function Agents({ id }: { id?: string }) {
  const { go } = useApp();
  return id ? <AgentForm id={id} /> : <><StudioHead on="agentes"><FromFile label="Importar" /><button className="primary" onClick={() => go("agentes/novo")}><Icon name="plus" />Novo agente</button></StudioHead><AgentShelf /></>;
}
function AgentForm({ id }: { id: string }) {
  const { state, go } = useApp();
  const first = state.real.ais.find(a => a.ready && a.approved) ?? state.real.ais.find(a => a.ready), [blank] = useState<Agent>(() => first ? { ...NEW_AGENT, bindings: [{ provider: first.id, model: "" }] } : NEW_AGENT);
  const { draft, set, dirty, save, current, creating, discard } = useDraft(state.agents, id, "agents", blank);
  const live = (agent: string) => state.runs.find(r => r.working && r.agentId === agent);
  const { bindings } = draft, free = AIS.filter(ai => !bindings.some(b => b.provider === ai.id));
  const swap = (i: number, patch: Partial<(typeof bindings)[number]>) => set({ bindings: bindings.map((b, n) => n === i ? { ...b, ...patch } : b) });
  const policies = Object.entries(POLICY).map(([k, v]) => [k as "allow", v[0]] as const);
  return <>
    <StudioHead on="agentes"><FromFile label="Importar" /><button className="primary" onClick={() => go("agentes/novo")}><Icon name="plus" />Novo agente</button></StudioHead>
    <div className="grid side-main">
      <Search title="Os seus agentes" items={state.agents} route="agentes" selected={current?.id} placeholder="Nome, papel ou IA" tile={a => <PieceTile kind="agent" role={roleOf(a.body.name)} size={34} />} name={a => a.body.name} sub={a => a.body.bindings.map(b => PROVIDER[b.provider]).join(" → ")}
        extra={a => { const run = live(a.id); return run ? <StateBadge of={run.state} /> : <Badge tone="ok">Disponível</Badge>; }} />
      {!creating && !current ? <Card><Empty title="Agente não encontrado"><Go to="agentes">Ver os agentes</Go></Empty></Card> : <Card title={<span className="who"><PieceTile kind="agent" role={roleOf(draft.name)} />{creating ? "Novo agente" : draft.name}</span>} action={current && <span className="row"><Badge>Versão {current.version} deste agente</Badge><History route="agents" id={current.id} /><ExportButton kind="agent" id={current.id} name={current.body.name} /><LeaveButton kind="agent" id={current.id} /></span>}>
        <p className="muted">O que você salvar vale para os próximos pedidos.</p>
        {creating && <div className="row"><small>Começar de um modelo:</small>{AGENT_MODELS.map(([label, model]) => <button key={label} className="secondary" onClick={() => set(model)}>{label}</button>)}</div>}
        <div className="form2"><Input label="Nome" value={draft.name} onChange={name => set({ name })} max={80} /><Input label="Papel" value={draft.role} onChange={role => set({ role })} max={80} />
        </div>
        <h3>IAs que fazem este papel</h3><p className="muted">A primeira trabalha. Se ela parar no meio, o Primorion pergunta se outra pode continuar: ele não troca sozinho. Na revisão, vai primeiro uma que não escreveu o resultado.</p>
        {bindings.map((b, i) => { const ai = state.real.ais.find(a => a.id === b.provider); return <div key={b.provider} className="stack"><div className="form2">
          <Select label={i ? `Reserva ${i}` : "IA principal"} value={b.provider} onChange={provider => { const at = bindings.findIndex(o => o.provider === provider); set({ bindings: at < 0 ? bindings.map((o, n) => n === i ? { provider, model: "" } : o) : bindings.map((o, n) => n === i ? bindings[at]! : n === at ? b : o) }); }} options={AIS.map(a => [a.id, aiChoice(state.real, a.id)] as const)} />
          <Input label={i ? `Modelo da reserva ${i}` : "Modelo"} hint={b.provider === "opencode" ? "Vazio usa o deepseek-v4.1-flash-free. Só modelos gratuitos do opencode." : "Deixe vazio para usar o modelo padrão da IA."} value={b.model} onChange={model => swap(i, { model })} max={80} /></div>
          <span className="row">{ai && !ai.ready && <><small className="muted">Ainda não está pronta neste computador.</small><Go to="configuracoes/ias">Ativar em Configurações</Go></>}{ai?.ready && !ai.approved && <ForProjects id={ai.id} />}{!!i && <button type="button" className="link" onClick={() => set({ bindings: bindings.filter((_, n) => n !== i) })}>Tirar {PROVIDER[b.provider]}</button>}</span></div>; })}
        {!!free.length && <button type="button" className="secondary" onClick={() => set({ bindings: [...bindings, { provider: free[0]!.id, model: "" }] })}>+ Outra IA de reserva</button>}
        <Area label="O que este agente deve fazer" value={draft.instructions} onChange={instructions => set({ instructions })} rows={5} max={8000} />
        <div className="form2"><Checks label="Skills: instruções prontas que ele segue" value={draft.skills} onChange={skills => set({ skills })} options={state.skills.map(s => [s.id, skillTitle(s.body), s.body.description] as const)} empty="Nenhuma skill cadastrada." />
          <Checks label="MCPs: outros programas (ainda sem uso)" value={draft.mcps} onChange={mcps => set({ mcps })} options={state.mcps.map(m => [m.id, m.body.name] as const)} empty="Nenhum no Primorion." /></div>
        <h3>Permissões</h3>
        <div className="form3"><Select label="Ler os arquivos" value={draft.permissions.read} onChange={read => set({ permissions: { ...draft.permissions, read } })} options={policies} />
          <Select label="Criar e mudar arquivos" value={draft.permissions.write} onChange={write => set({ permissions: { ...draft.permissions, write } })} options={policies} />
          </div>
        <label className="check"><input type="checkbox" checked={!!draft.design} onChange={e => set({ design: e.target.checked })} />Desenha telas no FigCraft: em vez de código, ele cria o design para você aprovar</label>
        <p className="line"><b>Arquivos fora do projeto e senhas</b><Badge tone="bad">Sempre negado</Badge></p>
        <p className="notice info">Por enquanto, no trabalho real a internet fica sempre bloqueada, qualquer que seja a escolha, e os MCPs ainda não são usados.</p>
        <SaveBar dirty={dirty} lacks={[!draft.name.trim() && "Nome", !draft.role.trim() && "Papel"]} onSave={() => void save()} onDiscard={discard} />
      </Card>}
    </div></>;
}

const NEW_SKILL: Skill = { name: "", description: "", files: [{ path: "SKILL.md", content: "# Nova skill\n\n## Quando usar\n\n## Instruções\n1. \n" }] };
export function Skills({ id }: { id?: string }) {
  const { go } = useApp();
  return id ? <SkillForm id={id} /> : <><StudioHead on="skills"><FromFile label="Importar" /><button className="primary" onClick={() => go("skills/novo")}><Icon name="plus" />Nova skill</button></StudioHead><SkillShelf /></>;
}
function SkillForm({ id }: { id: string }) {
  const { state, go } = useApp();
  const { draft, set, dirty, save, current, creating, discard } = useDraft(state.skills, id, "skills", NEW_SKILL);
  const [file, setFile] = useState("SKILL.md");
  const [adding, setAdding] = useState<string | null>(null);
  const [diff, setDiff] = useState(false);
  const open = draft.files.find(f => f.path === file) ?? draft.files[0]!;
  const before = (path: string) => current?.body.files.find(f => f.path === path)?.content ?? "";
  const write = (content: string) => set({ files: draft.files.map(f => f === open ? { ...f, content } : f) });
  const changed = draft.files.filter(f => f.content !== before(f.path));
  const removed = current?.body.files.filter(f => !draft.files.some(d => d.path === f.path)) ?? [];
  return <>
    <StudioHead on="skills"><FromFile label="Importar" /><button className="primary" onClick={() => { setFile("SKILL.md"); go("skills/novo"); }}><Icon name="plus" />Nova skill</button></StudioHead>
    <div className="grid side-main">
      <div className="stack"><Search title="As suas skills" items={state.skills} route="skills" selected={current?.id} placeholder="Nome ou descrição" tile={() => <PieceTile kind="skill" size={34} />} name={s => skillTitle(s.body)} sub={s => s.body.description || `${s.body.files.length} ${s.body.files.length === 1 ? "arquivo" : "arquivos"} · v${s.version}`} />
        <Card title="Arquivos da skill"><nav className="picker files" aria-label="Arquivos">{draft.files.map(f => <button key={f.path} aria-current={f === open} onClick={() => setFile(f.path)}><b>{f.path === "SKILL.md" ? "Texto principal" : f.path}</b>{f.content !== before(f.path) && <small className="t-warn">● mudou</small>}</button>)}</nav>
          {adding === null ? <button className="link" onClick={() => setAdding("")}>+ Arquivo</button> : <form className="with-action" onSubmit={e => { e.preventDefault(); const path = adding.trim(); if (path && !draft.files.some(f => f.path === path)) { set({ files: [...draft.files, { path, content: "" }] }); setFile(path); } setAdding(null); }}>
            <Input label="Nome do arquivo" value={adding} onChange={setAdding} max={120} placeholder="templates/report.md" /><button className="secondary">Criar</button></form>}</Card></div>
      {!creating && !current ? <Card><Empty title="Skill não encontrada"><Go to="skills">Ver as skills</Go></Empty></Card> : <Card title={open.path === "SKILL.md" ? creating ? "Nova skill" : skillTitle(draft) : open.path} action={<span className="row">{open.path !== "SKILL.md" && <button className="link t-bad" onClick={() => { set({ files: draft.files.filter(f => f !== open) }); setFile("SKILL.md"); }}>Remover arquivo</button>}{current && <><History route="skills" id={current.id} /><ExportButton kind="skill" id={current.id} name={skillTitle(current.body)} /><LeaveButton kind="skill" id={current.id} /></>}</span>}>
        <div className="form2"><Input label="Nome" value={draft.name} onChange={name => set({ name })} max={80} /><Input label="Para que serve, em uma frase" value={draft.description} onChange={description => set({ description })} max={300} /></div>
        <p className="muted">Escreva como em um bilhete. Uma linha que começa com # vira título, e com 1. ou - vira lista.</p><div className="editor"><label><span>Texto da skill</span><textarea spellCheck={false} value={open.content} maxLength={100000} onChange={e => write(e.target.value)} /></label><div><span>Como fica</span><div className="preview"><Markdown text={open.content} /></div></div></div>
        <SaveBar dirty={dirty} lacks={[!draft.name.trim() && "Nome", !draft.files.find(f => f.path === "SKILL.md")?.content.trim() && "as instruções da skill"]} onSave={() => void save()} onDiscard={discard}><button className="link" disabled={!changed.length && !removed.length} onClick={() => setDiff(true)}>Ver o que mudou</button></SaveBar>
      </Card>}
    </div>
    {diff && <Dialog wide title="O que mudou" onClose={() => setDiff(false)}><div className="stack">{[...changed.map(f => [f.path, before(f.path), f.content] as const), ...removed.map(f => [f.path, f.content, ""] as const)].map(([path, a, b]) =>
      <section key={path}><h3>{path}</h3><pre className="diff">{lineDiff(a, b).map(([kind, line], i) => <span key={i} className={kind === "+" ? "add" : kind === "-" ? "del" : ""}>{kind} {line}{"\n"}</span>)}</pre></section>)}</div></Dialog>}
  </>;
}
/** Common prefix/suffix plus LCS in the middle; falls back to replace for very large edits. */
export function lineDiff(before: string, after: string): (readonly [" " | "+" | "-", string])[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const middle: (readonly [" " | "+" | "-", string])[] = [];
  if (x.length * y.length > 1_000_000) middle.push(...x.map(l => ["-", l] as const), ...y.map(l => ["+", l] as const));
  else {
    const lcs = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { middle.push([" ", x[i]!]); i++; j++; }
      else if (i < x.length && (j >= y.length || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) middle.push(["-", x[i++]!]);
      else middle.push(["+", y[j++]!]);
    }
  }
  return [...a.slice(Math.max(0, start - 3), start).map(l => [" ", l] as const), ...middle, ...a.slice(a.length - end, a.length - end + 3).map(l => [" ", l] as const)];
}

const NEW_MCP: Mcp = { name: "", transport: "stdio", target: "", scope: "", enabled: false, tools: [] };
/** Accepts what the server's page usually shows: a command, an address, a JSON block or a `claude mcp add` line. */
export function readMcp(text: string): Partial<Mcp> | null {
  const value = text.trim();
  if (!value) return null;
  if (value.startsWith("{") || value.startsWith('"')) {
    let parsed: any;
    try { parsed = JSON.parse(value.startsWith("{") ? value : `{${value}}`); } catch { return null; }
    const group = parsed.mcpServers ?? parsed.servers ?? parsed;
    const [name, server] = group.command || group.url ? ["", group] : Object.entries<any>(group)[0] ?? [];
    if (!server || typeof server !== "object" || !(server.command || server.url || server.serverUrl)) return null;
    const url = server.url ?? server.serverUrl;
    return { name: name ?? "", transport: url ? "http" : "stdio", target: url ? String(url) : [server.command, ...(Array.isArray(server.args) ? server.args : [])].map(p => /\s/.test(String(p)) ? `"${p}"` : String(p)).join(" ") };
  }
  const added = /^(?:claude|codex)\s+mcp\s+add\s+(.+)$/s.exec(value);
  if (added) {
    const words = added[1]!.replace(/\s(--transport|-t|--scope|-s|--env|-e|--header|-H)\s+("[^"]*"|\S+)/g, "").replace(/^(--transport|-t|--scope|-s|--env|-e|--header|-H)\s+("[^"]*"|\S+)\s+/, "").replace(/\s--\s/, " ").replace(/\s--url\s/, " ").trim();
    const [name, ...rest] = words.split(/\s+/);
    return rest.length ? { name: name!, transport: /^https?:/.test(rest[0]!) ? "http" : "stdio", target: rest.join(" ") } : null;
  }
  if (/^https?:\/\//.test(value)) { try { return { name: new URL(value).hostname.replace(/^(www|mcp|api)\./, "").split(".")[0]!, transport: "http", target: value }; } catch { return null; } }
  return { name: value.split(/\s+/).filter(w => !/^(npx|uvx|node|python|docker|run|cmd|\/c|-.*)$/i.test(w))[0]?.split(/[\\/]/).pop()?.replace(/@.*$/, "") ?? "", transport: "stdio", target: value };
}

export const Mcps = ({ id }: { id?: string }) => id ? <McpForm key={id} id={id} /> : <McpList />;
/** Only for whoever adds one by hand or changes what is there. */
function McpForm({ id }: { id: string }) {
  const { state, go, act, setDirty } = useApp(), old = state.mcps.find(m => m.id === id), creating = id === "novo";
  const [draft, setDraft] = useState<Mcp>(old?.body ?? NEW_MCP), [pasted, setPasted] = useState(""), [bad, setBad] = useState(false), [leaving, setLeaving] = useState(false);
  const base = old?.body ?? NEW_MCP, dirty = JSON.stringify(draft) !== JSON.stringify(base), set = (patch: Partial<Mcp>) => setDraft({ ...draft, ...patch });
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  if (!creating && !old) return <McpGone />;
  const tool = (index: number, patch: Partial<Mcp["tools"][number]>) => set({ tools: draft.tools.map((t, i) => i === index ? { ...t, ...patch } : t) });
  const paste = (text: string) => { setPasted(text); const read = readMcp(text); setBad(!!text.trim() && !read); if (read) set(read); };
  const leave = () => { setDirty(false); go("mcps"); }, save = () => act(() => api("mcps", { id: old?.id ?? null, expectedVersion: old?.version ?? 0, body: draft }), creating ? `${draft.name} está no Primorion.` : "Mudança salva.").then(ok => { if (ok) leave(); });
  return <><StudioHead on="mcps" /><div className="mcp-form"><Card title={creating ? "Adicionar um MCP" : `Editar ${old!.body.name}`} action={old && <span className="row"><Badge>Versão {old.version}</Badge><History route="mcps" id={old.id} /><button className="link t-bad" onClick={() => setLeaving(true)}><Icon name="trash" />Desinstalar</button></span>}>{leaving && old && <McpLeaving id={old.id} onClose={() => setLeaving(false)} onDone={leave} />}
    {creating && <><Area label="Cole aqui o que a página do MCP mostra" hint="O Primorion preenche o resto. Não cole senhas nem chaves: elas não são guardadas." value={pasted} onChange={paste} rows={3} max={5000} placeholder={'npx -y @playwright/mcp\nou https://exemplo.com/mcp'} />{bad && <p className="notice bad">Não entendi este texto. Preencha os campos abaixo.</p>}</>}
    <Input label="Nome" value={draft.name} onChange={name => set({ name })} max={80} placeholder="Ex.: Minhas notas" />
    <div className="form2"><Select label="Onde ele está" value={draft.transport} onChange={transport => set({ transport })} options={[["stdio", "Neste computador"], ["http", "Na internet"]]} />
      <Input label={draft.transport === "http" ? "Endereço" : "Comando que abre o MCP"} hint="Está na página do MCP." value={draft.target} onChange={target => set({ target })} max={500} /></div>
    <details open={!!draft.scope || !!draft.tools.length || draft.enabled}><summary>Limites (opcional)</summary><div className="stack"><p className="muted">Os agentes ainda não usam MCPs. O que você escolher aqui já fica guardado para quando usarem.</p>
      <label className="check"><input type="checkbox" checked={draft.enabled} onChange={e => set({ enabled: e.target.checked })} />Deixar pronto para os agentes que eu marcar</label>
      <Input label="Pasta que ele pode acessar" value={draft.scope} onChange={scope => set({ scope })} max={500} placeholder="C:\Projetos\Minha loja" />
      {draft.tools.map((t, i) => <div className="tool" key={i}><Input label="Ação do MCP" value={t.name} onChange={name => tool(i, { name })} max={80} /><Input label="O que faz" value={t.description} onChange={description => tool(i, { description })} max={200} />
        <Select label="Uso" value={t.policy} onChange={policy => tool(i, { policy })} options={[["allow", "Permitido"], ["approval", "Pedir antes"], ["deny", "Negado"]]} /><button className="icon" aria-label={`Remover ${t.name || "ação"}`} onClick={() => set({ tools: draft.tools.filter((_, n) => n !== i) })}>✕</button></div>)}
      <button className="link" onClick={() => set({ tools: [...draft.tools, { name: "", description: "", policy: "deny" }] })}>+ Regra para uma ação</button></div></details>
    <footer className="row end bar"><button className="ghost" onClick={leave}>Cancelar</button>{dirty && <Lacks of={[!draft.name.trim() && "Nome", !draft.target.trim() && (draft.transport === "http" ? "Endereço" : "Comando que abre o MCP"), !draft.tools.every(t => t.name.trim()) && "nome da ação"]} />}<button className="primary" disabled={!dirty || !draft.name.trim() || !draft.target.trim() || !draft.tools.every(t => t.name.trim())} onClick={() => void save()}>{creating ? "Adicionar" : "Salvar"}</button></footer></Card></div></>;
}
