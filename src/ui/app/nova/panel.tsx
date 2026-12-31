/** The Painel: how each project goes, who works and what happened. Every number leads to its place, and without data it says what will come. */
import { useEffect, useState, type ReactNode } from "react";
import { AIS } from "../../../catalog/ais.ts";
import type { ChatList } from "../../../chat/chats.ts";
import { api, type RunSummary } from "../api.ts";
import { dateTime, duration, Go, Head, leadsTo, plural, projectName, useApp } from "../ui.tsx";
import { ago, Mark, runsBy, standingOf, Tagged, waitOf, type Tag } from "./common.tsx";
import { AccountGone } from "./contas.tsx";
import { AiSign } from "./ias.tsx";
import { Bar, lineText, TalkSign, tightest } from "./ias-chave-quota.tsx";
import { Icon } from "./icons.tsx";

const DAY = 86_400_000, WEEK = 7 * DAY, RANK = { bad: 0, warn: 1, info: 2, ok: 3, idle: 4 } as const, SHOWN = 5;
const day = (at: number) => new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const amount = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : n.toLocaleString("pt-BR");
/** Approved by the person, of real work, and already in the folder. A simulation is not a delivery. */
const delivered = (r: RunSummary) => r.state === "COMPLETED" && r.mode === "real" && !waitOf(r) && r.finishedAt !== null;

function Section({ title, link, children }: { title: string; link?: ReactNode; children: ReactNode }) {
  return <section className="painel-part"><header><h2>{title}</h2>{link}</header>{children}</section>;
}
export function Panel() {
  const { state, go } = useApp(), [talk, setTalk] = useState<ChatList["ais"]>([]);
  useEffect(() => { let live = true; api<ChatList>("chats").then(l => { if (live) setTalk(l.ais.filter(a => !a.readsFolder && a.ready)); }, () => {}); return () => { live = false; }; }, []);
  const runs = runsBy(state), projects = state.projects.filter(p => !p.archived), waiting = state.runs.filter(waitOf), working = state.runs.filter(r => r.working), errors = state.incidents.filter(i => i.state !== "resolved"), done = state.runs.filter(delivered), off = (state.settings.off ?? "").split(","), problems = state.problems ?? [], used = state.history, none = !state.runs.length;
  const week = done.filter(r => state.now - r.finishedAt! < WEEK).length, before = done.filter(r => { const age = state.now - r.finishedAt!; return age >= WEEK && age < 2 * WEEK; }).length, change = week - before;
  const fact = (n: number, label: string, about: string, to: string, tone = "") => <a key={label} href={`#/${to}`} title={leadsTo(to)}><strong className={n ? tone : ""}>{n}</strong><span><b>{label}</b><small title={about}>{about}</small></span><Icon name="forward" /></a>;
  const rows = projects.map(p => { const mine = runs.get(p.id) ?? [], s = standingOf(state, mine), tests = mine.find(r => r.tests && r.tests.kind !== "documentos")?.tests; return { p, s, tests, count: mine.length, last: mine.filter(delivered).sort((a, b) => b.finishedAt! - a.finishedAt!)[0], at: s.last ? s.last.finishedAt ?? s.last.startedAt ?? s.last.createdAt : 0 }; }).sort((a, b) => RANK[a.s.tone] - RANK[b.s.tone] || b.at - a.at);
  const weeks = [0, 1, 2, 3].map(n => ({ label: n === 0 ? "Esta semana" : n === 1 ? "Semana passada" : `Há ${n} semanas`, from: `${day(state.now - (n + 1) * WEEK + DAY)} a ${day(state.now - n * WEEK)}`, count: done.filter(r => { const age = state.now - r.finishedAt!; return age >= n * WEEK && age < (n + 1) * WEEK; }).length })), most = Math.max(1, ...weeks.map(w => w.count));
  const ai = (id: string): readonly [Tag, string, string] => { const a = state.real.ais.find(x => x.id === id); return off.includes(id) ? ["idle", "Desligada", "Ligue em Configurações."] : !a?.ready ? ["idle", "Falta ativar", "Ainda não foi conferida neste computador."] : a.signedOut ? ["warn", "Falta a conta", "Entre na conta de novo para ela trabalhar."] : a.approved ? ["ok", "Pronta", "Não informa quanto resta da cota."] : ["info", "Só conversa", "Libere para ela trabalhar nos projetos."]; };
  return <><Head icon="panel" title="Painel" sub="Como vão os seus projetos, hoje e nas últimas semanas." />
    <AccountGone />
    <nav className="painel-facts" aria-label="Resumo">
      {fact(waiting.length, waiting.length === 1 ? "Espera você" : "Esperam você", waiting[0]?.title ?? "Tudo em dia", waiting.length === 1 ? `execucoes/${waiting[0]!.id}` : "execucoes/esperando", "t-warn")}
      {fact(working.length, "Trabalhando agora", working[0] ? `${working[0].title}${working[0].going?.at ? `, há ${duration(state.now - working[0].going.at)}` : ""}` : "Nenhuma IA ocupada", working.length === 1 ? `execucoes/${working[0]!.id}` : "execucoes/andando")}
      {fact(week, week === 1 ? "Entregue na semana" : "Entregues na semana", !done.length ? "Conta o que você aprova" : change > 0 ? `${plural(change, "a mais", "a mais")} que na anterior` : change < 0 ? `${plural(-change, "a menos", "a menos")} que na anterior` : "Igual à semana anterior", "execucoes/encerrados")}
      {fact(errors.length, errors.length === 1 ? "Erro aberto" : "Erros abertos", errors[0]?.title ?? "Nenhum", "erros", "t-bad")}</nav>
    {problems.length > 0 && <div className="notice warn row painel-problem"><span><b>Este computador precisa de atenção.</b> {problems.join(" ")}</span><Go to="configuracoes/diagnostico">Ver o Diagnóstico</Go></div>}
    {/* Two columns, each one with its own height: the list of AIs is long, and it must not push down what comes after the projects. */}
    <div className="painel-board"><div className="painel-column">
      {none ? <Section title="Como vão os projetos"><div className="painel-empty"><span className="empty-art"><Icon name="panel" /></span><div><h3>O painel se enche com o seu trabalho</h3><p>Depois do primeiro pedido, aqui aparecem como vai cada projeto, os testes que passaram, o que foi entregue por semana e o que aconteceu.</p><button className="primary" onClick={() => go("")}><Icon name="chat" />Fazer o primeiro pedido</button>{!projects.length && <button className="secondary" onClick={() => go("projetos")}>Escolher um projeto<Icon name="forward" /></button>}</div></div></Section>
        : <Section title={rows.length > SHOWN ? "Os que pedem atenção" : "Como vão os projetos"} link={<Go to="projetos">{rows.length > SHOWN ? `Ver os ${rows.length}` : "Ver todos"}</Go>}><ul className="painel-sheet painel-projects">{rows.slice(0, SHOWN).map(({ p, s, tests, last, count }) => <li key={p.id}><a href={`#/projetos/${p.id}`}><Mark project={p} />
          <span className="painel-name"><b title={p.name}>{p.name}</b><small className={tests?.failed ? "t-bad" : ""}>{!tests?.total ? "Sem testes" : tests.failed ? plural(tests.failed, "teste falhou", "testes falharam") : plural(tests.passed, "teste passou", "testes passaram")}{count > 0 && <em> · {plural(count, "pedido", "pedidos")}</em>}</small></span>
          <span className="painel-how"><Tagged tone={s.tone}>{s.tag}</Tagged><small title={s.about}>{s.about}</small></span><span className="painel-last"><small>Última entrega</small><span title={last?.title}>{last ? `${last.title}, ${day(last.finishedAt!)}` : "Nenhuma ainda"}</span></span><Icon name="forward" /></a></li>)}</ul></Section>}
      <Section title="O que aconteceu" link={<Go to="execucoes">Ver pedidos</Go>}>{state.events.length ? <ul className="painel-sheet painel-log">{state.events.slice(0, 6 + Math.max(0, SHOWN - rows.length)).map(e => { const run = state.runs.find(r => r.id === e.runId); return <li key={e.sequence}><a href={`#/execucoes/${e.runId}`} title={`${run?.title ?? e.runId}. ${e.message}`}><time title={dateTime(e.at)}>{ago(state, e.at)}</time><span><b>{run ? projectName(state.projects, run.projectId) : e.runId}.</b> {run && `“${run.title}”: `}{e.message}</span></a></li>; })}</ul> : <p className="painel-sheet painel-none">Cada passo dos seus pedidos aparece aqui: quando uma IA começa, quando os testes passam e quando algo espera você.</p>}</Section></div>
      <div className="painel-column"><Section title="IAs" link={<Go to="configuracoes/ias">Escolher onde usar</Go>}><ul className="painel-sheet painel-ais">{AIS.map(({ id, name }) => { const [tone, tag, about] = ai(id); return <li key={id}><AiSign id={id} size={30} /><span><b>{name}<Tagged tone={tone}>{tag}</Tagged></b><small>{about}</small></span></li>; })}
        {talk.map(a => { const q = a.facts?.quota, line = q && q.lines.length ? tightest(q) : null; return <li key={a.id}><TalkSign id={a.id} size={30} /><span><b>{a.name}<Tagged tone="info">Só conversa</Tagged></b><small>{line ? `${lineText(line)} hoje${line.source === "conta" ? ", na conta do Primorion" : ""}` : a.facts?.place === "computador" ? "Roda neste computador, sem cota." : "Não informa quanto resta da cota."}</small>{line?.limit && q && <Bar line={line} level={q.level} />}</span></li>; })}</ul>
        <p className="painel-note">{used?.runs ? `Até hoje: ${duration(used.ms)} de trabalho em ${plural(used.runs, "pedido", "pedidos")}, e ${amount(used.tokens)} tokens lidos e escritos.` : "O tempo e o gasto aparecem depois do primeiro pedido com uma IA. A simulação não conta."}</p></Section>
      <Section title="Entregas por semana"><div className="painel-sheet painel-weeks"><ul>{weeks.map(w => <li key={w.label}><span title={w.from}>{w.label}</span><i><i style={{ width: `${w.count / most * 100}%` }} /></i><b>{w.count}</b></li>)}</ul><p className="painel-note">{done.length ? "Conta" : "Aqui vai aparecer o quanto você entregou. Conta"} só o que você aprovou e entrou no projeto. Simulação fica de fora.</p></div></Section></div>
    </div></>;
}
