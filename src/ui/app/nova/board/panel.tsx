/** The panel of the right: one thing at a time, about what is chosen. Closed, it is a strip. */
import type { ReactNode } from "react";
import { skillTitle } from "../../catalog.tsx";
import { Go, Input, plural, Select } from "../../ui.tsx";
import { canSwitchOff, type NodeKind, type WorkflowFix, type WorkflowNode, type WorkflowProblem } from "../../../../workflows/definition.ts";
import { Icon } from "../icons.tsx";
import { pieceOf, PieceTile } from "../piece.tsx";
import type { Bench, Pane } from "./bench.ts";
import { CONDITION, EXITS, GOES, KIND, nameOf, WORKERS, type Line } from "./model.ts";

type Props = Readonly<{ b: Bench; pane: Pane; open: boolean; onOpen: (open: boolean) => void; onPane: (pane: Pane) => void; error: string; repair: (fix: WorkflowFix) => void; point: (p: WorkflowProblem) => void; everywhere: (agent: string, skill: string) => void; /** Exporting, copying and removing the flow. */ flowTools: ReactNode }>;
export function Panel({ b, pane, open, onOpen, onPane, error, repair, point, everywhere, flowTools }: Props) {
  const { draft, one, line } = b, nodeOf = (id: string) => draft.nodes.find(n => n.id === id) ?? { name: "" };
  const wrong = b.problems?.length ?? 0, item = line ? "Ligação" : b.sel.size > 1 ? "Escolhidas" : "Etapa", some = !!line || b.sel.size > 0, now = pane || (some ? "item" : "flow");
  /** The same buttons, in the same order, with the panel open and closed: what is in one is in the other. */
  const tabs = <div className="fb-tabs" role="group" aria-label="O que o painel mostra"><button className="fb-b" aria-expanded={open} aria-label={open ? "Recolher o painel" : "Abrir o painel"} title={open ? "Recolher o painel" : "Abrir o painel"} onClick={() => onOpen(!open)}><Icon name={open ? "right" : "left"} /></button>
    <button className="fb-b" aria-pressed={open && now === "item"} disabled={!some} aria-label={some ? `Ver: ${item}` : "Etapa ou ligação"} title={some ? item : "Escolha uma etapa ou uma linha no board"} onClick={() => onPane("")}><Icon name="details" />{open && <span>{item}</span>}</button>
    <button className="fb-b" aria-pressed={open && now === "flow"} aria-label="Ver os dados do fluxo" title="Dados do fluxo" onClick={() => onPane("flow")}><Icon name="pen" />{open && <span>Dados</span>}</button>
    <button className={`fb-b ${wrong || error ? "t-warn" : "t-ok"}`} aria-pressed={open && now === "problems"} aria-label={`Ver o que falta: ${error ? "não consegui conferir" : wrong ? plural(wrong, "ponto", "pontos") : "nada"}`} title={wrong ? `Falta resolver ${plural(wrong, "ponto", "pontos")}` : "Nada falta"} onClick={() => onPane("problems")}><Icon name={wrong || error ? "alert" : "check"} />{open && <span>{wrong || error ? "Falta" : "Completo"}</span>}{wrong > 0 && <em>{wrong}</em>}</button></div>;
  if (!open) return <div role="complementary" className="fb-side fb-panel fb-closed" aria-label="Painel">{tabs}</div>;
  const frame = (label: string, title: string, note: string, children: ReactNode, tile?: ReactNode, foot?: ReactNode) => <div role="complementary" className="fb-side fb-panel" aria-label="Painel">{tabs}<section aria-label={label}><header>{tile}<span className="grow"><h2 tabIndex={-1}>{title}</h2><small>{note}</small></span></header><div className="fb-in">{children}</div>{foot}</section></div>;
  const target = (n: Pick<WorkflowNode, "id">, on: (typeof EXITS)[NodeKind][number]) => <Select key={on} label={GOES[on]} value={b.lines.find(l => l.from === n.id && l.on === on)?.to ?? ""} {...limitHint(b.lines.find(l => l.from === n.id && l.on === on))} onChange={to => to ? b.link(n.id, on, to, true) : b.cut(`${n.id} ${on}`)} options={[["", "Nenhum lugar"], ...b.nodes.filter(o => o.id !== n.id).map(o => [o.id, nameOf(o)] as const)]} />;

  const missing = (list: readonly WorkflowProblem[], look = true) => <ul className="fb-missing">{list.map((p, i) => <li key={i}><b>{p.message}</b>{p.todo && <p>{p.todo}</p>}{(p.fix || look && p.nodeId) && <span className="row">{p.fix && <button className="secondary" onClick={() => repair(p.fix!)}><Icon name="check" />{p.fix.label}</button>}{look && p.nodeId && <button className="secondary" onClick={() => point(p)}><Icon name="eye" />{p.fix?.kind === "limit" ? "Ver a linha" : "Ver a etapa"}</button>}</span>}</li>)}</ul>;
  /** What is wrong with the one that is open, with the button that solves it. */
  const mine = (is: (p: WorkflowProblem) => boolean) => { const list = b.problems?.filter(is) ?? []; return list.length > 0 && missing(list, false); };
  if (pane === "problems") return frame("O que falta no fluxo", "O que falta", error ? "Não consegui conferir" : b.problems?.length ? plural(b.problems.length, "ponto para resolver", "pontos para resolver") : "Nada falta", error ? <p className="notice bad">{error}</p> : missing(b.problems ?? []));
  if (pane !== "flow" && line) {
    const from = nodeOf(line.from), exits = EXITS[draft.nodes.find(n => n.id === line.from)!.kind];
    return frame("Ligação", "Ligação", `${nameOf(from)} → ${nameOf(nodeOf(line.to))}`, <>{mine(p => line.limit ? p.nodeId === line.limit.retry : !!p.fix && `${p.fix.from} ${p.fix.on}` === line.key)}<div className="fb-when" role="group" aria-label="Segue por aqui quando"><small>Segue por aqui quando</small><span className="seg">{exits.map(on => <button key={on} aria-pressed={on === line.on} onClick={() => { if (on !== line.on) b.when(line.key, on); }}>{CONDITION[on]}</button>)}</span></div>
      <Select label="Vai para" value={line.to} onChange={to => b.link(line.from, line.on, to)} options={b.nodes.filter(o => o.id !== line.from).map(o => [o.id, nameOf(o)] as const)} />
      {line.limit && <div className="fb-limit" role="group" aria-label="Limite de tentativas"><div><h3>Quantas vezes pode voltar</h3><span className="fb-times"><button className="fb-b" aria-label="Uma vez a menos" disabled={line.limit.times <= 1} onClick={() => b.limit(line.key, { times: line.limit!.times - 1 })}><Icon name="minus" /></button><output aria-live="polite">{plural(line.limit.times, "vez", "vezes")}</output><button className="fb-b" aria-label="Uma vez a mais" disabled={line.limit.times >= 5} onClick={() => b.limit(line.key, { times: line.limit!.times + 1 })}><Icon name="plus" /></button></span></div>
        <small>De 1 a 5. Assim as IAs não ficam repetindo e gastando.</small>{line.limit.sharedBy > 1 && <span><small>Este limite vale junto para {line.limit.sharedBy} linhas.</small><button className="secondary" title="Esta linha passa a ter as próprias tentativas" onClick={() => b.limit(line.key, "own")}><Icon name="copy" />Separar</button></span>}
        <Select label="Quando acabar, vai para" value={line.limit.then ?? ""} onChange={then => b.limit(line.key, { then })} options={[["", "Escolha"], ...b.nodes.filter(o => ["pause", "approval"].includes(o.kind) || o.id === line.limit!.then).map(o => [o.id, nameOf(o)] as const)]} /></div>}
      <button className="ghost bad" title="Tira esta ligação. Dá para desfazer. (Delete)" onClick={() => b.cut(line.key)}><Icon name="trash" />Tirar ligação</button></>);
  }
  if (pane !== "flow" && one) {
    const n = one, works = WORKERS.includes(n.kind), agent = b.agentOf(n), skills = b.skillsOf(n), first = draft.start === n.id;
    return frame(`Etapa: ${nameOf(n)}`, nameOf(n), KIND[n.kind], <>{mine(p => p.nodeId === n.id && p.fix?.kind !== "limit")}
      {works && <><Select label="Quem faz" value={n.agentId ?? ""} onChange={agentId => b.setNode(n.id, { agentId: agentId || null })} options={[["", "Escolha"], ...b.state.agents.map(a => [a.id, a.body.name] as const)]} />
        {agent && <div className="fb-knows"><h3>Skills de {agent.name} aqui</h3>{skills.length ? <ul>{skills.map(s => <li key={s.id}><PieceTile kind="skill" size={28} /><span className="grow"><b>{b.titleOf(s.id)}</b><small>{s.here ? "Só neste fluxo" : "Em todos os fluxos deste agente"}</small></span>
            {s.here && <><button className="link" onClick={() => everywhere(n.agentId!, s.id)}>Usar em todos</button><button className="icon" aria-label={`Tirar ${b.titleOf(s.id)} deste fluxo`} onClick={() => b.setNode(n.id, { skills: (n.skills ?? []).filter(x => x !== s.id) })}><Icon name="close" /></button></>}</li>)}</ul> : <p className="muted">Nenhuma ainda.</p>}
          <select aria-label="Dar uma skill só neste fluxo" value="" onChange={e => { if (e.target.value) b.giveSkill(e.target.value, n); }}><option value="">+ Dar uma skill só neste fluxo</option>{b.state.skills.filter(s => !skills.some(x => x.id === s.id)).map(s => <option key={s.id} value={s.id}>{skillTitle(s.body)}</option>)}</select>
          <Go to={`agentes/${n.agentId}`}>Abrir este agente</Go></div>}</>}
      {EXITS[n.kind].map(on => target(n, on))}
      {n.kind === "retry" && <Input label="Quantas vezes corrigir antes de parar" type="number" value={String(n.retries)} onChange={v => b.setNode(n.id, { retries: Math.min(5, Math.max(0, Math.trunc(Number(v)) || 0)) }, "retries")} />}
      {canSwitchOff(n) && <label className="switch"><input type="checkbox" aria-label={`Ligada: ${nameOf(n)}`} checked={!n.off} onChange={() => b.setNode(n.id, { off: !n.off })} />{n.off ? "Desligada: o trabalho passa direto" : "Ligada"}</label>}
      <Input label="Nome da etapa" value={n.name} onChange={name => b.setNode(n.id, { name }, `name ${n.id}`)} max={60} />
      <details><summary>Mais opções</summary><div className="stack">
        <Select label="O que acontece aqui" value={n.kind} onChange={kind => b.change(w => ({ ...w, nodes: w.nodes.map(x => x.id === n.id ? { ...x, kind, agentId: WORKERS.includes(kind) ? x.agentId ?? b.state.agents[0]?.id ?? null : null, retries: kind === "retry" ? x.retries || 2 : x.retries } : x), edges: w.edges.filter(e => e.from !== n.id || EXITS[kind].includes(e.on)) }))} options={KINDS.filter(k => k !== "retry" || n.kind === "retry").map(k => [k, KIND[k]] as const)} />
        {works && <Input label="Tempo máximo, em minutos" hint="Passou disso, o trabalho é interrompido." type="number" value={String(Math.ceil(n.timeoutS / 60))} onChange={v => b.setNode(n.id, { timeoutS: Math.min(120, Math.max(1, Math.trunc(Number(v)) || 1)) * 60 }, "time")} />}</div></details>
      <span className="row"><button className="secondary" disabled={first} title="O trabalho passa a começar por esta etapa" onClick={() => b.change(w => ({ ...w, start: n.id }))}>{first ? "O fluxo começa aqui" : "Começar por aqui"}</button><button className="ghost bad" title="Remove esta etapa do fluxo. Dá para desfazer." onClick={() => b.remove(new Set([n.id]))}><Icon name="trash" />Remover etapa</button></span></>, <PieceTile kind={pieceOf(n.kind)} size={34} />);
  }
  if (pane !== "flow" && b.sel.size > 1) return frame("Etapas escolhidas", `${b.sel.size} etapas escolhidas`, "Arraste uma para mover todas", <><span className="row"><button className="secondary" onClick={() => b.repeat(b.sel)}>Duplicar</button><button className="secondary" onClick={() => b.copy(b.sel)}>Copiar</button></span><button className="ghost bad" onClick={() => b.remove(b.sel)}><Icon name="trash" />Remover as {b.sel.size}</button><small className="muted">Ao duplicar ou copiar, as linhas entre elas vão junto.</small></>);
  const users = b.state.projects.filter(p => !p.archived && p.workflowId === b.flowId);
  return frame("Dados do fluxo", "Dados do fluxo", users.length ? `${plural(users.length, "projeto usa", "projetos usam")}: ${users.map(p => p.name).join(", ")}` : "Nenhum projeto usa ainda", <>
    <Input label="Nome do fluxo" value={draft.name} onChange={name => b.change(w => ({ ...w, name }), "name")} max={80} /><Input label="Descrição" value={draft.description} onChange={description => b.change(w => ({ ...w, description }), "about")} max={300} />
    {b.nodes.some(canSwitchOff) && <fieldset className="fb-on"><legend>Etapas ligadas</legend>{b.nodes.filter(canSwitchOff).map(n => <label key={n.id}><input type="checkbox" checked={!n.off} onChange={() => b.setNode(n.id, { off: !n.off })} /><span>{nameOf(n)}<small>{WORKERS.includes(n.kind) ? b.agentOf(n)?.name ?? "Sem agente" : KIND[n.kind]}</small></span></label>)}</fieldset>}</>, undefined, flowTools);
}
const limitHint = (l: Line | undefined) => l?.limit ? { hint: `Volta até ${plural(l.limit.times, "vez", "vezes")}. Clique na linha para mudar.` } : {};
const KINDS = Object.keys(KIND) as NodeKind[];

