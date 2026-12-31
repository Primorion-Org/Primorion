/** The Início is the conversation: the box to write never changes place. Before the first words, what waits for the person and where to begin are above it.
 * With a conversation open, in “inicio/c-…”, the answers take that place, and the list at the left goes on. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { causeOf, lower } from "../../../catalog/cause.ts";
import type { ChatAi, ChatList } from "../../../chat/chats.ts";
import type { OllamaState } from "../../../chat/ollama.ts";
import { api, type Diagnostics, type RunDetail, type RunSummary } from "../api.ts";
import { withoutAi } from "../runs.tsx";
import { Go, useApp } from "../ui.tsx";
import { useTasks } from "./activity.ts";
import { Halt } from "./activities.tsx";
import { Chat } from "./chat-door.tsx";
import { countWaiting, owner, Side, Watched, when } from "./home-side.tsx";
import { goesOn, isParked, Mark, recentProjects, useGoOn, waitOf } from "./common.tsx";
import { keepWish, readWish } from "./draft.ts";
import { NewRun } from "./feature.tsx";
import { AiSign } from "./ias.tsx";
import { TalkSign } from "./ias-chave-quota.tsx";
import { Reactivate, toRenew } from "./ias-reativar.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { PieceTile } from "./piece.tsx";
import { NewProjectDoor } from "./screens.tsx";
import { AccountGone } from "./contas.tsx";
import "./home.css";

/** Where the conversation keeps what was written before the first message. */
const DRAFT = "conversa-nova-inicio", SIDE = "primorion-inicio-conversas", SHOWN = 4;
const hello = (now: number) => { const h = new Date(now).getHours(); return h < 5 || h >= 18 ? "Boa noite" : h < 12 ? "Bom dia" : "Boa tarde"; };
const today = (now: number) => { const d = new Date(now), day = d.toLocaleDateString("pt-BR", { weekday: "long" }).replace("-feira", ""); return `${day[0]!.toUpperCase()}${day.slice(1)}, ${d.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`; };
/** When the person was here before this window opened. Reloading the page does not make it another visit. */
const since = (() => { try { const kept = sessionStorage.getItem("primorion-visita"); const at = kept ?? localStorage.getItem("primorion-visita") ?? "0"; sessionStorage.setItem("primorion-visita", at); localStorage.setItem("primorion-visita", String(Date.now())); return Number(at) || 0; } catch { return 0; } })();
const passed = (run: RunSummary) => run.tests?.kind === "documentos" || !run.tests?.total ? "" : run.tests.failed ? ` ${run.tests.failed} de ${run.tests.total} testes falharam.` : ` ${run.tests.passed === 1 ? "1 teste passou" : `${run.tests.passed} testes passaram`}.`;
/** Why it waits, in one sentence. */
function reason(run: RunSummary): string {
  if (run.waits === "start") return "Ainda não começou.";
  if (run.waits === "resume") return `Parado, esperando você continuar. ${goesOn(run)}`;
  if (run.waits === "result") return `Ficou pronto e espera a sua aprovação.${passed(run)}`;
  if (run.waits === "apply") return "Você aprovou. Falta trazer para a pasta do projeto.";
  if (run.waits === "questions") return "A IA parou em uma pergunta para você.";
  if (run.waits === "checks") return "Falta você autorizar os testes no seu computador.";
  if (run.waits === "design") return "O desenho ficou pronto e espera a sua aprovação.";
  const said = waitOf(run)?.[0] ?? "", cause = causeOf(run); if (cause && ["falha", "incerta"].includes(run.stopped ?? "falha")) return `Parou${run.nodeName ? ` em ${run.nodeName}` : ""}: ${lower(cause.text)}.`; return ["falha", "incerta"].includes(run.stopped ?? "falha") ? `Parou com problema${run.nodeName ? ` na etapa ${run.nodeName}` : ""}.${passed(run)}` : `${said}.`;
}
/** One thing that waits: why, and the button that solves it. A single question with short answers is answered here. */
function Waiting({ run }: { run: RunSummary }) {
  const { state, go, act, busy } = useApp(), goOn = useGoOn(), [asked, setAsked] = useState<RunDetail["questions"]>([]), project = owner(state, run), [, button] = waitOf(run)!;
  useEffect(() => { setAsked([]); if (run.waits !== "questions") return; let live = true; api<RunDetail>(`runs/${run.id}`).then(d => { if (live) setAsked(d.questions ?? []); }, () => {}); return () => { live = false; }; }, [run.id, run.version, run.waits]);
  const one = asked?.length === 1 ? asked[0]! : null, short = one && !withoutAi(state) && !state.settings.paused && one.opcoes.length > 0 && one.opcoes.length < 3 && one.opcoes.every(o => o.length <= 24) ? one : null;
  const answer = (said: string) => void act(() => api(`runs/${run.id}/answers`, { round: one!.round, answers: [said] }), "Resposta enviada. O pedido continua.");
  const open = <button className="secondary" aria-label={`${short ? "Outra resposta" : button}: ${run.title}`} onClick={() => go(`execucoes/${run.id}`)}>{short ? "Outra resposta" : button}<Icon name="forward" /></button>;
  return <li><Watched id={`execucao-${run.id}`} /><Mark project={project} /><div><b>{one?.pergunta ?? run.title}</b><small>{project.name}{one ? `, ${run.title}` : ""}. {short ? "Responder já faz a IA continuar, com a sua cota." : reason(run)}</small></div>
    <span>{short?.opcoes.map(o => <button key={o} className="secondary" disabled={busy} onClick={() => answer(o)}>{o}</button>)}{isParked(run) ? <><button className="secondary" aria-label={`Continuar: ${run.title}`} disabled={busy} onClick={() => goOn(run)}><Icon name="play" />Continuar</button><button className="inicio-door" aria-label={`Abrir: ${run.title}`} title="Abrir o pedido" onClick={() => go(`execucoes/${run.id}`)}><Icon name="forward" /></button></> : open}</span></li>;
}

const Line = ({ icon, title, about, children }: { icon: IconName; title: string; about: string; children: ReactNode }) => <li><span className="inicio-icon"><Icon name={icon} /></span><div><b>{title}</b><small>{about}</small></div><span>{children}</span></li>;
const WAY = [["you", undefined, "Você pede", "Em português, como pediria a uma pessoa"], ["agent", "pen", "Uma IA faz", "Em uma cópia, nunca na sua pasta"], ["agent", "eye", "Outra confere", "E o Primorion roda os testes"], ["you", undefined, "Você aprova", "Só então o seu projeto muda"]] as const;
/** With an AI and without any project: what the program is, and the ways to begin. */
function First({ alone, begin, write }: { /** Nobody answers yet: what was written becomes a request, that waits. */ alone: boolean; begin: (text: string) => void; write: () => void }) {
  return <><section className="inicio-card" aria-label="Apresentação"><div className="inicio-night"><h1>Conte o que você quer construir.</h1><p>Pode ser uma ideia solta. A IA pergunta o que faltar, cria a pasta e monta o pedido. Nada começa sem o seu sim.</p></div>
    <ol className="inicio-way" aria-label="Como o trabalho anda">{WAY.map(([kind, role, name, about]) => <li key={name}><PieceTile kind={kind} role={role} size={36} /><b>{name}</b><small>{about}</small></li>)}</ol></section>
    <section><h2>Três jeitos de começar</h2><ul className="inicio-card inicio-rows">
      {alone ? <Line icon="chat" title="Quero criar algo do zero" about="Escreva aqui embaixo o que você quer. O projeto nasce agora, e o pedido espera a sua IA."><button className="secondary" onClick={write}>Criar o projeto</button></Line> : <Line icon="chat" title="Quero criar algo do zero" about="Um site, um sistema, um aplicativo. Conte a ideia aqui embaixo."><button className="secondary" onClick={() => begin("Tenho uma ideia nova: ")}>Contar a ideia</button></Line>}
      <Line icon="folder" title="Já tenho uma pasta com o projeto" about="O Primorion só lê. Nada muda na pasta ao adicionar."><Go to="projetos/pasta">Escolher a pasta</Go></Line>
      <Line icon="help" title="Quero entender antes" about="Como o trabalho anda, passo a passo, e as dúvidas mais comuns."><Go to="ajuda">Como funciona</Go></Line></ul></section></>;
}

/** The program and the account of each AI, as the first opening knows them. */
const ACCOUNT: Readonly<Record<string, readonly [account: string, sign: string]>> = { claude: ["claude", "claude-code"], codex: ["chatgpt", "codex"], agy: ["google", "gemini"], opencode: ["nenhuma", "opencode"] };
/** Nobody can answer yet: three ways to have the first AI, and what is already in this computer goes first. */
function ChooseAi() {
  const { act, go, busy } = useApp(), [found, setFound] = useState<Diagnostics["tools"] | null>(null), [memory, setMemory] = useState(0);
  useEffect(() => { let live = true; api<Diagnostics>("diagnostics").then(d => { if (live) setFound(d.tools.filter(t => t.group === "agent" && ["ok", "old"].includes(t.state))); }, () => {}); api<OllamaState>("ais/ollama").then(o => { if (live) setMemory(Math.round(o.memory / 1e9)); }, () => {}); return () => { live = false; }; }, []);
  const paid = found?.find(t => t.command !== "opencode"), free = found?.find(t => t.command === "opencode");
  const start = (command: string) => { try { if (ACCOUNT[command]) localStorage.setItem("primorion-conta", ACCOUNT[command][0]); } catch { /* the first opening asks */ } go("comecar/ia"); };
  const row = (sign: ReactNode, title: string, about: string, note: string, good: boolean, button: ReactNode) => <li>{sign}<div><b>{title}</b><small>{about}</small>{note && <em className={good ? "inicio-good" : ""}>{note}</em>}</div><span>{button}</span></li>;
  const paidRow = row(<AiSign id={paid ? ACCOUNT[paid.command]?.[1] ?? "claude-code" : "claude-code"} size={38} />, "Já pago uma assinatura", "Claude, ChatGPT ou Google. O Primorion usa a conta que você já tem, sem cobrar nada a mais.", paid ? `${paid.name} já está neste computador` : "", true, <button className={paid ? "primary" : "secondary"} onClick={() => start(paid?.command ?? "claude")}>{paid ? `Ativar o ${paid.name}` : "Usar a minha conta"}<Icon name="forward" /></button>), freeRow = row(<AiSign id="opencode" size={38} />, "Quero começar de graça", "opencode, que roda pela internet, com modelos gratuitos e sem criar conta.", free ? "opencode já está neste computador" : paid ? "" : "Recomendada para quem não tem nenhuma", !!free, <button className={found && !paid ? "primary" : "secondary"} onClick={() => start("opencode")}>{free ? "Ativar o opencode" : "Instalar o opencode"}<Icon name="forward" /></button>);
  return <><section className="inicio-card" aria-label="Escolher a primeira IA"><div className="inicio-night"><h1>Falta uma IA para trabalhar com você.</h1><p>O Primorion conduz as IAs que você tem. Escolha o que combina com você: ele cuida da instalação, um passo de cada vez.</p></div>
    <ul className="inicio-rows inicio-choices">
      {paid && paidRow}
      {freeRow}
      {row(<TalkSign id="groq" size={38} />, "Pela internet, com uma chave grátis", "Groq, Google ou NVIDIA têm plano sem cobrança. Serve só para conversar.", "", false, <Go to="configuracoes/ias">Usar uma chave</Go>)}
      {!paid && paidRow}
      {row(<TalkSign id="ollama" size={38} />, "Quero tudo no meu computador", "Ollama. Nada sai daqui, mas as respostas podem demorar minutos. Serve só para conversar.", memory ? `Este computador tem ${memory} GB de memória` : "", false, <Go to="configuracoes/ias">Ver o Ollama</Go>)}</ul></section>
    <section className="inicio-more"><p>Ainda sem pressa de escolher?</p><button className="secondary" disabled={busy} title="Esta escolha sai do caminho. O lembrete fica até você ativar uma IA." onClick={() => void act(() => api("settings", { setup: "feita" }))}>Olhar o programa primeiro</button></section></>;
}

/** The day: what waits for the person, what ended since the last time, and where to begin. Written by the program: it spends nothing. */
function Day({ night, begin, write }: { /** The dark piece is already another one. */ night: boolean; begin: (text: string) => void; write: () => void }) {
  const { state } = useApp(), [all, setAll] = useState(false), lack = state.real.ais.length ? withoutAi(state) : null, talkOnly = lack && state.real.ais.some(a => a.ready);
  const waiting = state.runs.filter(waitOf).sort((a, b) => Number(a.waits === "start") - Number(b.waits === "start")), shown = all ? waiting : waiting.slice(0, SHOWN), projects = recentProjects(state);
  const news = since ? state.runs.filter(r => r.state === "COMPLETED" && !waitOf(r) && (r.finishedAt ?? 0) > since).slice(0, 3) : [];
  const [one, two] = projects, says = waiting.length ? `${countWaiting(waiting.length)} você.` : "Está tudo em dia.";
  const chips: readonly (readonly [mark: ReactNode, label: string, does: () => void, hint?: string])[] = [...one ? [[<Mark project={one} />, `Continuar ${one.name}`, () => begin(`Quero continuar no projeto ${one.name}: `)] as const] : [], ...two ? [[<Mark project={two} />, `Mudar ${two.name}`, () => begin(`Quero mudar no projeto ${two.name}: `)] as const] : [],
    [<Icon name="plus" />, "Uma ideia nova", () => begin("Tenho uma ideia nova: ")], [<Icon name="alert" />, "Corrigir um erro", () => begin("Está dando este erro: ")], [<Icon name="pen" />, "Novo pedido", write, "Preencher o pedido você mesmo, sem conversar"]];
  return <><section className={night ? "inicio-card" : "inicio-card hero"} aria-label="Precisa de você">{night ? <h2 className="inicio-title">Precisa de você</h2> : <div className="inicio-night"><small>{today(state.now)}</small><h1>{hello(state.now)}. {says}</h1></div>}
      {waiting.length > 0 && <ul className="inicio-rows">{shown.map(run => <Waiting key={run.id} run={run} />)}</ul>}
      {waiting.length > SHOWN && <p className="inicio-rest"><button className="secondary" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Mostrar menos" : waiting.length === SHOWN + 1 ? "Mostrar o outro" : `Mostrar os outros ${waiting.length - SHOWN}`}<Icon name={all ? "up" : "down"} /></button><Go to="execucoes/esperando">Ver em Pedidos</Go></p>}</section>
    {talkOnly && !night && <section className="inicio-more"><p><b>{lack.what}</b> Conversar já funciona.</p><Go to={lack.to}>{lack.label}</Go></section>}
    {news.length > 0 && <section className="inicio-since"><h2>Desde a última vez</h2><ul className="inicio-card inicio-rows">{news.map(run => <li key={run.id}><Mark project={owner(state, run)} /><div><b>{run.title}</b><small>{owner(state, run).name}, {when(run.finishedAt!, state.now)}.{run.mode === "simulation" ? " Simulação concluída." : passed(run) || " Concluído."}</small></div><span><Go to={`execucoes/${run.id}`} label={`Ver o que mudou: ${run.title}`}>Ver o que mudou</Go></span></li>)}</ul></section>}
    <section><h2>Ou comece por aqui</h2><div className="inicio-chips" role="group" aria-label="Começar com um exemplo">{chips.map(([mark, label, does, hint]) => <button key={label} title={hint ?? "Escreve na caixa. Só vai quando você enviar."} onClick={does}>{mark}<span>{label}</span></button>)}</div></section></>;
}

const roomy = matchMedia("(min-width: 1200px)");
const kept = () => { try { return localStorage.getItem(SIDE) !== "fechada"; } catch { return true; } };
export function Home({ id }: { id?: string | undefined }) {
  const { state, go } = useApp(), open = id && /^c-[\w-]+$/.test(id) ? id : null, tasks = useTasks(), talking = tasks.filter(t => t.id.startsWith("conversa-") && t.state === "running").length;
  // What had been written in the old box of the Início goes to the new one.
  useState(() => { const old = readWish("inicio"); if (old && !readWish(DRAFT)) keepWish(DRAFT, old); if (old) keepWish("inicio", ""); });
  const [list, setList] = useState<ChatList | null>(null), [missed, setMissed] = useState(false), [side, setSide] = useState(() => id === "conversas" || roomy.matches && kept()), [halting, setHalting] = useState<RunSummary | null>(null), [asking, setAsking] = useState<"run" | "project" | null>(null), [made, setMade] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null), put = useRef<((text: string) => void) | null>(null), begun = useRef(""), early = useRef(false);
  const ready = JSON.stringify([state.settings.paused, state.real.ais.map(a => a.ready)]);
  useEffect(() => { let live = true; api<ChatList>("chats").then(l => { if (live) setList(l); }, () => { if (live) setMissed(true); }); return () => { live = false; }; }, [open, talking, ready]);
  useEffect(() => { const turn = () => setSide(roomy.matches && kept()); roomy.addEventListener("change", turn); return () => roomy.removeEventListener("change", turn); }, []);
  useEffect(() => { if (id === "conversas") setSide(true); }, [id]);
  const show = (on: boolean) => { setSide(on); if (roomy.matches) try { localStorage.setItem(SIDE, on ? "aberta" : "fechada"); } catch { /* it holds until the page closes */ } requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(on ? ".inicio-side header button" : ".inicio-ways button")?.focus()); };
  const field = () => root.current?.querySelector<HTMLTextAreaElement>("form textarea") ?? null;
  /** Writes in the box, without sending. What the person wrote stays; only another beginning is changed. */
  const begin = (text: string) => { const box = field(), now = box?.value ?? readWish(DRAFT), over = !now.trim() || now === begun.current; if (!box || !put.current) { if (over) { keepWish(DRAFT, text); /* Clicked before the box came: it takes the cursor when it does. */ early.current = true; } return; } if (over) box.select(); else box.setSelectionRange(now.length, now.length); begun.current = over ? text : ""; put.current(over ? text : `\n${text}`); };
  const clear = () => { const box = field(); keepWish(DRAFT, ""); if (box && put.current) { box.select(); put.current(""); } };
  const said = asking ? (field()?.value ?? "").trim() : "", projects = state.projects.some(p => !p.archived);
  const write = () => { if (!projects && !field()?.value.trim()) go("projetos/novo"); else setAsking(projects ? "run" : "project"); };
  const pick = (next: string | null) => { if (!roomy.matches) setSide(false); go(next ? `inicio/${next}` : ""); if (!next) requestAnimationFrame(() => field()?.focus()); };
  // Turned off is another thing: the box says it, with the button to turn it on.
  const ais: readonly ChatAi[] = list?.ais ?? [], none = !state.settings.paused && !state.real.ais.some(a => a.ready) && !!list && !ais.some(a => a.ready || /desligad/.test(a.reason)), renew = toRenew(state).length > 0, choose = none && !renew && state.settings.setup !== "feita", fresh = !projects && !state.runs.length;
  const ways = <div className="inicio-ways"><button className="secondary" aria-expanded={false} onClick={() => show(true)}><Icon name="menu" />Conversas{!!list?.chats.length && <small>{list.chats.length}</small>}</button>{open && <button className="secondary" onClick={() => pick(null)}><Icon name="plus" />Nova conversa</button>}</div>;
  return <div ref={root} className={`inicio-screen ${side ? "inicio-sided" : ""} ${open ? "inicio-open" : "inicio-day"} ${choose || renew ? "inicio-choosing" : ""}`}>{side && <Side over={!roomy.matches} list={list} open={open} onPick={pick} onHide={() => show(false)} onHalt={setHalting} />}<div key="fala" className="inicio-main">
      {open ? <h1 className="unseen">Início</h1> : <header className="inicio-top"><b>{choose || fresh ? "Boas-vindas" : "Hoje"}</b></header>}
      {!side && ways}
      {!open && <div className="inicio-scroll"><div className="inicio-in"><AccountGone /><Reactivate />{list || missed || state.real.ais.some(a => a.ready) ? <>{choose && <ChooseAi />}{fresh && !choose ? <First alone={none} begin={begin} write={write} /> : (!choose || state.runs.some(waitOf)) && <Day night={choose} begin={begin} write={write} />}</> : null}</div></div>}
      <Chat key="conversa" id={open} onOpen={next => go(next ? `inicio/${next}` : "")} tall onList={setList} tools={insert => { /* The box arrived now, and the notices of the corner look again for a free place. */ if (!put.current) setTimeout(() => dispatchEvent(new Event("resize")), 60); put.current = insert; if (early.current) { early.current = false; requestAnimationFrame(() => { const box = field(); box?.focus(); box?.setSelectionRange(box.value.length, box.value.length); }); } return null; }} /></div>
    {halting && <Halt run={halting} onClose={() => setHalting(null)} />}
    {asking === "project" && <NewProjectDoor wish={said} onClose={() => setAsking(null)} onSaved={project => { setMade(project); setAsking("run"); }} />}
    {asking === "run" && <NewRun {...(made ? { projectId: made } : {})} {...(said && said !== begun.current.trim() ? { seed: { objective: said, criteria: "" } } : {})} onMade={clear} onClose={() => { setAsking(null); setMade(null); }} />}</div>;
}
