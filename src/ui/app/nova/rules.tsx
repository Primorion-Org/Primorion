/** What was learned from the errors: each rule, where it holds, whether it is on, and whether the error came back in spite of it. */
import { api, type Rule } from "../api.ts";
import { Badge, dateTime, plural, projectName, useApp, Go } from "../ui.tsx";
import { Icon } from "./icons.tsx";
import "./rules.css";

export function RuleLine({ rule: r, onEdit, whole }: { rule: Rule; onEdit?: (() => void) | undefined; /** In the list of all of them, with the way to its error. */ whole?: boolean }) {
  const { state, act, busy } = useApp(), send = (body: object, done: string) => void act(() => api(`rules/${r.id}`, body), done), name = r.projectId ? projectName(state.projects, r.projectId) || r.projectName : r.projectName;
  return <article className={`rule ${r.on ? "" : "off"}`} aria-label={r.name}><header><Badge tone={r.on ? "ok" : "idle"}>{r.on ? "Ligada" : "Desligada"}</Badge>{r.projectId && !r.projectRemoved ? <select aria-label={`Onde vale: ${r.name}`} value={r.scope} disabled={busy} onChange={e => send({ scope: e.target.value }, e.target.value === "todos" ? "A regra vale para todos os projetos." : `A regra vale só para ${name}.`)}><option value="projeto">Só em {name}</option><option value="todos">Em todos os projetos</option></select> : <small>{r.scope === "todos" ? "Em todos os projetos" : `Só em ${r.projectName}, que saiu do Primorion`}</small>}
      <span className="row">{onEdit && <button className="secondary" onClick={onEdit}>Mudar o texto</button>}{whole && state.incidents.some(i => i.id === r.incidentId) && <Go to={`erros/${r.incidentId}`} label={`Abrir o erro ${r.incidentId}`}>{r.incidentId}</Go>}<button className="secondary" disabled={busy} aria-label={`${r.on ? "Desligar" : "Ligar"}: ${r.name}`} onClick={() => send({ on: !r.on }, r.on ? "Regra desligada. Os próximos pedidos não a levam." : "Regra ligada. Os próximos pedidos já a levam.")}>{r.on ? "Desligar" : "Ligar"}</button></span></header>
    <p className="pre">{r.text}</p>
    {r.returned > 0 && <p className="notice warn"><b>O erro voltou {plural(r.returned, "vez", "vezes")} em pedidos que já levavam esta regra{r.lastReturnAt ? `, a última em ${dateTime(r.lastReturnAt)}` : ""}.</b> Tente dizer de outro jeito, com um exemplo do que fazer.</p>}</article>;
}
export function RuleList({ rules, any }: { rules: readonly Rule[]; any: boolean }) {
  if (!rules.length) return <div className="card empty big-empty"><span className="empty-art"><Icon name="shield" /></span><strong>{any ? "Nenhuma regra com essa busca" : "Nenhuma regra ainda"}</strong>{!any && <p>Abra um erro, escreva o que as IAs devem fazer diferente e clique em “Usar esta regra”. Ela aparece aqui, para ligar e desligar.</p>}</div>;
  return <div className="card rule-list">{[...rules].sort((a, b) => Number(b.on && b.returned > 0) - Number(a.on && a.returned > 0) || Number(b.on) - Number(a.on) || b.createdAt - a.createdAt).map(r => <RuleLine key={r.id} rule={r} whole />)}<small className="muted">Uma regra vale para os pedidos criados depois de ligada. Os que já existem continuam como estavam.</small></div>;
}
