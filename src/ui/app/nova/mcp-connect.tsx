/** Connecting an MCP, for who never heard of one: what it needs, what to paste and where to find it, and whether it connected. */
import { useEffect, useId, useState } from "react";
import { mcpFault, mcpHere, type McpField, type McpReady, type McpResult } from "../../../catalog/mcps.ts";
import { api } from "../api.ts";
import { Dialog, useApp, Out } from "../ui.tsx";
import { FolderPicker } from "./folder.tsx";
import { Icon } from "./icons.tsx";
import { Done, Progress, Skeleton } from "./motion.tsx";
import { PieceTile } from "./piece.tsx";
import { useWatch } from "./activity.ts";
import { McpLeaving } from "./own.tsx";
import "./mcp-connect.css";

/** The MCPs of the Primorion with the situation of each one here. `reload` after connecting or taking one out. */
let lastSeen: readonly McpReady[] | null = null;
export function useMcps() {
  // What was read last shows at once. Without this, the list was drawn with one text and then with another, and the screen shrank and stretched.
  const [list, setList] = useState<readonly McpReady[] | null>(lastSeen), [error, setError] = useState("");
  const reload = () => api<readonly McpReady[]>("mcps/ready").then(l => { lastSeen = l; setList(l); setError(""); }, e => setError((e as Error).message));
  // The box that connects and the list under it are two screens: what changes in one is read again by the other.
  useEffect(() => { void reload(); const again = () => void reload(); addEventListener("primorion-mcps", again); return () => removeEventListener("primorion-mcps", again); }, []);
  return { list, error, reload };
}
export const when = (at: number) => new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
/** In one word, for lists and cards. */
export function McpStatus({ of: m, here = true }: { of: McpReady; here?: boolean }) {
  const [tone, label] = !m.launch ? ["idle", "Ainda não dá"] : !here ? ["idle", "Não instalado"] : !m.saved ? ["warn", "Falta conectar"] : !m.result ? ["warn", "Falta testar"] : !m.result.ok ? ["bad", "Não conectou"] : m.late && m.kept.length ? ["ok", "Respondeu"] : ["ok", "Conectado"];
  return <span className={`badge ${tone}`}>{label}</span>;
}
/** What the test of one that the person brought said, in the same words. */
export const McpOwnStatus = ({ of: r }: { of: McpResult | undefined }) => <span className={`badge ${!r ? "warn" : r.ok ? "ok" : "bad"}`}>{!r ? "Falta testar" : r.ok ? "Conectado" : "Não conectou"}</span>;
/** Opens it once, as it is written, to know whether it answers and what it can do. */
export function McpTry({ of: m, last, onClose, onDone }: { of: Readonly<{ id: string; name: string; target: string; http: boolean }>; last: McpResult | undefined; onClose: () => void; onDone: () => void }) {
  const { state } = useApp(), [r, setR] = useState(last), [working, setWorking] = useState(false), [fault, setFault] = useState(""), paused = !!state.settings.paused;
  const run = async () => { setWorking(true); setFault(""); try { setR(await api<McpResult>(`mcps/own/${m.id}`, {})); onDone(); } catch (e) { setFault((e as Error).message); } setWorking(false); };
  return <Dialog title={`Testar: ${m.name}`} onClose={onClose}><div className="stack mcp-connect">
    {working ? <section className="mcp-going" role="status"><b>Testando…</b><Progress label={`Testando ${m.name}`} /><small>Costuma levar poucos segundos. Se ele baixa arquivos, a primeira vez demora mais.</small></section>
      : r && !fault ? <section className={`mcp-result ${r.ok ? "ok" : "bad"}`} role={r.ok ? "status" : "alert"}>{r.ok ? <Done /> : <Icon name="alert" />}<div><b>{r.ok ? "Ele abriu e respondeu" : r.problem!.what}</b><p>{r.ok ? `Tem ${r.tools.length} ${r.tools.length === 1 ? "ferramenta" : "ferramentas"}.` : <><b>O que fazer:</b> {r.problem!.todo}</>}</p><small>Testado em {when(r.at)}</small></div></section> : null}
    {!working && r?.ok && r.tools.length > 0 && <details open><summary>O que ele sabe fazer ({r.tools.length})</summary><ul className="mcp-tools">{r.tools.map(t => <li key={t.name}><code>{t.name}</code>{t.about && <small>{t.about}</small>}</li>)}</ul></details>}
    <section><h3>O que o teste faz</h3><p>{m.http ? "O Primorion conversa com este endereço, pergunta o que ele sabe fazer e termina." : "O Primorion abre este programa no seu computador, pergunta o que ele sabe fazer e fecha."} Nenhuma ferramenta é usada, e nenhuma IA entra nisso.</p><p className="mcp-command"><code>{m.target}</code></p></section>
    {fault && <p className="notice bad" role="alert">{fault}</p>}{paused && <p className="notice warn">Tudo está parado. Clique em “Voltar a trabalhar” antes de testar.</p>}
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Fechar</button><button type="button" className="primary" disabled={working || paused} onClick={() => void run()}>{r ? "Testar de novo" : "Abrir e testar"}</button></footer></div></Dialog>;
}
function Field({ of: f, value, set, kept, fault }: { of: McpField; value: string; set: (v: string) => void; kept: boolean; fault: string }) {
  const id = useId(), [seen, setSeen] = useState(false), [picking, setPicking] = useState(false);
  return <div className="mcp-field"><label htmlFor={id}>{f.label}{f.optional && <small> (opcional)</small>}</label>
    <div className="row"><input id={id} type={f.secret && !seen ? "password" : "text"} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={value} maxLength={4000} placeholder={kept ? "Já guardada. Deixe vazio para usar a mesma." : `Ex.: ${f.example}`} aria-invalid={!!fault} aria-describedby={`${id}-ajuda`} onChange={e => set(e.target.value)} />
      {f.secret && <button type="button" className="secondary" aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon name="eye" />{seen ? "Esconder" : "Mostrar"}</button>}{f.folder && <button type="button" className="secondary" onClick={() => setPicking(true)}><Icon name="folder" />Procurar</button>}</div>
    {fault && <p className="t-bad" role="alert">{fault}</p>}
    <p id={`${id}-ajuda`} className="muted">{f.help}{f.link && <> <Out href={f.link}>Abrir a página</Out></>}</p>
    {picking && <FolderPicker start={value} onClose={() => setPicking(false)} onPick={p => { set(p); setPicking(false); }} />}</div>;
}
export function McpConnect({ id, onClose, onChange }: { id: string; onClose: () => void; /** Told after it was connected, tested or taken out. */ onChange?: () => void }) {
  const { state, act, busy } = useApp(), { list, error } = useMcps(), [now, setNow] = useState<McpReady | null>(null), m = now ?? list?.find(x => x.id === id) ?? null;
  const [typed, setTyped] = useState<Record<string, string>>({}), [tried, setTried] = useState(false), [working, setWorking] = useState(false), [editing, setEditing] = useState(false), [leaving, setLeaving] = useState(false), [fault, setFault] = useState("");
  useWatch(`mcp-${id}`);
  const changed = () => { dispatchEvent(new Event("primorion-mcps")); onChange?.(); };
  if (!m) return <Dialog title="Conectar um MCP" onClose={onClose}>{error || list ? <p className="notice bad" role="alert">{error || "Este MCP não existe mais."}</p> : <Skeleton rows={4} />}</Dialog>;
  const valueOf = (f: McpField) => typed[f.key] ?? m.values[f.key] ?? "", faults = m.fields.map(f => mcpFault(f, valueOf(f), f.secret && m.kept.includes(f.key))), paused = !!state.settings.paused;
  const run = async (route: string, body: object) => {
    setWorking(true); setFault("");
    try { setNow(await api<McpReady>(route, body)); setTyped({}); setTried(false); setEditing(false); } catch (e) { setFault((e as Error).message); }
    setWorking(false); changed();
  };
  const connect = () => { setTried(true); if (faults.every(f => !f)) void run(`mcps/connect/${m.id}`, { fields: Object.fromEntries(m.fields.map(f => [f.key, valueOf(f)])) }); };
  const mine = mcpHere(m, state.mcps), install = () => void act(() => api(`mcps/install/${m.id}`, {}), `${m.name}: instalado.`).then(ok => { if (ok) changed(); });
  const leave = <button type="button" className="link t-bad mcp-leave" onClick={() => setLeaving(true)}><Icon name="trash" />Desinstalar</button>;
  const npx = m.launch?.transport === "npx", here = m.launch?.transport === "http" && /^https?:\/\/127\./.test(m.launch.url), r = m.result, showing = !!r && !editing && !working;
  const head = <header className="mcp-top"><PieceTile kind="mcp" size={52} /><div><p>{m.summary}</p><span className="row"><McpStatus of={m} here={!!mine} /><small>{m.official ? `Oficial, feito por ${m.maker}` : m.maker === "Comunidade" ? "Feito pela comunidade" : `Feito por ${m.maker}`}</small>{m.tested && <small title="O Primorion abriu este MCP e ele respondeu">Testado no Windows em {m.tested}</small>}</span></div></header>;
  return <Dialog title={m.name} onClose={onClose}><div className="stack mcp-connect">{head}
    {!m.launch ? <><p className="notice warn">{m.why}</p><footer className="row end"><a className="secondary" href={m.site} target="_blank" rel="noreferrer">Página oficial<Icon name="leave" /></a><button className="primary" onClick={onClose}>Entendi</button></footer></>
      : !mine && !working ? <><section><h3>O que ele pode fazer</h3><ul className="bullets">{m.can.map(c => <li key={c}>{c}</li>)}</ul></section>{m.needs.length > 0 && <section><h3>O que você precisa ter</h3><ul className="mcp-needs">{m.needs.map(n => <li key={n}><Icon name="check" />{n}</li>)}</ul></section>}
          <section><h3>O que instalar faz</h3><p>Ele entra nos seus MCPs. Depois você conecta com a sua conta, se ele pedir. Nada roda só por instalar.</p><p className="muted">{m.risk}</p></section>
          <footer className="row end"><Out href={m.site}>Página oficial</Out><button className="ghost" onClick={onClose}>Agora não</button><button className="primary" disabled={busy} onClick={install}>Instalar</button></footer></>
      : working ? <section className="mcp-going" role="status"><b>Conectando ao {m.name}…</b><Progress label={`Conectando ao ${m.name}`} /><small>{npx ? "Na primeira vez ele baixa arquivos e pode levar alguns minutos." : "Costuma levar poucos segundos."}</small></section>
      : showing ? <><section className={`mcp-result ${r.ok ? "ok" : "bad"}`} role={r.ok ? "status" : "alert"}>{r.ok ? <Done /> : <Icon name="alert" />}<div><b>{r.ok ? m.late && m.kept.length ? `O ${m.name} abriu e respondeu` : `Conectado ao ${m.name}` : r.problem!.what}</b><p>{r.ok ? `Ele tem ${r.tools.length} ${r.tools.length === 1 ? "ferramenta" : "ferramentas"}. ${m.late && m.kept.length ? "Este MCP só confere a chave quando é usado, então ainda não dá para garantir que ela está certa." : ""}` : <><b>O que fazer:</b> {r.problem!.todo}</>}</p><small>Testado em {when(r.at)}</small></div></section>
          {r.ok && <><section><h3>O que ele pode fazer</h3><ul className="bullets">{m.can.map(c => <li key={c}>{c}</li>)}</ul></section>{r.tools.length > 0 && <details><summary>Ver as ferramentas ({r.tools.length})</summary><ul className="mcp-tools">{r.tools.map(t => <li key={t.name}><code>{t.name}</code>{t.about && <small>{t.about}</small>}</li>)}</ul></details>}<p className="notice info">Nesta versão, os agentes ainda não usam MCPs. Por enquanto, dá para conectar e conferir se funciona.</p></>}
          {fault && <p className="notice bad" role="alert">{fault}</p>}
          <footer className="row end">{leave}{m.fields.length > 0 && <button className="secondary" onClick={() => setEditing(true)}>Mudar os dados</button>}<button className={r.ok ? "secondary" : "primary"} disabled={paused} onClick={() => void run(`mcps/test/${m.id}`, {})}>Testar de novo</button>{r.ok && <button className="primary" onClick={onClose}>Fechar</button>}</footer></>
      : <form className="stack" onSubmit={e => { e.preventDefault(); connect(); }} noValidate>
          {m.needs.length > 0 && <section><h3>Antes, confira se você tem</h3><ul className="mcp-needs">{m.needs.map(n => <li key={n}><Icon name="check" />{n}</li>)}</ul></section>}
          {m.fields.length > 0 && <section><h3>Preencha</h3>{m.fields.map((f, i) => <Field key={f.key} of={f} value={valueOf(f)} set={v => setTyped({ ...typed, [f.key]: v })} kept={f.secret && m.kept.includes(f.key)} fault={tried ? faults[i]! : ""} />)}{m.fields.some(f => f.secret) && <p className="mcp-safe"><Icon name="shield" />Fica guardado neste computador, cifrado pelo Windows. As IAs não veem.</p>}</section>}
          <section><h3>O que vai acontecer</h3><p>{npx ? `O Primorion baixa o MCP do ${m.name} do catálogo público de programas (npm), abre, pergunta o que ele sabe fazer e fecha.` : m.launch.transport === "program" ? `O Primorion abre o programa do ${m.name} que já está neste computador, pergunta o que ele sabe fazer e fecha.` : here ? `O Primorion conversa com o ${m.name} que está aberto neste computador e pergunta o que ele sabe fazer.` : `O Primorion conversa com o serviço do ${m.name} pela internet e pergunta o que ele sabe fazer.`} Nada seu é lido nem mudado neste teste.</p><p className="muted">{m.risk}</p>
            <details><summary>Detalhes técnicos</summary><p className="mcp-command"><code>{m.command}</code></p><Out href={m.site}>Página oficial</Out></details></section>
          {paused && <p className="notice warn">Tudo está parado. Clique em “Voltar a trabalhar” antes de conectar.</p>}{fault && <p className="notice bad" role="alert">{fault}</p>}
          <footer className="row end">{!editing && leave}<button type="button" className="ghost" onClick={() => editing ? setEditing(false) : onClose()}>{editing ? "Voltar" : "Depois"}</button><button className="primary" disabled={paused}>Conectar e testar</button></footer></form>}</div>{leaving && mine && <McpLeaving id={mine.id} onClose={() => setLeaving(false)} onDone={() => { setNow(null); setTyped({}); setTried(false); changed(); onClose(); }} />}</Dialog>;
}
