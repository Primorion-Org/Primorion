/** An AI that was activated and is without an account now. Said before it is used, with the button that solves it. */
import { useState } from "react";
import { AIS, listed, type ProviderName } from "../../../catalog/ais.ts";
import { whoWorks } from "../../../core/runs/who.ts";
import type { WorkflowNode } from "../../../workflows/definition.ts";
import { api, type Run, type RunDetail } from "../api.ts";
import { aiChoice, PROVIDER, Select, useApp } from "../ui.tsx";
import { Icon } from "./icons.tsx";
import "./contas.css";

const COMMAND: Readonly<Record<string, string>> = { "claude-code": "claude", codex: "codex", gemini: "agy" };
/** Begins the sign-in of an AI and goes to the screen that shows it: the browser that opened, the wait and the end. Without a way of opening it from here, the screen says what to do. */
export function useSignIn(): (ai: ProviderName | null) => void {
  const { state, act, go } = useApp(), entering = state.installing?.kind === "login" && ["running", "checking"].includes(state.installing.state);
  return ai => { if (!ai || !COMMAND[ai] || entering || state.settings.paused) return go("configuracoes/ias"); void act(() => api("diagnostics/install", { tool: COMMAND[ai], kind: "login" }).catch(() => {})).then(() => go("configuracoes/ias")); };
}
export function AccountGone() {
  const { state, busy } = useApp(), off = (state.settings.off ?? "").split(","), signIn = useSignIn();
  const gone = AIS.filter(({ id }) => !off.includes(id) && state.real.ais.some(a => a.id === id && a.ready && a.signedOut)), names = listed(gone.map(a => a.name));
  if (!gone.length) return null;
  const entering = state.installing?.kind === "login" && ["running", "checking"].includes(state.installing.state), enter = () => signIn(gone.length === 1 ? gone[0]!.id : null);
  return <div className="conta-gone" role="status"><Icon name="alert" /><div><b>Falta entrar na conta: {names}</b><small>{gone.length > 1 ? "Elas já foram ativadas, mas estão" : "Ela já foi ativada, mas está"} sem conta agora. Depois de entrar, não precisa ativar de novo.</small></div>
    <button type="button" className="secondary" disabled={busy} onClick={enter}>{entering ? "Acompanhar" : "Entrar na conta"}</button></div>;
}

/** An AI that is ready and only talks. Here it is let into the projects, where the choice is being made, and it says who receives the content. */
export function ForProjects({ id }: { id: ProviderName }) {
  const { state, act, busy } = useApp(), ai = AIS.find(a => a.id === id)!;
  if (!state.real.ais.some(a => a.id === id && a.ready && !a.approved)) return null;
  return <div className="conta-ask"><p><b>{ai.name} está pronta, mas só para conversar.</b> Nos projetos, ela lê e muda uma cópia, e o conteúdo do projeto é enviado {ai.sentTo}.</p>
    <button type="button" className="secondary" disabled={busy} onClick={() => void act(() => api("preferences", { ai: id, use: "projects" }), `${ai.name}: na conversa e nos projetos.`)}>Usar também nos projetos</button></div>;
}
const choices = (ais: ReturnType<typeof useApp>["state"]["real"]["ais"]) => AIS.filter(a => ais.some(x => x.id === a.id && x.ready));

/** Who does each step of a new request, worked out as the engine does. */
export function useWho(steps: readonly WorkflowNode[], old?: Run) {
  const { state } = useApp(), [ai, setAi] = useState<ProviderName | "">("");
  const released = AIS.map(a => a.id).filter(id => state.real.ais.some(a => a.id === id && a.ready && a.approved));
  const works = steps.filter(n => n.kind === "agent" || n.kind === "review").flatMap(n => { const agent = state.agents.find(a => a.id === n.agentId)?.body ?? old?.snapshot.agents.find(a => a.id === n.agentId); return agent ? [{ node: n, agent, by: whoWorks(agent.bindings, released, ai || null).map(b => b.provider) }] : []; });
  const lacking = works.filter(w => !w.by.length), only = ai || (released.length === 1 ? released[0]! : null);
  return { ai, setAi, works, lacking, /** One AI writes and reviews. */ alone: !lacking.length && works.some(w => w.node.kind === "review") ? only : null, /** Some agent has nobody: the choice comes to the front, and stays there while it is made. */ first: works.some(w => !whoWorks(w.agent.bindings, released).length) };
}
export function WhoWorks({ who }: { who: ReturnType<typeof useWho> }) {
  const { state } = useApp(), all = choices(state.real.ais), { ai, lacking } = who;
  if (!all.length || !who.works.length) return null;
  const wanted = ai ? [ai] : [...new Set(lacking.flatMap(w => w.agent.bindings.map(b => b.provider)))], talks = all.filter(a => state.real.ais.some(x => x.id === a.id && !x.approved) && wanted.includes(a.id));
  return <div className="conta-who"><Select label="Quem trabalha neste pedido" value={ai} onChange={who.setAi} options={[["", "Cada agente com a sua IA"], ...all.map(a => [a.id, `Só ${aiChoice(state.real, a.id)}`] as const)]} />
    {!ai && lacking.length > 0 && <p className="notice warn">{lacking[0]!.agent.name} usa {listed([...new Set(lacking[0]!.agent.bindings.map(b => PROVIDER[b.provider]!))])}, que ainda não {lacking[0]!.agent.bindings.length === 1 ? "pode" : "podem"} trabalhar nos projetos. Escolha acima uma IA para fazer tudo{talks.length ? ", ou libere aqui." : "."}</p>}
    {talks.map(a => <ForProjects key={a.id} id={a.id} />)}
    {who.alone && <small className="muted">{PROVIDER[who.alone]} faz tudo, inclusive a revisão, em outra sessão. Não haverá revisão por outra IA.</small>}</div>;
}

/** In a request that stopped, the person says who goes on. The Primorion never changes the AI by itself. */
export function StageAi({ detail, busy, command }: { detail: RunDetail; busy: boolean; command: (action: string, body: object, done?: string) => Promise<boolean> }) {
  const { state } = useApp(), it = detail.chooser, [picked, setPicked] = useState<ProviderName | "">(""), [everywhere, setEverywhere] = useState(false);
  // Let in just now, here or in another screen: “Iniciar” and “Continuar” already serve.
  if (!it || state.settings.paused || it.lack && it.wanted.some(id => state.real.ais.some(a => a.id === id && a.ready && a.approved))) return null;
  const all = choices(state.real.ais).filter(a => a.id !== it.provider), ai = all.find(a => a.id === picked)?.id ?? (it.lack ? all.find(a => it.wanted.includes(a.id))?.id : undefined) ?? all.find(a => state.real.ais.some(x => x.id === a.id && x.approved && !x.signedOut))?.id ?? all[0]?.id;
  if (!ai) return it.lack ? <p className="notice warn">{it.lack}</p> : null;
  const released = state.real.ais.some(a => a.id === ai && a.approved), waiting = detail.run.state === "PENDING", wrote = it.review && detail.stages.some(s => s.kind === "agent" && s.state === "SUCCEEDED" && s.provider === ai);
  const go = async () => { if (!await command("ai", { ai, node: everywhere ? null : it.node })) return; if (waiting || await command("resume", { reason: "", checkpoint: null })) await command("advance", {}, `${PROVIDER[ai]} vai fazer “${it.name}”.`); };
  return <section className="conta-stage" aria-label={`Escolher a IA de ${it.name}`}><div><h3>{it.lack ? `Quem faz “${it.name}”?` : `Passar “${it.name}” para outra IA?`}</h3><p>{it.lack || `${PROVIDER[it.provider!]} parou nesta etapa. Se preferir não esperar por ela, outra pode refazer a etapa do começo. O Primorion só troca se você mandar.`}</p></div>
    <div className="conta-pick"><Select label="Continuar com" value={ai} onChange={setPicked} options={all.map(a => [a.id, aiChoice(state.real, a.id)] as const)} /><label className="check"><input type="checkbox" checked={everywhere} onChange={e => setEverywhere(e.target.checked)} />Usar também nas outras etapas deste pedido</label>
      <button type="button" className={it.lack ? "primary" : "secondary"} disabled={busy || !released} onClick={() => void go()}>{waiting ? "Começar" : "Continuar"} com {PROVIDER[ai]}</button></div>
    <ForProjects id={ai} />{wrote && <small className="muted">{PROVIDER[ai]} já escreveu este resultado. Ela revisa em outra sessão, mas não será outra IA conferindo.</small>}</section>;
}
