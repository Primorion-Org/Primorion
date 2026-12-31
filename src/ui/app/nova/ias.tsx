/** Configurações, IAs: each one in a line with named columns. It is turned on and off here, and what the activation is doing opens under it. */
import { ActivateAll } from "./ias-reativar.tsx";
import { useEffect, useRef, type CSSProperties } from "react";
import { AIS } from "../../../catalog/ais.ts";
import { api } from "../api.ts";
import { RELEASE } from "../operations.tsx";
import { Badge, Go, Out, isLive, useApp, type Tone } from "../ui.tsx";
import { ActivationWork, InstallWork, nextStep, onWindows, signedIn, standing, useReport, useSteps } from "./tools.tsx";
import "./ias.css";

/** Our own sign for each AI: its first letter in a colour. The logos belong to their companies. */
const SIGN: Readonly<Record<string, readonly [letters: string, colour: string]>> = { "claude-code": ["C", "#b4552d"], codex: ["Cx", "#0f766e"], gemini: ["G", "#2b62d9"], opencode: ["o", "#4b5563"] };
export function AiSign({ id, size = 40 }: { id: string; size?: number }) {
  const [letters, colour] = SIGN[id] ?? ["IA", "#4b5563"];
  return <span className="ai-sign" style={{ "--sign": colour, "--tile": `${size}px` } as CSSProperties} aria-hidden="true">{letters}</span>;
}
export function AiSettings() {
  const { state, act, busy, refresh } = useApp(), r = useReport(), steps = useSteps(r), { report } = r;
  const off = (state.settings.off ?? "").split(",").filter(Boolean), approved = state.real.ais.filter(a => a.approved).map(a => a.id as string);
  const save = (body: object, done: string) => void act(() => api("preferences", body), done);
  // The page knows that an AI is ready only after asking again.
  const running = !!report?.verification?.running, before = useRef(running);
  useEffect(() => { if (before.current && !running) void refresh(); before.current = running; }, [running]);
  // The sign-in ended: what every screen says of this AI may have changed.
  const entering = r.working, was = useRef(entering);
  useEffect(() => { if (was.current && !entering) void refresh(); was.current = entering; }, [entering]);
  return <section className="card ai-table"><header className="card-head"><div><h2>Suas IAs</h2><small className="muted">São elas que conversam, escrevem e revisam. Uma já basta: com duas ou mais, uma faz e outra confere.</small></div></header>
    {r.error && <p className="notice bad" role="alert">{r.error}</p>}
    <ActivateAll r={r} off={off} />
    {!state.real.ais.some(a => a.ready) && <p className="notice info">Sem nenhuma IA ainda? Comece pelas que rodam pela internet de graça: o opencode, aqui embaixo, ou uma chave grátis em “Para conversar”. O Ollama, que roda no computador, é a última opção.</p>}
    <div className="ai-head" aria-hidden="true"><span>IA</span><span>Situação</span><span>Onde ela trabalha</span><span>Ligar ou desligar</span></div>
    <ul>{AIS.map(({ id, name, company }) => {
      const ai = state.real.ais.find(a => a.id === id) ?? { ready: false, reason: "Reinicie o Primorion.", signedOut: false }, isOff = off.includes(id), tool = report?.tools.find(t => t.key === RELEASE.find(x => x[2] === id)?.[0]);
      const next = tool && report ? nextStep(tool, report) : null, work = tool?.key ? report!.verifications[tool.key] : undefined, going = !!work?.running, install = tool && report?.installation?.tool === tool.command ? report.installation : null, installing = !!install && ["running", "checking"].includes(install.state), queued = !!tool?.key && report!.queue.includes(tool.key);
      const enters = next?.kind === "login", out = !isOff && ai.ready && (enters || !!ai.signedOut);
      const [label, tone]: readonly [string, Tone] = isOff ? ["Desativada", "idle"] : going ? ["Ativando", "info"] : queued ? ["Na fila", "info"] : enters && tool && report ? standing(tool, report) : out ? ["Falta entrar na conta", "warn"] : ai.ready ? ["Ativada", "ok"] : tool && report ? standing(tool, report) : ["Falta ativar", "info"];
      return <li key={id} aria-label={name}><div className="ai-line">
        <div className="ai-who"><AiSign id={id} /><div><b>{name}</b><small>Empresa: {company === "equipe do opencode" ? "opencode, com modelos gratuitos" : company}</small></div></div>
        <div data-label="Situação"><Badge tone={tone}>{label}</Badge></div>
        <div data-label="Onde ela trabalha">{ai.ready && !isOff ? <select aria-label={`Onde usar ${name}`} title="Conversa: responde às suas perguntas. Projetos: também planeja, escreve e revisa." value={approved.includes(id) ? "projects" : "talk"} disabled={busy} onChange={e => { const use = e.target.value; save({ ai: id, use }, use === "talk" ? `${name}: só na conversa.` : `${name}: na conversa e nos projetos.`); }}><option value="projects">Conversa e projetos</option><option value="talk">Só conversa</option></select> : <small className="muted">{isOff ? "Em nenhum lugar, enquanto estiver desativada." : "Você escolhe depois de ativar."}</small>}</div>
        <div className="ai-do" data-label="Ligar ou desligar">{isOff ? <button className="primary" disabled={busy} onClick={() => save({ ai: id, off: false }, `${name} ativada.`)}>Ativar</button>
          : ai.ready && !enters ? <button className="secondary" disabled={busy} title="O Primorion deixa de chamar esta IA. Nada é desinstalado." onClick={() => save({ ai: id, off: true }, `${name} desativada.`)}>Desativar</button>
          : queued ? <button className="secondary" onClick={() => void r.send(`${tool!.key}-fila`, "unqueue", { tool: tool!.key })}>Sair da fila</button> : going || installing ? <small className="muted">Trabalhando nisso agora.</small> : <>{tool && !next && tool.state === "missing" ? <Out href={tool.site}>Como instalar</Out> : tool && <button className={!next || ["activate", "login"].includes(next.kind) ? "primary" : "secondary"} disabled={!next || r.working && next.kind === "login" || report!.installQueue.includes(tool.command) || r.paused || !!r.doing} onClick={() => steps.run(tool)}>{next?.kind === "activate" ? "Ativar" : next?.label ?? "Ativar"}</button>}</>}{tool && report && !isOff && !going && !installing && signedIn(tool, report) && <button className="ghost bad" disabled={r.working || r.paused} title="Sai da conta desta IA neste computador" onClick={() => steps.leave(tool)}>Desconectar</button>}{out && enters && !going && !installing && !queued && <button className="secondary" disabled={busy} title="O Primorion deixa de chamar esta IA. Nada é desinstalado." onClick={() => save({ ai: id, off: true }, `${name} desativada.`)}>Desativar</button>}</div></div>
        {!isOff && (!ai.ready || out) && !going && !installing && <p className="ai-note">{out ? !report ? "Vendo o que há neste computador…" : enters ? "Ela já foi ativada, mas está sem conta. O botão abre o seu navegador para você entrar. Depois o Primorion confere sozinho, sem ativar de novo." : "Ela já foi ativada, mas está sem conta. Entre na conta pelo terminal deste computador e, no Diagnóstico, clique em “Detalhes” e “Testar a conta”." : queued || tool && report?.installQueue.includes(tool.command) ? "Começa sozinha quando a outra terminar." : !next && report ? /npm run/.test(ai.reason) ? "Ela ainda não está neste computador. Instale pela página oficial e volte aqui para ativar." : ai.reason : next?.kind === "activate" ? "O Primorion confere uma vez se consegue controlar esta IA. Só depois ela pode trabalhar." : next?.kind === "look" ? "Ela fica no Linux do Windows, que está fechado. O botão abre só para olhar." : next?.kind === "login" ? "O seu navegador abre para você entrar na conta. O resto acontece sozinho." : next ? "É o que falta antes de ativar. O botão faz aqui mesmo." : "Vendo o que há neste computador…"}</p>}
        {install && (installing || install.state === "failed" || install.kind === "logout" && next?.kind === "login") && <InstallWork work={install} r={r} />}{work && !installing && (going || !isOff && !ai.ready && !(work.need === "login" && next?.kind === "login") && !(install && install.at > (work.ended ?? 0) && install.state === "failed")) && <ActivationWork work={work} windows={!!report && onWindows(report)} />}</li>; })}</ul>
    {off.length === AIS.length ? <p className="notice warn">Com todas desativadas, só dá para simular.</p> : !approved.some(id => !off.includes(id)) && <p className="notice warn">Nenhuma IA ligada pode trabalhar nos projetos. Só dá para conversar e simular.</p>}
    <footer className="ai-foot"><p className="muted">“Desativar” não desinstala nada: o Primorion só deixa de chamar aquela IA, a partir da próxima etapa.{state.runs.some(x => isLive(x) && x.mode === "real") && " Vale também para o pedido que está aberto."}</p><Go to="configuracoes/diagnostico">Conferir este computador</Go></footer>{steps.dialogs}</section>;
}
