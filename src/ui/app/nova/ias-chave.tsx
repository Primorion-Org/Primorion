/** Configurações, IAs, “Para conversar”: the services by key and the Ollama. The simple in sight, and the numbers, the rules and their sources one click away. */
import { useEffect, useId, useState, type ReactNode } from "react";
import type { KeyedState } from "../../../chat/keyed.ts";
import type { AiUse } from "../../../chat/usage.ts";
import type { Fit, OllamaState } from "../../../chat/ollama.ts";
import { KEYED, readsImages, type KeyedAi } from "../../../chat/providers.ts";
import { api, type Diagnostics } from "../api.ts";
import { Badge, dateTime, Dialog, Go, Out, useApp, type Tone } from "../ui.tsx";
import { begin, cancel, taskOf, useWatch } from "./activity.ts";
import { Icon } from "./icons.tsx";
import { gigas, localAdvice, number, TalkSign, Used } from "./ias-chave-quota.tsx";
import { LeftNotice } from "./ias-chave-left.tsx";
import { AiSign } from "./ias.tsx";
import { Progress, Skeleton } from "./motion.tsx";

const PULL = "ollama-baixar", day = (iso: string) => iso.split("-").reverse().join("/"), sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** The graphics card, as the Diagnóstico saw it. Undefined while it did not look. */
function useCard() {
  const [card, setCard] = useState<{ name: string; memoryGb: number } | null | undefined>(undefined);
  useEffect(() => { let live = true; void api<Diagnostics>("diagnostics").then(d => { if (live && d.hardware) setCard(d.hardware.card); }, () => {}); return () => { live = false; }; }, []);
  return card;
}
/** One place for the use of today of every connected AI. */
function Today({ changed }: { changed: unknown }) {
  const [ais, setAis] = useState<readonly AiUse[] | null>(null), [error, setError] = useState("");
  useEffect(() => { void api<{ ais: AiUse[] }>("ais/usage").then(v => { setAis(v.ais); setError(""); }, e => setError((e as Error).message)); }, [changed]);
  return <section className="card" aria-label="Cota de hoje"><header className="card-head"><div><h2>Cota de hoje</h2><small className="muted">Quanto cada IA conectada foi usada hoje. O que resta e quando renova só aparecem quando o serviço informa ou publica o limite.</small></div></header>
    {error && <p className="notice bad" role="alert">{error}</p>}
    {!ais ? !error && <Skeleton rows={2} label="Contando o uso de hoje" /> : !ais.length ? <p className="muted">Nenhuma IA conectada ainda.</p> : <ul className="aik-quota">{ais.map(a => <li key={a.id} aria-label={`Cota: ${a.name}`}>
      <div className="aik-who">{a.place === "programa" ? <AiSign id={a.id} size={32} /> : <TalkSign id={a.id} size={32} />}<b>{a.name}</b></div>
      {a.quota ? <Used of={a.quota} /> : <div className="aik-use"><p><b>{number(a.messages)} {a.messages === 1 ? "mensagem" : "mensagens"}, {number(a.tokens)} tokens</b> hoje</p>
        <small>{a.place === "computador" ? "Roda neste computador, sem limite." : "Conta do Primorion. O limite não é informado."}{a.unknown > 0 && ` Em ${a.unknown === 1 ? "uma resposta, os tokens não foram informados" : `${a.unknown} respostas, os tokens não foram informados`}.`}</small></div>}</li>)}</ul>}
    <small className="muted">O Primorion só conta o que saiu daqui. Conversas apagadas saem da conta das IAs instaladas no computador.</small></section>;
}
/** The last answers, for coming back to this screen without waiting. */
let seen: { services: readonly KeyedState[] | null; local: OllamaState | null } = { services: null, local: null };
export function TalkAis() {
  const { state } = useApp(), [services, setServices] = useState<readonly KeyedState[] | null>(seen.services), [local, setLocal] = useState<OllamaState | null>(seen.local), [error, setError] = useState(""), [open, setOpen] = useState<string | null>(null), card = useCard();
  const load = () => void Promise.all([api<{ services: KeyedState[] }>("ais/keyed").then(v => setServices(v.services)), api<OllamaState>("ais/ollama").then(setLocal)]).then(() => setError(""), e => setError((e as Error).message));
  useEffect(load, []); useEffect(() => { seen = { services, local }; }, [services, local]);
  const downloading = local?.pull?.state === "baixando";
  // Only while something is coming.
  useEffect(() => { if (!downloading) return; const t = setInterval(() => { if (!document.hidden) void api<OllamaState>("ais/ollama").then(setLocal, () => {}); }, 1500); return () => clearInterval(t); }, [downloading]);
  const line = (id: string, name: string, about: ReactNode, badge: readonly [string, Tone], now: ReactNode, act: string, first = false) => <li key={id} aria-label={name}><div className="aik-line">
    <div className="aik-who"><TalkSign id={id} /><div><b>{name}</b><small>{about}</small></div></div><div><Badge tone={badge[1]}>{badge[0]}</Badge></div><div className="aik-now">{now}</div><div className="aik-do"><button type="button" className={first ? "primary" : "secondary"} onClick={() => setOpen(id)}>{act}</button></div></div></li>;
  const none = !!services && !services.some(s => s.saved) && !local?.model;
  return <><section className="card aik-group" aria-label="Para conversar"><header className="card-head"><div><h2>Para conversar</h2><small className="muted">Só conversam: respondem, perguntam e montam o pedido para você aprovar. Ainda não programam nem abrem as suas pastas. Para isso, use as IAs de cima.</small></div></header>
    {error && <p className="notice bad" role="alert">{error}</p>}
    {!services ? !error && <Skeleton rows={4} label="Vendo as IAs para conversar" /> : <><div className="aik-head" aria-hidden="true"><span>IA</span><span>Situação</span><span>Modelo</span><span /></div><ul>
      {KEYED.map((ai, i) => { const s = services.find(x => x.id === ai.id)!; return line(ai.id, ai.name, ai.good, !s.saved ? ["Sem chave", "idle"] : s.ready ? ["Pronta", "ok"] : s.tested?.ok === false ? ["Com problema", "bad"] : ["Falta testar", "warn"],
        <small className="muted">{s.saved ? s.model ?? "Falta escolher" : "Nada ainda."}</small>, s.saved ? "Ajustar" : "Usar uma chave", none && i === 0); })}
      {line("ollama", "Ollama", <>Roda neste computador, e nada sai dele. {local && localAdvice(local.memory, card).text}</>, !local ? ["Procurando", "idle"] : downloading ? ["Baixando", "info"] : local.model ? local.running ? ["Pronta", "ok"] : ["Fechado", "warn"] : local.running ? ["Falta escolher", "warn"] : ["Não encontrado", "idle"],
        downloading ? <Coming of={local!} /> : <small className="muted">{local?.model ?? "Sem limite de uso."}</small>, local?.model ? "Ajustar" : local?.running ? "Escolher modelo" : "Ver como usar")}</ul></>}
    <LeftNotice />
    {open && open !== "ollama" && services && <Service ai={KEYED.find(k => k.id === open)!} state={services.find(s => s.id === open)!} paused={!!state.settings.paused} changed={next => setServices(services.map(s => s.id === next.id ? next : s))} onClose={() => setOpen(null)} />}
    {open === "ollama" && <Local state={local} card={card} paused={!!state.settings.paused} changed={setLocal} onClose={() => { setOpen(null); }} />}</section>
    <Today changed={`${local?.model ?? ""} ${JSON.stringify(services?.map(x => x.quota.lines))}`} /></>;
}

const FACTS: readonly (readonly [keyof KeyedAi["facts"], string])[] = [["training", "O que faz com o que você envia"], ["use", "Para que serve"], ["limits", "Limites"], ["size", "Tamanho da conversa"], ["signup", "Pede telefone ou cartão?"]];
function Facts({ ai }: { ai: KeyedAi }) {
  return <details><summary>Regras e limites, com a fonte</summary><dl className="aik-facts">{[...FACTS.map(([key, label]) => [label, ai.facts[key]] as const), ["Imagem", ai.images.fact] as const].map(([label, f]) => <div key={label}><dt>{label}</dt><dd>{f.text ?? "Não informado na página oficial."}<small>Lido em {day(f.on)}, em <a href={f.from} target="_blank" rel="noreferrer">{f.from.replace("https://", "")}</a></small></dd></div>)}
    <div><dt>Quando renova</dt><dd>{ai.renews[0]!.toUpperCase() + ai.renews.slice(1)}.</dd></div><div><dt>Endereço usado</dt><dd><code>{ai.base}</code></dd></div></dl></details>;
}
function Service({ ai, state: s, paused, changed, onClose }: { ai: KeyedAi; state: KeyedState; paused: boolean; changed: (s: KeyedState) => void; onClose: () => void }) {
  const { state } = useApp(), field = useId(), [key, setKey] = useState(""), [seen, setSeen] = useState(false), [working, setWorking] = useState(false), [fault, setFault] = useState(""), [view, setView] = useState<"tudo" | "chave" | "sair">("tudo");
  const [failed, setFailed] = useState<{ text: string; offer: string | null } | null>(null);
  const run = async (route: string, body: object) => { setWorking(true); setFault(""); setFailed(null); try { const next = await api<KeyedState>(`ais/keyed/${ai.id}${route}`, body); changed(next); if (next.failed) setFailed({ text: next.failed, offer: next.offer }); return true; } catch (e) { setFault((e as Error).message); return false; } finally { setWorking(false); } };
  const connect = () => void run("", { key }).then(ok => { if (ok) { setKey(""); setView("tudo"); } });
  const asking = !s.saved || view === "chave", problem = fault && <p className="notice bad" role="alert">{fault}</p>, stopped = paused && <p className="notice warn">Tudo está parado. Clique em “Voltar a trabalhar” antes de testar.</p>;
  const first = s.models.filter(m => s.proven.includes(m.id) || ai.recommended.includes(m.id)), other = s.models.filter(m => !first.includes(m)), option = (m: KeyedState["models"][number]) => <option key={m.id} value={m.id}>{m.id}{m.id === s.recommended ? s.proven.includes(m.id) ? " (recomendado, já respondeu aqui)" : " (recomendado)" : s.proven.includes(m.id) ? " (já respondeu aqui)" : ""}{readsImages(ai, m.id, s.models) ? ", lê imagem" : ""}{m.free === false ? ", pode cobrar ou não abrir no plano grátis" : ""}</option>;
  // What just failed, or what is kept as failed, always with the next one to try.
  const said = failed?.text ?? (s.tested && !s.tested.ok ? s.tested.text : ""), offer = failed ? failed.offer : s.offer;
  return <Dialog title={ai.name} onClose={onClose}><div className="stack aik-box"><header className="aik-top"><TalkSign id={ai.id} size={48} /><div><p>{ai.good}</p><Badge tone={s.ready ? "ok" : "idle"}>{s.ready ? "Pronta para conversar" : "Só conversa, não programa"}</Badge></div></header>
    {view === "sair" ? <><p>A chave sai deste computador, e {ai.name} deixa de responder nas conversas. As conversas continuam guardadas. Para voltar, é só colar a chave de novo. Na página do serviço, a chave continua existindo até você apagar lá.</p>{problem}
        <footer className="row end"><button className="ghost" onClick={() => setView("tudo")}>Voltar</button><button className="danger" disabled={working} onClick={() => void run("/remove", {}).then(ok => { if (ok) onClose(); })}>Desconectar</button></footer></>
      : asking ? <form className="stack aik-box" noValidate onSubmit={e => { e.preventDefault(); connect(); }}><p className="notice warn">{ai.care}</p>
        <section><h3>Como conseguir a chave</h3><ol className="aik-steps">{ai.steps.map(x => <li key={x}>{x}</li>)}</ol><Out href={ai.site}>Abrir a página</Out></section>
        <div className="aik-key"><label htmlFor={field}>Chave</label><div className="row"><input id={field} type={seen ? "text" : "password"} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" maxLength={400} value={key} placeholder={ai.prefix ? `Começa com ${ai.prefix}` : "Cole aqui"} aria-invalid={!!fault} onChange={e => { setKey(e.target.value); setFault(""); }} /><button type="button" className="secondary" aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon name="eye" />{seen ? "Esconder" : "Mostrar"}</button></div>
          <p className="aik-safe"><Icon name="shield" />Fica neste computador, cifrada pelo Windows, e só vai {ai.sentTo.replace(/ e à empresa.*/, "")}. O Primorion não mostra de novo.</p></div>
        <section><h3>O que vai {ai.sentTo}</h3><p>O que você escrever na conversa, o que anexar nela e os nomes dos seus projetos. O resumo de um projeto só vai se você permitir, um projeto de cada vez.</p></section><Facts ai={ai} />{stopped}{problem}
        <footer className="row end"><button type="button" className="ghost" onClick={() => s.saved ? setView("tudo") : onClose()}>{s.saved ? "Voltar" : "Depois"}</button><button className="primary" disabled={working || paused || !key.trim()}>{working ? "Testando…" : "Conectar e testar"}</button></footer><small className="muted">O teste faz uma pergunta curta, e usa 1 pedido da sua cota.</small></form>
      : <>{said && !fault && <div className="notice bad aik-failed" role="alert"><p>{said}</p>{offer && <button type="button" className="secondary" disabled={working || paused} onClick={() => void run("", { model: offer })}>Tentar {offer}</button>}</div>}{problem}{stopped}
        {s.models.length > 0 && <label className="aik-key"><b>Modelo</b><select value={s.model ?? ""} disabled={working || paused} onChange={e => void run("", { model: e.target.value })}>{!s.model && <option value="" disabled>Escolha</option>}{first.length > 0 && other.length > 0 ? <><optgroup label="Recomendados e já provados">{first.map(option)}</optgroup><optgroup label="Outros, ainda não provados">{other.map(option)}</optgroup></> : s.models.map(option)}</select><small className="muted">{working ? "Testando este modelo…" : `${number(s.models.length)} para conversar, pela lista do serviço${s.tested ? ` em ${dateTime(s.tested.at)}` : ""}. Trocar testa na hora, usa 1 pedido e só grava se o modelo responder.`}</small></label>}
        {s.models.length > 0 && <p className="notice info">{s.recommended ? <><b>Recomendado: {s.recommended}.</b> {ai.why}</> : "Nenhum dos modelos que indicamos está na lista deste serviço hoje. Escolha um: ele é testado na hora."}</p>}
        {s.bad.length > 0 && <details><summary>Não responderam ({s.bad.length})</summary><ul className="aik-list">{s.bad.map(b => <li key={b.id}><div><b>{b.id}</b><small>Não respondeu: {b.why} Fica fora da lista por alguns dias.</small></div><span /><button type="button" className="secondary" disabled={working} onClick={() => void run("/retry", { model: b.id })}>Voltar para a lista</button></li>)}</ul></details>}
        <p className="muted">O uso de hoje fica em “Cota de hoje”, nesta tela.</p>
        <section><h3>Projetos que {ai.name} conhece</h3>{s.knows.length ? <ul className="aik-list">{s.knows.map(id => { const p = state.projects.find(x => x.id === id); return <li key={id}><div><b>{p?.name ?? "Projeto removido"}</b><small>O resumo deste projeto vai {ai.sentTo}.</small></div><span /><button type="button" className="secondary" disabled={working} onClick={() => void run("/projects", { projectId: id, allow: false })}>Parar de enviar</button></li>; })}</ul> : <p className="muted">Nenhum. Ela só sabe os nomes. Você permite na própria conversa, um projeto de cada vez.</p>}</section>
        <p className="notice warn">{ai.care}</p><Facts ai={ai} />
        <footer className="row end aik-foot"><button type="button" className="ghost bad aik-out" disabled={working} onClick={() => { setFault(""); setView("sair"); }}>Desconectar</button><button className="secondary" disabled={working} onClick={() => { setFault(""); setView("chave"); }}>Trocar a chave</button><button className={s.ready ? "secondary" : "primary"} disabled={working || paused} onClick={() => void run("/test", {})}>{working ? "Testando…" : "Testar de novo"}</button>{s.ready && <Go kind="primary" to="conversas">Conversar</Go>}</footer></>}</div></Dialog>;
}

const FIT: Record<Fit, readonly [string, Tone]> = { bom: ["Bom aqui", "ok"], lento: ["Vai ser lento", "warn"], nao: ["Não recomendo", "bad"] };
const fitOf = (fit: Fit, weak: boolean) => fit === "bom" && weak ? ["Cabe, mas é lento", "warn"] as const : FIT[fit];
function Coming({ of: s }: { of: OllamaState }) {
  const p = s.pull!, share = p.total ? Math.floor(p.done / p.total * 100) : null;
  return <div className="aik-use"><p>{share === null ? "Começando…" : `${share}%, ${gigas(p.done)} de ${gigas(p.total)}`}</p><Progress label={`Baixando ${p.model}`} {...(share === null ? {} : { value: p.done / p.total })} /></div>;
}
/** Goes on with the box closed, and the corner tells how it ended. */
const follow = (model: string) => void begin({ id: PULL, title: `Baixar ${model}`, doing: "O Ollama está baixando o modelo", done: "O modelo está pronto para usar.", back: { path: "configuracoes/ias" } }, async signal => {
  signal.addEventListener("abort", () => { void api("ais/ollama/stop", {}).catch(() => {}); }, { once: true });
  for (;;) { await sleep(3000); if (signal.aborted) return; const s = await api<OllamaState>("ais/ollama").catch(() => null); if (s && s.pull?.state !== "baixando") { if (s.pull?.state === "falhou") throw new Error(s.pull.text); return; } }
});
function Local({ state: s, card, paused, changed, onClose }: { state: OllamaState | null; card: Parameters<typeof localAdvice>[1]; paused: boolean; changed: (s: OllamaState) => void; onClose: () => void }) {
  const [working, setWorking] = useState(false), [fault, setFault] = useState(""), [leaving, setLeaving] = useState<{ id: string; size: number } | null>(null), [want, setWant] = useState<OllamaState["offers"][number] | null>(null); useWatch(PULL);
  const run = async (route: string, body?: object) => { setWorking(true); setFault(""); try { changed(await api<OllamaState>(`ais/ollama${route}`, body)); return true; } catch (e) { setFault((e as Error).message); return false; } finally { setWorking(false); } };
  /** The answer of this computer comes in an instant: the button waits a little, so that it is read, and then it says what was found. */
  const [sought, setSought] = useState(""), look = async () => { setSought(""); setWorking(true); await sleep(700); if (await run("")) setSought(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })); };
  useEffect(() => { void run(""); }, []);
  if (!s) return <Dialog title="Ollama" onClose={onClose}>{fault ? <p className="notice bad" role="alert">{fault}</p> : <Skeleton rows={4} />}</Dialog>;
  const advice = localAdvice(s.memory, card), away = (m: { id: string; size: number }) => <button type="button" className="ghost bad" disabled={working} onClick={() => setLeaving(m)}>Remover do computador</button>;
  const sure = (id: string) => leaving?.id === id && <div className="notice warn aik-sure" role="group" aria-label={`Remover ${id}`}><p>Remover {id} libera cerca de {gigas(leaving.size)}. Para ter de volta, é preciso baixar de novo.</p><span className="row"><button type="button" className="ghost" onClick={() => setLeaving(null)}>Voltar</button><button type="button" className="danger" disabled={working} onClick={() => void run("/remove", { model: id }).then(() => setLeaving(null))}>Remover</button></span></div>;
  const pull = s.pull, coming = pull?.state === "baixando", offers = s.offers.filter(o => !o.here), stop = () => { if (taskOf(PULL)?.state === "running") cancel(PULL); void run("/stop", {}); };
  return <Dialog title="Ollama" onClose={onClose}><div className="stack aik-box"><header className="aik-top"><TalkSign id="ollama" size={48} /><div><p>Modelos que rodam neste computador. O que você conversa não sai daqui, e não há limite de uso.</p><Badge tone={s.model ? "ok" : "idle"}>{s.model ? `Conversando com ${s.model}` : "Só conversa, não programa"}</Badge></div></header>
    {fault && <p className="notice bad" role="alert">{fault}</p>}
    <p className={`notice ${advice.weak ? "warn" : "info"}`}>{advice.text}</p>
    {!s.running ? <>{sought && !fault && <p className="notice warn" role="status"><b>Procurei às {sought} e não encontrei o Ollama aberto.</b> Se ele está instalado, abra pelo menu Iniciar e espere o ícone aparecer perto do relógio.</p>}<section><h3>{s.model ? "O Ollama está fechado" : "Não encontrei o Ollama aberto"}</h3><p>Se ele já está instalado, abra pelo menu Iniciar e clique em “Procurar de novo”. Se não, é um programa grátis:</p><ol className="aik-steps"><li>Baixe na página oficial e instale. Não pede senha de administrador.</li><li>Ele pede Windows 10 22H2 ou mais novo, e 4 GB livres, fora os modelos.</li><li>Volte aqui e clique em “Procurar de novo”.</li></ol><Out href={s.site}>Página oficial do Ollama</Out></section>
        <footer className="row end aik-foot">{s.model && <button className="ghost bad aik-out" disabled={working} onClick={() => void run("", { model: null })}>Deixar de usar</button>}<button className="ghost" onClick={onClose}>Fechar</button><button className="primary aik-look" aria-busy={working} onClick={() => { if (!working) void look(); }}>{working ? "Procurando…" : "Procurar de novo"}</button></footer></>
      : <><section><h3>Instalados</h3>{s.models.length ? <ul className="aik-list">{s.models.map(m => <li key={m.id} aria-current={m.id === s.model || undefined}><div><b>{m.id}</b><small>{gigas(m.size)}{m.id === s.recommended && ", o que melhor cabe aqui"}</small></div><Badge tone={fitOf(m.fit, advice.weak)[1]}>{fitOf(m.fit, advice.weak)[0]}</Badge>{m.id === s.model ? <button type="button" className="secondary" disabled={working} onClick={() => void run("", { model: null })}>Deixar de usar</button> : <button type="button" className={!s.model && m.id === s.recommended ? "primary" : "secondary"} disabled={working} onClick={() => void run("", { model: m.id })}>Usar</button>}{away(m)}{sure(m.id)}</li>)}</ul> : <p className="muted">Nenhum modelo de conversa ainda.</p>}
          {s.others.length > 0 && <ul className="aik-list">{s.others.map(m => <li key={m.id}><div><b>{m.id}</b><small>{gigas(m.size)}, não é de conversa</small></div><span /><span />{away(m)}{sure(m.id)}</li>)}</ul>}
          {s.cloud.length > 0 && <p className="muted">{s.cloud.join(", ")}: {s.cloud.length === 1 ? "roda" : "rodam"} na nuvem do Ollama, e não aqui. Por isso não {s.cloud.length === 1 ? "entra" : "entram"} nesta lista.</p>}</section>
        {pull && (coming ? <div className="aik-pull" role="status"><b>Baixando {pull.model}</b><Coming of={s} /><div className="row"><button type="button" className="secondary" onClick={stop}>Parar</button><small className="muted">Pode fechar esta caixa: ele continua.</small></div></div> : <p className={`notice ${pull.state === "pronto" ? "info" : "warn"}`} role="status">{pull.state === "pronto" ? `${pull.model} está instalado. Clique em “Usar”.` : pull.text}</p>)}
        {offers.length > 0 && <details><summary>Baixar outro modelo</summary><ul className="aik-list">{offers.map(o => <li key={o.id}><div><b>{o.id}</b><small>{o.about}</small></div><Badge tone={fitOf(o.fit, advice.weak)[1]}>{fitOf(o.fit, advice.weak)[0]}</Badge><button type="button" className="secondary" disabled={working || coming || paused} title={`Tamanho lido em ${day(o.on)} na página do Ollama`} onClick={() => setWant(o)}><Icon name="download" />Baixar, até {o.gb.toLocaleString("pt-BR")} GB</button>{want?.id === o.id && <div className="notice warn aik-sure" role="group" aria-label={`Baixar ${o.id}`}><p><b>O que esperar:</b> {o.fit === "nao" ? "este modelo é grande demais para este computador, e pode nem abrir." : o.fit === "lento" || advice.weak ? "cada resposta pode demorar minutos." : "deve responder bem, mais devagar que pela internet."} Ocupa até {o.gb.toLocaleString("pt-BR")} GB no disco.</p><span className="row"><button type="button" className="ghost" onClick={() => setWant(null)}>Voltar</button><button type="button" className="secondary" disabled={working || coming || paused} onClick={() => { setWant(null); void run("/pull", { model: o.id }).then(ok => { if (ok) follow(o.id); }); }}>Baixar mesmo assim</button></span></div>}</li>)}</ul></details>}
        <p className="muted">Este computador tem {Math.round(s.memory / 1024 ** 3)} GB de memória, com {Math.round(s.free / 1024 ** 3)} livres agora{s.disk !== null && `, e ${gigas(s.disk)} livres no disco`}. “Bom”, “lento” e “não recomendo” são uma conta pela memória, não um teste. A escolha é sua.</p>
        <details><summary>Remover o programa Ollama</summary><p>Nas Configurações do Windows, abra “Aplicativos”, procure “Ollama” e clique em “Desinstalar”. Os modelos ficam na pasta .ollama, dentro da sua pasta de usuário: remova os modelos aqui antes de desinstalar. Se você mudou a pasta dos modelos, o desinstalador não os apaga.</p></details>
        <footer className="row end"><button className={s.model ? "ghost" : "secondary"} onClick={onClose}>Fechar</button>{s.model && <Go kind="primary" to="conversas">Conversar</Go>}</footer></>}</div></Dialog>;
}
