/** Diagnóstico: what this computer has, on each of its sides, where each AI works, and one button for what is missing. */
import { useEffect, useState, type ReactNode } from "react";
import type { Diagnostics as Report } from "../api.ts";
import { Command, RELEASE, versionOf } from "../operations.tsx";
import { Badge, Card, dateTime, Fold, Go, Out, type Tone } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Done, Skeleton, Spinner } from "./motion.tsx";
import { AiSign } from "./ias.tsx";
import { PieceTile } from "./piece.tsx";
import { ACCOUNT, ActivationWork, CopyReport, InstallWork, lastSearch, nextStep, onWindows, signedIn, SearchWork, standing, systemName, useReport, useSteps, type Reporter, type Tool } from "./tools.tsx";
import "./computer.css";

type Run = (t: Tool) => void;
const names = (all: readonly string[]) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} e ${all.at(-1)}`;

export function Computer({ start }: { start?: string | undefined }) {
  const r = useReport(), { report } = r, steps = useSteps(r);
  useEffect(() => { const wanted = RELEASE.find(([, , id]) => start === `liberar-${id}`)?.[0]; if (wanted) steps.setActivating(wanted); }, []);
  if (!report) return r.error ? <p className="notice bad" role="alert">{r.error}</p> : <Skeleton kind="items" rows={4} label="Procurando" />;
  const tools = report.tools, agents = tools.filter(t => t.group === "agent");
  return <div className="computer">{r.error && <p className="notice bad" role="alert">{r.error}</p>}
    <Summary r={r} agents={agents} />
    {onWindows(report) && <Sides r={r} run={steps.run} />}
    <section className="part" aria-labelledby="ias-que-sabe"><header><h2 id="ias-que-sabe">IAs que o Primorion já sabe usar</h2><p className="muted">Uma já basta. Com mais de uma, uma escreve e outra confere. As contas são suas, e o Primorion nunca vê a sua senha.</p></header>
      {/* Two columns, each one on its own: what opens in one never moves the other. In one column the order is the one of the list. */}<div className="ais">{[0, 1].map(side => <ul key={side}>{agents.map((t, i) => i % 2 === side && <Ai key={t.command} tool={t} r={r} run={steps.run} leave={steps.leave} place={i} />)}</ul>)}</div></section>
    <Held />
    <Shelf r={r} run={steps.run} groups={NEEDED} title="O que o Primorion precisa" about="Sem estes programas ele não abre ou não guarda o trabalho. Os opcionais ficam em outra tela."><Go to="configuracoes/ferramentas">Ver as ferramentas opcionais</Go></Shelf>
    <Kept report={report} />{steps.dialogs}</div>;
}
type Group = readonly [id: string, title: string, note: string, has: (t: Tool) => boolean];
const NEEDED: readonly Group[] = [["diag-essential", "Programas obrigatórios", "Os dois já costumam estar no computador de quem programa.", t => t.group === "essential"]];
const OPTIONAL: readonly Group[] = [
  ["diag-helpful", "Ajudam no dia a dia", "O Primorion funciona sem eles. Instale só se quiser.", t => ["helpful", "local"].includes(t.group)],
  ["diag-apart", "Um lugar separado para testar", "Criam um computador de mentira dentro do seu, para testar sem risco. O Primorion ainda não usa nenhum.", t => ["docker", "WindowsSandbox"].includes(t.command)],
  // Playwright comes as an MCP, in the Loja: the same thing in two places would be asked twice.
  ["diag-project", "Só se o seu projeto usar", "Cada projeto pede os seus. Ignore os que você não usa.", t => t.group === "project" && t.command !== "playwright"],
];
/** Lists of programs, always with the same columns: what it is, how it is, what can be done and the arrow that opens the rest. */
function Shelf({ r, run, groups, title, about, children }: { r: Reporter; run: Run; groups: readonly Group[]; title: string; about: string; children?: ReactNode }) {
  const report = r.report!;
  return <section className="part" aria-label={title}><header className="split"><div><h2>{title}</h2><p className="muted">{about}</p></div><div className="row">{children}
      <button className="secondary" disabled={r.searching || r.paused || !!r.doing} onClick={() => void r.send("updates", "updates")}>{r.doing === "updates" && <Spinner />}{r.doing === "updates" ? "Procurando versões…" : "Procurar versões novas"}</button></div></header>
    {report.releasesAt && <small className="muted">Versões novas procuradas em {dateTime(report.releasesAt)}.</small>}
    {groups.map(([id, name, note, has]) => { const mine = report.tools.filter(has); return !!mine.length && <Fold key={id} id={id} title={name} note={note}><div className="kit-cols" aria-hidden="true"><span>Programa</span><span>Situação</span><span>O que fazer</span><span>Detalhes</span></div><ul className="kit">{mine.map(t => <Line key={t.command} tool={t} r={r} run={run} />)}</ul></Fold>; })}</section>;
}
/** Configurações, Ferramentas: what is optional. The Diagnóstico keeps only what is needed. */
export function Toolbox() {
  const r = useReport(), steps = useSteps(r);
  if (!r.report) return r.error ? <p className="notice bad" role="alert">{r.error}</p> : <Skeleton kind="items" rows={4} label="Procurando" />;
  return <div className="computer">{r.error && <p className="notice bad" role="alert">{r.error}</p>}<Shelf r={r} run={steps.run} groups={OPTIONAL} title="Programas opcionais" about="Cada linha diz para que serve, se já está neste computador e como instalar." />
    <p className="notice info"><span><b>Por que não há um campo para digitar comandos?</b> O Primorion só roda uma lista fechada, tirada das páginas oficiais, e mostra cada um antes. Um campo livre deixaria um texto copiado da internet mexer no seu computador.</span></p>{steps.dialogs}</div>;
}

/** One sentence, one button. What each tool has to say stays in its own box. */
function Summary({ r, agents }: { r: Reporter; agents: readonly Tool[] }) {
  const report = r.report!, on = agents.filter(t => t.released?.ready), gone = on.filter(t => standing(t, report)[0] === "Falta entrar na conta"), ready = on.filter(t => !gone.includes(t)), missing = report.tools.filter(t => t.group === "essential" && ["missing", "old"].includes(t.state)), first = report.checkedAt === null;
  const tone = first || r.searching ? "" : !ready.length ? "warn" : "ok";
  const title = r.searching || (first && !r.paused) ? "Procurando neste computador" : first ? "Este computador ainda não foi olhado" : ready.length ? `${names(ready.map(t => t.name))} ${ready.length > 1 ? "podem" : "pode"} trabalhar nos seus projetos` : gone.length ? `Falta entrar na conta: ${names(gone.map(t => t.name))}` : "Falta ativar uma IA";
  return <section className={`look-around ${tone}`} aria-label="Resumo"><span className="look-mark">{r.searching ? <Icon name="search" /> : tone === "ok" ? <Done /> : <Icon name={tone === "warn" ? "spark" : "search"} />}</span>
    <div className="grow"><h2>{title}</h2>{r.searching ? null : <p>{first ? "Clique no botão para começar." : ready.length && gone.length ? `Falta entrar na conta: ${names(gone.map(t => t.name))}.` : ready.length ? "Tudo pronto para fazer um pedido." : gone.length ? "Clique em “Entrar na conta”, logo abaixo. Não precisa ativar de novo." : "Escolha uma das quatro abaixo e siga o botão dela."}{!first && <small>{onWindows(report) && "Última busca. "}{lastSearch(report)}.</small>}</p>}
      {!first && !r.searching && !!missing.length && <p className="look-also"><Icon name="alert" /><span>{names(missing.map(t => t.name))}: {missing.length > 1 ? "precisam" : "precisa"} de atenção.</span><button className="link" onClick={() => document.querySelector('[aria-label="O que o Primorion precisa"]')?.scrollIntoView({ behavior: "smooth" })}>Ver nesta tela<Icon name="down" /></button></p>}</div>
    <button className="primary" disabled={r.searching || r.paused} onClick={() => void r.search()}>{r.searching && <Spinner />}{r.searching ? "Procurando…" : "Procurar neste computador"}</button>
    {r.searching && <SearchWork r={r} />}
    {r.paused && <p className="look-wide">Tudo está parado. Para procurar, clique antes em “Voltar a trabalhar”, no alto da tela.</p>}</section>;
}

const installing = (report: Report, command: string) => report.installQueue.includes(command) || report.installation?.tool === command && ["running", "checking"].includes(report.installation.state);
/** Windows and the Linux inside it, side by side: the two systems in which the Primorion works. */
function Sides({ r, run }: { r: Reporter; run: Run }) {
  const report = r.report!, { wsl } = report, find = (command: string) => report.tools.find(t => t.command === command), linux = find("wsl"), work = report.installation;
  const inside = (system: string) => report.tools.filter(t => t.group !== "recommended" || t.command === "docker").filter(t => t.places.some(p => p.system === system));
  const has = (system: string, none: string) => { const all = inside(system), ais = all.filter(t => t.group === "agent").map(t => t.name), rest = all.length - ais.length; return all.length ? <p className="side-has"><b>Achei aqui:</b> {names([...ais, ...(rest ? [rest === 1 ? "1 ferramenta" : `${rest} ferramentas`] : [])])}.</p> : <p className="side-has muted">{none}</p>; };
  const mine = (command: string) => work?.tool === command ? <InstallWork work={work} r={r} /> : null, restart = work?.tool === "wsl" && work.state === "done" && work.restart;
  const look = (only: "windows" | "linux", label: string) => <button className="secondary" disabled={r.searching || r.paused} onClick={() => void r.search(only)}>{r.searching && report.search?.place === only && <Spinner />}{label}</button>;
  const [state, tone]: readonly [string, Tone] = restart ? ["Falta reiniciar", "warn"] : wsl.state === "none" ? report.halfLinux ? ["Falta terminar", "warn"] : ["Não instalado", "idle"] : wsl.state === "failed" ? ["Não respondeu", "warn"] : wsl.state === "read" ? ["Pronto", "ok"] : ["Fechado", "idle"];
  const only = report.tools.find(t => t.command === "claude")?.released?.ready;
  return <section className="part" aria-labelledby="seu-computador"><header><h2 id="seu-computador">Seu computador</h2><p className="muted">O Primorion trabalha em dois sistemas: o Windows e o Linux que roda dentro dele.</p></header><div className="sides">
    <Side icon="panel" name="Windows" about="É o seu computador de sempre. O Claude Code trabalha aqui." badge={["Pronto", "ok"]}>{has("Windows", report.windowsAt ? "Não achei nenhuma IA nem ferramenta aqui." : "Ainda não olhei aqui.")}<footer>{look("windows", "Procurar no Windows")}{report.windowsAt && <small>Visto em {dateTime(report.windowsAt)}</small>}</footer></Side>
    <Side icon="tools" name="Linux" about="Um segundo sistema, dentro do Windows (WSL). Codex, Gemini e opencode trabalham aqui, onde dá para limitar cada um à pasta do projeto." badge={[state, tone]}>
      {wsl.state === "none" ? <p className="side-has">{report.halfLinux ? "A base está instalada. Falta o Ubuntu, que é o Linux em si: ele pede para você criar um nome e uma senha." : only ? "Você já tem o Claude Code pronto, então ele não é obrigatório. Instale se quiser usar também as outras IAs." : "Não é obrigatório: se você só vai usar o Claude Code, pode ficar sem ele."}</p>
        : wsl.state === "failed" ? <p className="side-has">O {wsl.name} não respondeu. Tente procurar de novo. Se repetir, reinicie o computador.</p>
        : wsl.at ? has("Linux", "Não achei nenhuma IA nem ferramenta aqui.") : <p className="side-has muted">Está instalado, mas fechado. O Primorion abre só para olhar.</p>}
      {report.distros.length > 1 && <small className="muted">Há {report.distros.length} sistemas Linux: {names(report.distros.map(d => d.name))}. O Primorion usa o {report.distros.find(d => d.standard)?.name ?? "padrão"}.</small>}
      {mine("wsl")}<footer>{wsl.state === "none" ? !restart && linux && (linux.can.includes("install") ? <button className="secondary" disabled={installing(report, "wsl") || r.paused || !!r.doing} onClick={() => run({ ...linux, needsLinux: true, state: "missing" })}>{report.halfLinux ? "Terminar o Linux" : "Instalar o Linux"}</button> : <Out href={linux.site}>Como instalar</Out>) : look("linux", "Procurar no Linux")}{wsl.at && <small>Visto em {dateTime(wsl.at)}</small>}</footer></Side></div></section>;
}
function Side({ icon, name, about, badge, children }: { icon: IconName; name: string; about: string; badge: readonly [string, Tone]; children: ReactNode }) {
  return <article className="card side" aria-label={name}><header><span className="side-mark"><Icon name={icon} /></span><h3>{name}</h3><Badge tone={badge[1]}>{badge[0]}</Badge></header><p>{about}</p>{children}</article>;
}

const WHERE: Readonly<Record<string, string>> = {
  claude: "O Primorion usa a do Windows, porque ela já traz as próprias travas.",
  there: "O Primorion usa a do Linux, porque lá consegue limitá-la à pasta do projeto.",
};
/** One AI: the two sides of the computer, where it works and why, and one next step. */
function Ai({ tool: t, r, run, leave, place }: { tool: Tool; r: Reporter; run: Run; leave: (t: Tool) => void; place: number }) {
  const report = r.report!, windows = onWindows(report), next = nextStep(t, report), [label, tone] = standing(t, report), [open, setOpen] = useState(false);
  const work = t.key ? report.verifications[t.key] : undefined, install = report.installation?.tool === t.command ? report.installation : null, installing = !!install && ["running", "checking"].includes(install.state);
  const queued = !!t.key && report.queue.includes(t.key), lined = report.installQueue.includes(t.command), busy = report.verification?.running ? RELEASE.find(([key]) => key === report.verification!.tool)?.[1] : "", running = !!work?.running;
  // An activation that failed gives way to what was done about it afterwards.
  const told = work && (running || !!work.ok && t.released?.ready || work.ok === false && !t.released?.ready && !(install && install.at > (work.ended ?? 0))) ? work : null, signedOut = next?.kind === "login" && !running;
  const waits = next?.kind === "login" ? r.working : next?.kind === "look" ? r.searching : false;
  const elsewhere = t.lack === "elsewhere" || (t.command === "claude" && t.state === "missing" && t.places.length > 0);
  return <li className="card ai" style={{ order: place }} aria-label={t.name}><header><AiSign id={RELEASE.find(x => x[0] === t.key)?.[2] ?? ""} size={42} /><div className="grow"><h3>{t.name}</h3><small>{t.purpose}</small></div>{running ? <Badge tone="info">Ativando</Badge> : queued || lined ? <Badge tone="info">Na fila</Badge> : <Badge tone={tone}>{label}</Badge>}</header>
    <ul className="ai-places">{(windows ? ["Windows", "Linux"] as const : [t.home]).map(system => <Place key={system} tool={t} report={report} system={system} />)}</ul>
    <p className="ai-why">{!windows ? "" : elsewhere ? `Achei no ${t.home === "Linux" ? "Windows" : "Linux"}. Para trabalhar nos projetos, ela precisa estar também no ${t.home}. O que você já tem continua igual.` : WHERE[t.command] ?? WHERE.there}</p>
    {signedOut && !installing && <p className="notice warn"><span><b>Falta entrar na sua conta {ACCOUNT[t.command]}.</b> Clique no botão e o seu navegador abre para você entrar. {work?.need === "login" ? "Quando terminar, a ativação continua sozinha." : "Depois, confere sozinho."}</span></p>}
    {installing || install && (!work || install.at >= work.at) && !running ? <InstallWork work={install!} r={r} /> : null}
    {told && !(signedOut && told.need === "login") && <ActivationWork work={told} windows={windows} />}
    {queued && <div className="kit-work" role="status"><div className="row"><span><b>Na fila.</b> {busy ? `Começa quando o ${busy} terminar.` : "Começa quando a IA que está trabalhando terminar."}</span><button className="secondary" onClick={() => void r.send(`${t.key}-fila`, "unqueue", { tool: t.key })} aria-label={`Sair da fila: ${t.name}`}>Cancelar</button></div></div>}
    {lined && !installing && <InLine tool={t} r={r} />}
    <footer>{next && !running && !queued && !lined && !installing && <button className={next.kind === "activate" || next.kind === "login" ? "primary" : "secondary"} disabled={waits || r.paused || r.doing === t.command || r.doing === t.key} onClick={() => run(t)} aria-label={`${next.label}: ${t.name}`}>{next.label}</button>}
      {!next && t.released?.ready && <Go to="configuracoes/ias">Escolher onde ela trabalha</Go>}{!next && t.state === "missing" && !t.can.length && <Out href={t.site}>Site oficial</Out>}
      {signedIn(t, report) && !running && !installing && <button className="ghost bad" disabled={r.working || r.paused} title="Sai da conta desta IA neste computador" aria-label={`Desconectar: ${t.name}`} onClick={() => leave(t)}>Desconectar</button>}
      <button className="secondary more" aria-expanded={open} aria-label={`Detalhes: ${t.name}`} onClick={() => setOpen(!open)}>Detalhes<Icon name="down" /></button></footer>
    {next && !running && !installing && waits && <small className="muted">{next.kind === "look" ? "Já estou procurando." : `Uma instalação por vez. Espere terminar: ${report.installation?.name ?? ""}.`}</small>}
    {open && <Details tool={t} r={r} run={run} />}</li>;
}
function InLine({ tool: t, r }: { tool: Tool; r: Reporter }) {
  return <div className="kit-work" role="status"><div className="row"><span><b>Na fila.</b> Começa sozinho, {r.report!.installation ? `depois de: ${r.report!.installation.name}` : "logo"}.</span><button className="secondary" onClick={() => void r.send(t.command, "forget", { tool: t.command })} aria-label={`Sair da fila: ${t.name}`}>Cancelar</button></div></div>;
}
function Place({ tool: t, report, system }: { tool: Tool; report: Report; system: string }) {
  const place = t.places.find(p => p.system === system), { wsl } = report, works = t.home === system, linux = system === "Linux" && onWindows(report);
  const text = place ? `Instalada${place.version ? `, ${place.version}` : ""}` : t.state === "checking" ? "Procurando" : linux && wsl.state === "none" ? "Sem Linux neste computador" : linux && !wsl.at && wsl.state !== "read" ? "Ainda não olhei: o Linux está fechado" : "Não instalada";
  return <li className={place ? "has" : ""}><span className="place-mark">{place ? <Icon name="check" /> : <i />}</span><b>{systemName(system, onWindows(report)).replace(" (WSL)", "")}</b><span className="grow">{text}</span>{works && onWindows(report) && <em>{place ? "Trabalha aqui" : "Precisa estar aqui"}</em>}</li>;
}
/** What is behind a tool, with the same order everywhere: where it is, how it is, and the commands for who wants them. */
function Details({ tool: t, r, run }: { tool: Tool; r: Reporter; run: Run }) {
  const windows = onWindows(r.report!), testable = !!t.key || t.command === "docker", byHand = t.fix.length ? t.fix : t.state === "missing" && t.lack !== "closed" ? t.install : [], update = t.updateCommand && t.state !== "missing" && (t.latest || t.state === "old") ? t.updateCommand : null, testing = r.doing === `test-${t.command}`;
  return <div className="kit-more">
    {t.state === "missing" && !byHand.length && <section><h4>Como ter</h4><p>Baixe pela página oficial e instale. Depois, no Diagnóstico, clique em “Procurar neste computador”.</p></section>}
    {!!t.places.length && <section><h4>Instalado em</h4><dl className="facts wide">{t.places.map(p => [<dt key={p.system}>{systemName(p.system, windows)}</dt>, <dd key={`${p.system}-f`}><span className="path-line">{p.file}</span></dd>])}</dl><small>É a pasta onde o programa está neste computador. Você não precisa mexer nela.</small></section>}
    {(t.released?.ready || t.minimum || t.latest) && <section><h4>Situação</h4>{t.released?.ready && <p>Ativada em {dateTime(t.released.at!)}, com a versão {t.released.version}.</p>}{t.latest && <p>A versão {t.latest.version} está disponível.</p>}{t.minimum && <small>Versão mínima: {t.minimum}. {t.state === "old" && t.why}</small>}</section>}
    <div className="row">{testable && t.state !== "missing" && <><button className="secondary" disabled={testing || r.paused} onClick={() => void r.send(`test-${t.command}`, "test", { tool: t.key ?? t.command })}>{testing && <Spinner />}{testing ? "Testando…" : t.command === "docker" ? "Testar" : t.command === "opencode" ? "Testar a instalação" : "Testar a conta"}</button>{t.test && !testing && <span role="status" className={`said ${t.test.ok ? "t-ok" : "t-bad"}`}><Icon name={t.test.ok ? "check" : "alert"} />{t.test.detail}</span>}</>}
      {t.released?.ready && !t.released.changed && <button className="secondary" disabled={r.paused} onClick={() => run({ ...t, released: { ...t.released!, changed: true }, latest: null, test: null })}>Repetir a ativação</button>}<Out href={t.site}>Página oficial</Out></div>
    {t.key && <CopyReport tool={t.key} />}
    {(!!byHand.length || update) && <details><summary>Detalhes técnicos</summary><div className="stack"><small>Os comandos que o Primorion roda, para quem prefere fazer pelo terminal.</small>{byHand.map((s, i) => <div key={i} className="stack"><small>{s.where}{s.note && `. ${s.note}`}</small><Command text={s.command} /></div>)}{update && <Command text={update} />}</div></details>}</div>;
}
function Line({ tool: t, r, run }: { tool: Tool; r: Reporter; run: Run }) {
  const report = r.report!, [open, setOpen] = useState(false), windows = onWindows(report), next = nextStep(t, report), [label, tone] = standing(t, report), install = report.installation?.tool === t.command ? report.installation : null, installing = !!install && ["running", "checking"].includes(install.state);
  const where = t.places.map(p => `${systemName(p.system, windows).replace(" (WSL)", "")}: ${versionOf(t.command, p.version).toLowerCase()}`).join(" · ");
  const lined = report.installQueue.includes(t.command), does = lined ? null : next ? !installing && <button className="secondary" disabled={r.paused} onClick={() => run(t)} aria-label={`${next.label}: ${t.name}`}>{next.label}</button> : t.state === "missing" && !t.can.length && !t.test?.ok ? <Out href={t.site}>Site oficial</Out> : null;
  return <li><div className="kit-head kit-grid"><div className="grow"><b>{t.name}</b><small>{t.purpose}</small>{where && <small className="kit-where">{where}</small>}</div><span className="kit-state">{t.state === "checking" ? <Spinner /> : t.command === "WindowsSandbox" && report.sandbox === "never" ? <Badge>Só no Windows Pro</Badge> : <Badge tone={tone}>{label}</Badge>}</span>
      <span className="kit-does">{does || <small className="muted">{installing ? "Instalando" : lined ? "Na fila" : "Nada a fazer"}</small>}</span>
      <button className="opens" aria-expanded={open} aria-label={`Detalhes: ${t.name}`} title={open ? "Fechar os detalhes" : "Abrir os detalhes"} onClick={() => setOpen(!open)}><Icon name="down" /></button></div>
    {install && <InstallWork work={install} r={r} />}{lined && !installing && <InLine tool={t} r={r} />}
    {t.command === "ollama" && report.suggestion && <p className="kit-why">O Primorion ainda não trabalha com ele. O modelo que caberia aqui: {report.suggestion.model}, com {report.suggestion.sizeGb.toLocaleString("pt-BR")} GB. {report.suggestion.fast ? "Cabe na placa de vídeo, então responderia rápido." : "Rodaria no processador: funciona, mas devagar."}</p>}
    {open && <Details tool={t} r={r} run={run} />}</li>;
}

const Arrow = () => <svg className="held-arrow" viewBox="0 0 44 20" aria-hidden="true"><path d="M2 10h36M31 4l7 6-7 6" /></svg>;
/** What keeps an AI away from the files of the person, as a drawing. */
function Held() {
  const box = (icon: IconName) => <span className="held-mark"><Icon name={icon} /></span>;
  return <Card title="O que uma IA pode mexer no seu computador" className="held"><p className="muted">Cada IA fica limitada a uma pasta de trabalho, separada da sua. É uma proteção, e está sempre ligada. Ela não trava nem fica parada por causa disso.</p><ol className="held-way" aria-label="O caminho do trabalho">
      <li><PieceTile kind="agent" size={52} /><b>A IA</b></li><Arrow /><li className="in">{box("folder")}<b>Cópia do projeto</b></li><Arrow /><li><PieceTile kind="you" size={52} /><b>Você aprova</b></li><Arrow /><li>{box("home")}<b>Sua pasta</b></li></ol>
    <ul className="held-says"><li><b>A IA só alcança a cópia.</b> Ela não lê o resto do computador, não abre sites e não vê os arquivos que costumam guardar senhas.</li><li><b>Sua pasta só muda com o seu sim.</b> Antes disso, tudo fica na cópia.</li><li><b>Os testes do projeto são diferentes.</b> Eles rodam direto no seu computador, por isso o Primorion pede a sua autorização antes.</li></ul></Card>;
}
function Kept({ report }: { report: Report }) {
  return <details className="card kept"><summary>Onde ficam os seus dados</summary><p className="muted">Projetos, pedidos, agentes e configurações ficam em um só arquivo, neste computador.</p><dl className="facts wide"><dt>Arquivo</dt><dd className="path">{report.database.path}</dd><dt>Situação</dt><dd>{report.database.integrity === "ok" ? "Sem defeitos." : "Arquivo com defeito. Feche o Primorion e restaure um backup."}</dd><dt>Para suporte</dt><dd>{report.platform} · SQLite {report.database.sqlite} · organização {report.database.schema}{report.made && ` · montado em ${report.made}`}</dd></dl></details>;
}
