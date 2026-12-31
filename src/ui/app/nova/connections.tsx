/**
 * Configurações, Conexões: the other AIs of the person that may ask things to the Primorion. Everything that is written in a file of
 * another program is shown before. Loaded only when this page opens. Nothing here asks the server by itself with the page still.
 */
import { useCallback, useEffect, useState } from "react";
import type { LogLine, McpKey } from "../../../mcp-proprio/keys.ts";
import type { Preview } from "../../../mcp-proprio/clients.ts";
import { api, ApiError } from "../api.ts";
import { Badge, Checks, dateTime, Dialog, Empty, Fold, Select, useApp } from "../ui.tsx";
import { Icon } from "./icons.tsx";
import { Skeleton } from "./motion.tsx";
import { Banks } from "./bancos.tsx";

type Key = McpKey & Readonly<{ usedThisHour: number }>;
type Board = Readonly<{ keys: readonly Key[]; log: readonly LogLine[]; windows: boolean }>;
type FileClient = "claude-app" | "claude-code" | "codex";
type Made = Readonly<{ id: string; file?: string; copy?: string | null; restart?: string; texts?: readonly Readonly<{ title: string; about: string; text: string }>[] }>;
const CLIENT: Record<McpKey["client"], string> = { "claude-app": "Claude (aplicativo)", "claude-code": "Claude Code (terminal)", codex: "Codex", outra: "Outra IA" };
const TOOL: Record<string, string> = { projetos: "Viu os projetos", pedidos: "Viu os pedidos", fluxos: "Viu os fluxos", erros: "Viu os erros", criar_projeto: "Criou um projeto", criar_pedido: "Criou um pedido", acompanhar: "Acompanhou um pedido", resultado: "Leu um resultado", o_que_mudou: "Viu o que mudou", comecar: "Começou um pedido", responder: "Respondeu às perguntas" };
const ASKED: Record<string, string> = { criar_projeto: "Pediu para criar um projeto", criar_pedido: "Pediu para criar um pedido", comecar: "Pediu para começar um pedido", responder: "Pediu para responder às perguntas" };
const LIMITS = ["5", "10", "20", "50", "100"] as const;

function Copy({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [said, setSaid] = useState("");
  return <button type="button" className="secondary" onClick={() => void navigator.clipboard.writeText(text).then(() => setSaid("Copiado"), () => setSaid("Não consegui copiar")).then(() => setTimeout(() => setSaid(""), 2500))}><Icon name="copy" />{said || label}</button>;
}

/** What will be written and where, before anything is. Then, what was done. */
function ConnectBox({ first, onClose, onDone }: { first: FileClient | "outra"; onClose: () => void; onDone: (board: Board) => void }) {
  const client = first, [seen, setSeen] = useState<Preview | null>(null), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), [made, setMade] = useState<Made | null>(null);
  useEffect(() => {
    if (client === "outra" || made) return;
    let live = true; setSeen(null); setProblem("");
    api<Preview>("mcp/preview", { client }).then(p => { if (live) setSeen(p); }, e => { if (live) setProblem(e instanceof ApiError ? e.message : "Não consegui conferir o arquivo."); });
    return () => { live = false; };
  }, [client, made]);
  const go = () => { setBusy(true); setProblem(""); api<Board & { made: Made }>("mcp/connect", { client }).then(b => { setMade(b.made); onDone(b); }, e => setProblem(e instanceof ApiError ? e.message : "Não deu certo. Nada foi mudado.")).finally(() => setBusy(false)); };
  const title = made ? (client === "outra" ? "Texto para a sua IA" : `${CLIENT[client]}: falta abrir de novo`) : first === "outra" ? "Conectar outra IA" : `Conectar: ${CLIENT[first]}`;
  return <Dialog title={title} onClose={onClose} wide>
    {made?.texts ? <div className="con-box">
      <div className="notice warn" role="status"><b>Este texto tem a chave desta conexão e aparece só agora.</b> Copie o que serve para a sua IA. Quem tiver a chave pode pedir coisas ao Primorion em seu nome, dentro do que você liberar.</div>
      {made.texts.map(t => <section key={t.title} className="con-text"><header><div className="told"><b>{t.title}</b><small className="muted">{t.about}</small></div><Copy text={t.text} /></header><pre className="con-pre" data-copy tabIndex={0}>{t.text}</pre></section>)}
      <div className="row con-end"><button type="button" className="primary" data-first onClick={onClose}>Já copiei</button></div>
    </div> : made ? <div className="con-box">
      <div className="notice" role="status"><b>Pronto deste lado.</b> A conexão foi escrita. Falta a sua IA ler.</div>
      <ol className="con-steps"><li>{made.restart?.replace(/^Depois, /, "").replace(/^./, c => c.toUpperCase())}</li><li>Volte a esta tela, com o Primorion aberto: a situação muda para <b>Conectado</b> quando ela achar o Primorion.</li><li>Peça a ela: “liste os meus projetos no Primorion”.</li></ol>
      {client === "claude-app" && <p className="muted">O Claude do terminal (Claude Code) é outro programa, com outra conexão. Se você também usa, conecte na linha dele.</p>}
      <dl className="facts con-facts"><dt>Arquivo mudado</dt><dd className="path" data-copy>{made.file}</dd><dt>Cópia de antes</dt><dd className="path" data-copy>{made.copy ?? "O arquivo não existia: foi criado agora."}</dd></dl>
      <p className="muted">Para desfazer, use “Desconectar” nesta tela: só a parte do Primorion sai do arquivo.</p>
      <div className="row con-end"><button type="button" className="primary" data-first onClick={onClose}>Entendi</button></div>
    </div> : <div className="con-box">
      {client === "outra" ? <>
        <p>O Primorion cria uma chave só para esta conexão e mostra o texto pronto para você colar na configuração de MCPs da sua IA. Nada é escrito em nenhum arquivo.</p>
        <p className="muted">A IA poderá ver os seus projetos e pedidos, criar projeto e criar pedido. Começar um pedido continua com você, até você ligar essa permissão aqui. Aprovar e trazer para a pasta do projeto são sempre seus.</p>
      </> : seen ? <>
        <p>O Primorion vai acrescentar a parte abaixo ao arquivo de configuração do {CLIENT[client]}. <b>O que já está no arquivo continua igual</b>{seen.exists ? ", e uma cópia dele, como está agora, fica guardada ao lado." : ". O arquivo ainda não existe e será criado."}</p>
        <dl className="facts con-facts"><dt>Arquivo</dt><dd className="path" data-copy>{seen.file}</dd></dl>
        <pre className="con-pre" data-copy tabIndex={0} aria-label="O que será escrito">{seen.text}</pre>
        <p className="muted">A chave aparece escondida aqui e vai inteira só para o arquivo. {seen.restart}</p>
        {seen.taken && <div className="notice warn" role="alert">Já existe nesse arquivo uma conexão chamada “primorion” que não foi feita por aqui. Para não estragar nada, o Primorion não mexe nela. Tire-a do arquivo e tente de novo.</div>}
      </> : !problem && <Skeleton rows={3} label="Conferindo o arquivo" />}
      {problem && <div className="notice bad" role="alert">{problem}</div>}
      <div className="row con-end"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button type="button" className="primary" data-first disabled={busy || (client !== "outra" && (!seen || seen.taken))} onClick={go}>{busy ? "Conectando…" : client === "outra" ? "Criar a chave e mostrar o texto" : "Escrever e conectar"}</button></div>
    </div>}
  </Dialog>;
}

function One({ k, change, busy, onLeave, onAllow }: { k: Key; change: (id: string, to: object, done: string) => void; busy: boolean; onLeave: () => void; onAllow: () => void }) {
  const { state } = useApp(), [choosing, setChoosing] = useState(false);
  const projects = state.projects.filter(p => !p.archived), allowed = projects.filter(p => k.projects.includes(p.id));
  return <li className={`con-one ${k.on ? "" : "con-resting"}`}>
    <header><span className="con-mark" aria-hidden="true"><Icon name="loop" /></span>
      <div className="told grow"><b>{k.name}</b><small className="muted">{k.name === CLIENT[k.client] ? "" : `${CLIENT[k.client]}. `}Conectada em {dateTime(k.createdAt)}. {k.lastAt ? `Falou com o Primorion pela última vez em ${dateTime(k.lastAt)}.` : "Ainda não falou com o Primorion."}</small></div>
      <label className="switch"><input type="checkbox" aria-label={`Conexão ${k.name}`} checked={k.on} disabled={busy} onChange={e => change(k.id, { on: e.target.checked }, e.target.checked ? "Conexão ligada." : "Conexão desligada. Ela não consegue pedir mais nada.")} />{k.on ? "Ligada" : "Desligada"}</label></header>
    <div className="con-can">
      <div className="con-row"><div className="told"><b>Ver, criar projeto e criar pedido</b><small className="muted">Vê projetos, pedidos, fluxos e erros, acompanha e lê resultados. O pedido criado fica guardado até alguém começar.</small></div><Badge tone={k.on ? "ok" : "idle"}>{k.on ? "Pode" : "Desligada"}</Badge></div>
      <div className="con-row"><div className="told"><b>Pode começar e responder</b><small className="muted">{k.mayStart ? "Ela começa os pedidos e responde às perguntas das etapas. As suas IAs trabalham e gastam o seu plano sem você clicar." : "Desligado: quem clica em Começar e responde às perguntas é você."}</small></div>
        <label className="switch"><input type="checkbox" aria-label={`${k.name} pode começar e responder`} checked={k.mayStart} disabled={busy || !k.on} onChange={e => e.target.checked ? onAllow() : change(k.id, { mayStart: false }, "Agora só você começa os pedidos.")} />{k.mayStart ? "Ligado" : "Desligado"}</label></div>
      <div className="con-row"><div className="told"><b>Aprovar, trazer para a pasta, apagar, instalar, contas e senhas</b><small className="muted">Nunca. Isso não existe para nenhuma IA conectada.</small></div><Badge tone="idle">Só você</Badge></div>
    </div>
    <div className="con-limits">
      <Select label="Limite por hora" hint={`Quantas vezes ela pode criar ou começar algo em uma hora. Usou ${k.usedThisHour} nesta hora.`} value={String(k.perHour)} onChange={v => change(k.id, { perHour: Number(v) }, "Limite salvo.")} options={[...new Set([...LIMITS, String(k.perHour)])].sort((a, b) => Number(a) - Number(b)).map(n => [n, `${n} por hora`] as const)} />
      <div className="field"><span className="con-label" id={`con-p-${k.id}`}>Projetos que ela pode usar</span><button type="button" className="con-choose" aria-describedby={`con-p-${k.id}`} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><span>{allowed.length ? allowed.length === 1 ? `Só ${allowed[0]!.name}` : `Só ${allowed.length} projetos` : "Qualquer projeto"}</span><Icon name="down" /></button>
        <small className="muted">{k.projects.length ? "Ela não vê os outros e não cria projeto novo." : "Ela vê todos, também os que você criar depois, e pode criar projeto novo."}</small></div>
    </div>
    {choosing && <Checks label="Escolha os projetos que esta IA pode usar" options={[["", "Qualquer projeto", "Todos os de agora e os que você criar depois."], ...projects.map(p => [p.id, p.name] as const)]} value={allowed.length ? allowed.map(p => p.id) : [""]}
      onChange={v => change(k.id, { projects: v.includes("") && allowed.length ? [] : v.filter(Boolean) }, v.includes("") && allowed.length || !v.some(Boolean) ? "Vale para qualquer projeto." : "Projetos salvos.")} empty="" />}
    <footer><small className="muted">{k.wrote ? <>Escrita em <span className="path" data-copy>{k.wrote.file}</span></> : "Feita com texto copiado: o Primorion não escreveu em nenhum arquivo."}</small><button type="button" className="secondary" disabled={busy} onClick={onLeave}><Icon name="undo" />Desconectar</button></footer>
  </li>;
}

/** One of the ways in: what it is, how it is now and the one next step. */
function Offer({ id, about, how, k, busy, onConnect, onLeave, onOn }: { id: FileClient; about: string; how: string; k: Key | undefined; busy: boolean; onConnect: () => void; onLeave: () => void; onOn: () => void }) {
  const name = CLIENT[id], [tone, word, says] = !k ? ["idle", "Não conectado", ""] as const : !k.on ? ["idle", "Desligado", "Está conectado, mas você desligou. Ele não consegue pedir nada."] as const : k.lastAt ? ["ok", "Conectado", `Falou com o Primorion pela última vez em ${dateTime(k.lastAt)}.`] as const : ["warn", "Falta abrir de novo", how] as const;
  return <li className="line" data-client={id}><div className="told"><span className="con-called"><b>{name}</b><Badge tone={tone}>{word}</Badge></span><small className="muted">{about}</small>{says && <small className="con-now">{says}</small>}</div>
    <span className="con-does">{!k ? <button type="button" className="primary" aria-label={`Conectar: ${name}`} onClick={onConnect}>Conectar</button> : <>{!k.on && <button type="button" className="primary" disabled={busy} aria-label={`Ligar: ${name}`} onClick={onOn}>Ligar</button>}{k.on && !k.lastAt && <button type="button" className="secondary" title="Escreve a conexão outra vez, com uma chave nova" aria-label={`Conectar de novo: ${name}`} onClick={onConnect}>Conectar de novo</button>}<button type="button" className="secondary" disabled={busy} aria-label={`Desconectar: ${name}`} onClick={onLeave}><Icon name="undo" />Desconectar</button></>}</span></li>;
}
/** How many lines of the log show at a time. */
const PART = 8;
export function Connections() {
  const { act, busy } = useApp();
  const [board, setBoard] = useState<Board | null>(null), [failed, setFailed] = useState(""), [box, setBox] = useState<FileClient | "outra" | null>(null), [leaving, setLeaving] = useState<Key | null>(null), [allowing, setAllowing] = useState<Key | null>(null), [older, setOlder] = useState<readonly LogLine[]>([]), [end, setEnd] = useState(false);
  const load = useCallback(() => api<Board>("mcp").then(b => { setBoard(b); setFailed(""); }, () => setFailed("Não consegui ler as conexões. Tente de novo.")), []);
  // Once on opening, and again when the person comes back to the window. Never by the clock.
  useEffect(() => { void load(); const back = () => { if (!document.hidden) void load(); }; addEventListener("focus", back); return () => removeEventListener("focus", back); }, [load]);
  const [many, setMany] = useState(PART);
  // The choice shows at once, and goes back if it was not kept.
  const change = (id: string, to: object, done: string) => { setBoard(b => b && { ...b, keys: b.keys.map(k => k.id === id ? { ...k, ...to } : k) }); void act(async () => setBoard(await api<Board>(`mcp/keys/${id}`, to)), done).then(ok => { if (!ok) void load(); }); };
  const leave = (k: Key) => void act(async () => { const b = await api<Board & { left: { cleaned: boolean; problem: string; file: string | null } }>(`mcp/keys/${k.id}/remove`, {}); setBoard(b); setLeaving(null); if (b.left.problem) throw new ApiError(`A conexão foi fechada, mas não consegui tirar a parte do Primorion de ${b.left.file}. ${b.left.problem}`); }, k.wrote ? "Desconectada. A parte do Primorion saiu do arquivo." : "Desconectada. A chave não abre mais nada.");
  const more = () => { const last = [...(board?.log ?? []), ...older].at(-1); if (last) void api<{ log: LogLine[] }>(`mcp/log/${last.id}`).then(r => { setOlder(o => [...o, ...r.log]); if (r.log.length < 30) setEnd(true); }, () => {}); };
  if (!board) return failed ? <div className="notice bad" role="alert">{failed} <button type="button" className="secondary" onClick={() => void load()}>Tentar de novo</button></div> : <Skeleton rows={4} label="Abrindo as conexões" />;
  const names = new Map(board.keys.map(k => [k.id, k.name])), lines = [...board.log, ...older];
  const offers: readonly (readonly [FileClient, string, string])[] = [
    ["claude-app", "O programa do Claude, com janela.", "Feche o Claude por completo, também perto do relógio, e abra de novo. Depois volte aqui."],
    ["claude-code", "O Claude do terminal e do editor de código. É separado do aplicativo.", "Feche o Claude Code e abra de novo. Depois volte aqui."],
    ["codex", "O Codex instalado no Windows: aplicativo, terminal e editor usam a mesma conexão.", "Feche o Codex e abra de novo. Depois volte aqui."],
  ];
  return <>
    <Banks />
    <Fold id="con-mcp" title="MCP do Primorion" note="Ligue aqui o Claude, o Codex ou outra IA que você usa fora do Primorion. Ela passa a pedir coisas a ele por você: “liste meus projetos”, “crie um pedido”, “como está o pedido?”. Funciona com o Primorion aberto.">
      <ul className="con-offers">{offers.map(([id, about, how]) => { const k = board.keys.find(x => x.client === id && !!x.wrote); return <Offer key={id} id={id} about={about} how={how} k={k} busy={busy} onConnect={() => setBox(id)} onLeave={() => setLeaving(k!)} onOn={() => change(k!.id, { on: true }, "Conexão ligada.")} />; })}
        <li className="line"><div className="told"><b>Outra IA</b><small className="muted">Cursor, Gemini, VS Code, opencode e outras{board.windows ? ", e as que rodam no Linux dentro do Windows" : ""}. Você recebe o texto pronto para copiar.</small></div><button type="button" className="secondary" onClick={() => setBox("outra")}>Outra IA</button></li></ul>
    </Fold>
    <Fold id="con-ias" title={`IAs conectadas (${board.keys.length})`} note="Cada uma tem a sua chave. Desligar vale na hora.">
      {board.keys.length ? <ul className="con-list">{board.keys.map(k => <One key={k.id} k={k} busy={busy} change={change} onLeave={() => setLeaving(k)} onAllow={() => setAllowing(k)} />)}</ul> : <Empty title="Nenhuma IA conectada">Enquanto não houver nenhuma, nada de fora consegue pedir coisas ao Primorion.</Empty>}
    </Fold>
    <Fold id="con-pedidos" title="O que foi pedido" note="Tudo o que as IAs conectadas pediram, do mais novo para o mais antigo, em partes. Este registro não é apagado." action={<button type="button" className="secondary" onClick={() => void load()} title="Lê de novo as conexões e o que foi pedido">Atualizar</button>}>
      {lines.length ? <><ul className="con-log">{lines.slice(0, many).map(l => { const refused = l.outcome.startsWith("recusado"), bad = l.outcome === "falhou"; return <li key={l.id}><time>{dateTime(l.at)}</time><b>{names.get(l.keyId) ?? "Conexão removida"}</b><span className="grow">{refused || bad ? ASKED[l.tool] ?? TOOL[l.tool] ?? l.tool : TOOL[l.tool] ?? l.tool}{(l.summary || l.outcome.startsWith("feito: ")) && <small className="muted" data-copy> {[l.summary, l.outcome.startsWith("feito: ") ? `(${l.outcome.slice(7)})` : ""].filter(Boolean).join(" ")}</small>}</span><Badge tone={refused ? "warn" : bad ? "bad" : "ok"}>{refused ? "Recusado" : bad ? "Falhou" : "Feito"}</Badge>{refused && <small className="muted con-why" data-copy>{l.outcome.replace(/^recusado: /, "")}</small>}</li>; })}</ul>
        <div className="row">{(many < lines.length || !end && lines.length % 30 === 0) && <button type="button" className="secondary" onClick={() => { if (many + PART > lines.length && !end && lines.length % 30 === 0) more(); setMany(many + PART); }}>Ver mais antigos<Icon name="down" /></button>}{many > PART && <button type="button" className="ghost" onClick={() => setMany(PART)}>Mostrar só os últimos</button>}</div></> : <Empty title="Nada foi pedido ainda" />}
    </Fold>
    {box && <ConnectBox first={box} onClose={() => setBox(null)} onDone={setBoard} />}
    {leaving && <Dialog title={`Desconectar ${leaving.name}?`} onClose={() => setLeaving(null)}><div className="con-box">
      <p>{leaving.wrote ? <>O Primorion tira a parte dele do arquivo <span className="path" data-copy>{leaving.wrote.file}</span>. O resto do arquivo fica como está.</> : "A chave desta conexão deixa de abrir qualquer coisa. O texto que você colou na sua IA pode ser apagado de lá."}</p>
      <div className="notice warn">Dá para conectar de novo quando quiser, com uma chave nova. O que ela pediu continua no registro.</div>
      <div className="row con-end"><button type="button" className="secondary" data-first onClick={() => setLeaving(null)}>Manter</button><button type="button" className="primary" disabled={busy} onClick={() => leave(leaving)}>Desconectar</button></div></div></Dialog>}
    {allowing && <Dialog title={`Deixar ${allowing.name} começar e responder?`} onClose={() => setAllowing(null)}><div className="con-box">
      <p>Com isto ligado, esta IA passa a:</p>
      <ul className="con-what"><li>começar os pedidos, sem você clicar em Começar;</li><li>responder às perguntas que as etapas fazem;</li><li>criar projetos do zero já liberados para as suas IAs trabalharem, sempre em uma cópia. Uma pasta sua que já existe continua esperando você liberar.</li></ul>
      <div className="notice warn"><b>As suas IAs vão trabalhar e gastar o seu plano a pedido dela</b>, até {allowing.perHour} vezes por hora. Aprovar o resultado e trazer para a pasta do projeto continuam só com você. Dá para desligar aqui a qualquer momento.</div>
      <div className="row con-end"><button type="button" className="secondary" data-first onClick={() => setAllowing(null)}>Deixar desligado</button><button type="button" className="primary" disabled={busy} onClick={() => { change(allowing.id, { mayStart: true }, "Ligado. Ela pode começar e responder."); setAllowing(null); }}>Ligar</button></div></div></Dialog>}
  </>;
}
