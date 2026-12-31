/** “Novo pedido”: one box for every request. What the person wants, how to know it is ready, where it stays, and the button that begins. The rest is closed in “Quem trabalha, limites e modo”. */
import { useEffect, useRef, useState } from "react";
import { AIS, listed } from "../../../catalog/ais.ts";
import { MAIN_PART, PART_KINDS, projectParts, slugify } from "../../../catalog/parts.ts";
import { alike, lines, NO_CRITERIA, sameName, shortName, takeApart } from "../../../catalog/request.ts";
import type { TestPreset } from "../../../catalog/test-commands.ts";
import { activeWorkflow, documentsOnly } from "../../../workflows/definition.ts";
import { api, ApiError, type Advice, type Module, type Run, type Scenario } from "../api.ts";
import { AccountGone, useWho, WhoWorks } from "./contas.tsx";
import { DELIVER, decisionsOf, PacePicker, Slim, withoutAi, type Deliver, type Pace } from "../runs.tsx";
import { Area, Checks, Dialog, Empty, Go, Input, isLive, Lacks, PROVIDER, readyNames, Select, useApp } from "../ui.tsx";
import { begin as ask, cancel, dropHelp, placeId, taskOf, useTask } from "./activity.ts";
import { keepDraft, readDraft, type Draft } from "./draft.ts";
import { LimitsPicker } from "./limites.tsx";
import { FolderPicker } from "./folder.tsx";
import { Suggest, type Choice } from "./suggest.tsx";
import "./feature.css";

export type Seed = Readonly<{ title?: string; objective: string; criteria: string }>;
/** Changing a request that did not begin, or making another from one that ended. */
export type Remake = Readonly<{ run: Run; how: "edit" | "again" }>;
type Presets = Readonly<{ presets: readonly TestPreset[]; found: readonly Readonly<{ partId: string; presets: readonly TestPreset[] }>[] }>;
const OWN_FOLDER = "pasta-nova";
/** A request that begins with writing about something asks for a document. Every other one asks for something that works. */
const wantsText = (text: string) => /^\s*(?:escreva|crie|fa[çc]a|atualize)?\s*(?:a|o|uma|um)?\s*(?:documenta|readme|manual|guia)/i.test(text);

export function NewRun({ projectId, moduleId = null, start, seed, remake, onClose, onMade }: { projectId?: string; moduleId?: string | null; start?: Deliver; seed?: Seed; remake?: Remake; onClose: () => void; /** The request was kept: what was written before it can go. */ onMade?: (run: Run) => void }) {
  const { state, act, busy, go } = useApp(), projects = state.projects.filter(p => !p.archived), old = remake?.run;
  const [project, setProject] = useState(old?.projectId ?? projectId ?? state.runs.find(r => projects.some(p => p.id === r.projectId))?.projectId ?? projects[0]?.id ?? "");
  const [module, setModule] = useState(old?.snapshot.module?.id ?? moduleId ?? "");
  const key = remake ? `${remake.how}-${old!.id}` : `${project}${module ? `-${module}` : ""}`;
  const begin = (id: string, feature: string, at: string): Draft & { kept: boolean } => {
    const m = state.modules.find(x => x.id === feature) as (Module & { criteria?: string }) | undefined, from = seed?.objective ?? old?.objective ?? m?.description ?? "", kept = readDraft(at);
    if (kept && (!from || kept.from === from)) return { ...kept, kept: true };
    const asked = takeApart(from), told = [seed?.criteria, old?.criteria === NO_CRITERIA ? "" : old?.criteria, m?.criteria].find(Boolean) ?? "";
    return { from, objective: asked.objective, own: lines(...asked.criteria, told).join("\n"), picked: [], name: seed?.title ?? old?.title ?? m?.name ?? null, kept: false };
  };
  const [draft, setDraft] = useState(() => begin(project, module, key)), [moved, setMoved] = useState(false);
  const { objective, own, picked, name } = draft;
  const write = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const change = (id: string, feature: string) => {
    const typed = objective !== takeApart(draft.from).objective || !!own.trim();
    setProject(id); setModule(feature); setWrites([MAIN_PART]); setNewFolder(null); dropHelp(project, module); setTwin(null);
    // What was written goes along to the other project. An untouched box shows what that one already had.
    if (!typed) setDraft(begin(id, feature, `${id}${feature ? `-${feature}` : ""}`)); else { keepDraft(key, null); }
  };
  const done = useRef(false);
  // The help that was asked for another request, written over by this one, leaves with it.
  useEffect(() => { if (!draft.kept && !remake) dropHelp(project, module); }, []);
  useEffect(() => { if (done.current) return; const first = takeApart(draft.from), same = objective === first.objective && own === lines(...first.criteria).join("\n") && !picked.length && name === null; if (!same || draft.kept) keepDraft(key, objective.trim() || own.trim() || picked.length ? { from: draft.from, objective, own, picked, name } : null); }, [key, objective, own, picked, name]);
  const [writes, setWrites] = useState<readonly string[]>([MAIN_PART]), [moving, setMoving] = useState(() => !remake && !!taskOf(placeId(project))), [newFolder, setNewFolder] = useState<string | null>(null), /** The test chosen for each folder, by its language. Without a choice, what was found in the folder. */ [tests, setTests] = useState<Readonly<Record<string, string>>>({});
  const place = useTask<Advice>(remake ? "" : placeId(project), draft.from), asking = place?.state === "running", advice: Advice | string | null = !place || asking ? null : place.state === "failed" ? place.said : place.value ?? null;
  const [helping, setHelping] = useState(false), [picking, setPicking] = useState(false), [twin, setTwin] = useState<Readonly<{ id: string; title: string; idle: boolean; later: boolean }> | null>(null);
  const [scenario, setScenario] = useState<Scenario>("success"), [requireApproval, setApproval] = useState(true), [mode, setMode] = useState<"simulation" | "real">(old?.mode ?? "real");
  const [pace, setPace] = useState<Pace>(old?.pace ?? (state.settings.pace as Pace | undefined) ?? "decisao");
  const [minutes, setMinutes] = useState(old?.maxMinutes?.toString() ?? ""), [tokens, setTokens] = useState(old?.maxTokens ? String(old.maxTokens / 1000) : ""), [budget, setBudget] = useState(""), [fixes, setFixes] = useState("");
  const [chosenDeliver, setPicked] = useState<Deliver | null>(start ?? old?.snapshot.deliver ?? null);

  const real = mode === "real", chosen = projects.find(p => p.id === project), flow = state.workflows.find(w => w.id === chosen?.workflowId)?.body;
  const steps = flow ? activeWorkflow(flow).nodes.filter(n => ["agent", "gate", "review", "approval"].includes(n.kind)) : [], needed = new Set(steps.flatMap(n => n.agentId ? [n.agentId] : []));
  const absent = state.agents.filter(a => needed.has(a.id) && !chosen?.team.includes(a.id)).map(a => a.body.name), modules = state.modules.filter(m => m.projectId === project), parts = chosen ? projectParts(chosen) : [];
  const touched = newFolder !== null ? [OWN_FOLDER] : module ? modules.find(m => m.id === module)?.targets.map(t => t.partId) ?? [] : writes, tested = steps.some(n => n.kind === "gate");
  const uncheckedParts = [...parts.filter(p => touched.includes(p.id) && !p.checks.length).map(p => ({ id: p.id, name: p.name })), ...(newFolder !== null ? [{ id: OWN_FOLDER, name: "a pasta nova" }] : [])];
  const onlyDocuments = real && !!flow && documentsOnly(flow), deliver: Deliver = onlyDocuments ? "documentos" : chosenDeliver ?? (wantsText(objective) ? "documentos" : "completo");
  const needTests = real && !remake && deliver !== "documentos" && tested && !!uncheckedParts.length;
  const [presets, setPresets] = useState<Presets | null>(null);
  useEffect(() => { setPresets(null); if (real && !remake && project && chosen?.rootPath) { let live = true; api<Presets>(`projects/${project}/tests`).then(p => { if (live) setPresets(p); }, () => {}); return () => { live = false; }; } }, [real, project, chosen?.rootPath]);
  // It can be asked for now and start later: only starting needs the AI.
  const missing = real ? withoutAi(state) : null, held = real && !!state.settings.paused, later = !!missing || held || remake?.how === "edit";
  const who = useWho(real ? steps : [], old);
  const homeless = real && !!chosen && !chosen.rootPath, fixable = real && chosen && !homeless ? [...(chosen.allowAgents ? [] : ["permitir que as IAs trabalhem nele, sempre em uma cópia"]), ...(absent.length ? [`incluir na equipe: ${absent.join(", ")}`] : [])] : [];
  if (!projects.length) return <Dialog title="Novo pedido" onClose={onClose}><Empty title="Cadastre um projeto primeiro"><Go to="projetos/novo" before={onClose}>Cadastrar projeto</Go></Empty></Dialog>;
  const patchProject = (patch: object, said: string) => act(() => api(`projects/${project}`, { ...chosen, ...patch }), said);
  if (picking) return <FolderPicker start={state.settings.projectsRoot ?? ""} onClose={() => setPicking(false)} onPick={rootPath => { setPicking(false); void patchProject({ rootPath }, "Pasta do projeto escolhida."); }} />;

  const offersOf = (id: string) => { const found = presets?.found.find(f => f.partId === id)?.presets ?? []; return { found, all: found.length ? [...found, ...(presets?.presets ?? []).filter(p => !found.some(f => f.language === p.language))] : presets?.presets ?? [] }; };
  const testOf = (id: string) => { const { found, all } = offersOf(id); return tests[id] ? all.find(p => p.language === tests[id]) : found[0]; };
  /** What was chosen here stays in the project: the next request does not ask again. */
  const keepTests = async () => {
    if (!needTests || !chosen) return;
    const of = (id: string) => uncheckedParts.some(p => p.id === id) ? testOf(id)?.commands : undefined;
    if (uncheckedParts.some(p => p.id !== OWN_FOLDER)) await api(`projects/${project}`, { ...chosen, ...(of(MAIN_PART) ? { checks: [...of(MAIN_PART)!] } : {}), parts: chosen.parts.map(p => of(p.id) ? { ...p, checks: [...of(p.id)!] } : p) });
  };
  const title = (name ?? "").trim() || shortName(objective), criteria = lines(...picked.filter(p => p.on).map(p => p.text), own), amount = (v: string) => v.trim() ? Number(v) : null;
  const separator = chosen?.rootPath?.includes("\\") ? "\\" : "/", beside = chosen?.rootPath ? `${chosen.rootPath.slice(0, chosen.rootPath.lastIndexOf(separator))}${separator}${slugify(`${chosen.name} ${title || "nova"}`)}` : "", folder = newFolder || beside;
  const where = newFolder !== null ? ["Em uma pasta separada", folder] : module ? ["Continua uma funcionalidade", `${modules.find(m => m.id === module)?.name ?? ""}: ${parts.filter(p => touched.includes(p.id)).map(p => p.name).join(", ")}`] : [`Dentro de ${chosen?.name ?? ""}`, parts.length > 1 ? parts.filter(p => writes.includes(p.id)).map(p => p.path).join(" · ") || "Nenhuma pasta escolhida" : chosen?.rootPath ?? "Este projeto ainda não tem pasta"];
  const long = criteria.join("\n").length > 4000;
  const sortOut = () => { const asked = takeApart(objective); if (asked.criteria.length) { setMoved(true); write({ objective: asked.objective, own: lines(own, ...asked.criteria).join("\n") }); } };
  const save = async (now: boolean, again = false) => {
    const asked = takeApart(objective), all = lines(criteria.join("\n"), ...asked.criteria), body = { title: title || shortName(asked.objective), objective: asked.objective, criteria: all.join("\n") || NO_CRITERIA };
    // The same request, still open, is shown before another one is made.
    const like = again || remake?.how === "edit" ? undefined : state.runs.find(r => r.projectId === project && r.id !== old?.id && isLive(r) && alike(r, body));
    if (like) { setTwin({ id: like.id, title: like.title, idle: like.state === "PENDING", later: !now }); return; }
    let run: Run | undefined, made: Module | undefined, same = "";
    const ok = await act(async () => {
      try {
        if (remake) { const r = await api<Run | { run: Run }>(`runs/${old!.id}/${remake.how === "edit" ? "request" : "again"}`, { ...body, ...(real ? { deliver } : {}), ...(remake.how === "again" ? { pace, maxMinutes: amount(minutes), maxTokens: tokens.trim() ? Number(tokens) * 1000 : null, ...(fixes.trim() ? { corrections: Number(fixes) } : {}), ai: who.ai || null, again: true } : {}) }); run = "run" in r ? r.run : r; }
        else {
          await keepTests();
          if (newFolder !== null) made = await api<Module>(`projects/${project}/modules`, { name: body.title.slice(0, 60), description: body.objective.slice(0, 3000), criteria: body.criteria, targets: [{ kind: "completo", path: folder, checks: needTests ? testOf(OWN_FOLDER)?.commands ?? [] : [] }] });
          run = await api<Run>("runs", { projectId: project, ...body, scenario, requireApproval, mode, pace, maxMinutes: amount(minutes), maxTokens: tokens.trim() ? Number(tokens) * 1000 : null, ...(fixes.trim() ? { corrections: Number(fixes) } : {}), ...(made ?? module ? { moduleId: made?.id ?? module } : parts.length > 1 ? { partIds: writes } : {}), ...(real ? { budgetUsd: Number(budget) || 0, deliver, ai: who.ai || null } : {}), ...(again ? { again: true } : {}) });
        }
      } catch (e) {
        // Nothing stays half made: the folder that was made for this request leaves with it.
        if (made) await api(`modules/${made.id}/remove`, {}).catch(() => {});
        if (e instanceof ApiError && typeof e.data?.existing === "string") { same = e.data.existing; return; }
        throw e;
      }
    });
    if (same) { const r = state.runs.find(x => x.id === same); setTwin({ id: same, title: r?.title ?? same, idle: r?.state === "PENDING", later: !now }); return; }
    if (!ok || !run) return;
    done.current = true; keepDraft(key, null); if (!remake) dropHelp(project, module); onMade?.(run);
    const id = run.id;
    await act(async () => { if (now) await api(`runs/${id}/advance`, {}); }, remake?.how === "edit" ? "Pedido alterado." : now ? "Pedido criado. As IAs começaram." : "Pedido guardado. Comece quando quiser.");
    onClose(); go(`execucoes/${id}`);
  };
  /** What was asked to the AI goes on with the box closed, and brings back what is written here. */
  const keepHere = () => keepDraft(key, { from: draft.from, objective, own, picked, name }), back = { projectId: project, moduleId: module || null, from: draft.from };
  const askPlace = () => { keepHere(); void ask({ id: placeId(project), title: `Onde fica: ${title}`, doing: "A IA está lendo o projeto", done: "A sugestão está pronta.", back }, signal => api<Advice>(`projects/${project}/modules/advice`, { name: title.slice(0, 60), description: objective.slice(0, 3000) }, signal)); };
  const unknown = uncheckedParts.filter(p => !testOf(p.id));
  const lacks = [!objective.trim() && { text: "dizer o que você quer", at: "pedido" }, homeless && { text: "a pasta do projeto", at: "comecar" }, !homeless && !touched.length && { text: "uma pasta que as IAs possam alterar", at: "onde" }, !!fixable.length && { text: "permitir as IAs neste projeto", at: "comecar" }, !homeless && !fixable.length && needTests && !!presets && unknown.length > 0 && { text: "a linguagem do projeto, para o Primorion saber como testar", at: "testes" }, long && { text: "encurtar “Pronto quando”", at: "pronto" }, real && remake?.how !== "edit" && !missing && !!who.lacking.length && { text: "escolher quem trabalha", at: "quem" }].filter(x => typeof x === "object"), ready = !busy && !helping && !lacks.length && (!needTests || !!presets);
  const helpless = !chosen?.rootPath || !chosen.allowAgents ? "Para a IA ajudar aqui, permita antes que ela trabalhe neste projeto." : missing ? "Depois de ativar uma IA, ela pode ajudar a escrever o pedido." : (held ? "Tudo está parado. Clique antes em “Voltar a trabalhar”." : !objective.trim() ? "Escreva antes o que você quer." : "");
  return <Dialog wide title={remake?.how === "edit" ? "Editar o pedido" : remake ? "Fazer de novo, com ajustes" : "Novo pedido"} onClose={onClose}><form className="feature-box" onSubmit={e => { e.preventDefault(); if (ready) void save(!later); }}>
    {draft.kept && <p className="notice info row feature-kept"><span>Continuando de onde você parou.</span><button type="button" className="secondary" onClick={() => { keepDraft(key, null); if (!remake) dropHelp(project, module); setMoved(false); setDraft(begin(project, module, key)); }}>Começar de novo</button></p>}
    <div className="feature-side">
    {!projectId && !remake && <Select label="Projeto" value={project} onChange={id => change(id, "")} options={projects.map(p => [p.id, projects.some(x => x.id !== p.id && sameName(x.name, p.name)) ? `${p.name} (${p.rootPath ?? "sem pasta"})` : p.name] as const)} />}
    <div data-lugar="pedido" onBlur={e => { if ((e.target as Element).tagName === "TEXTAREA") sortOut(); }}><Area label="O que você quer" value={objective} onChange={v => write({ objective: v })} rows={4} placeholder="Ex.: criar a tela de cadastro de produtos, com nome, preço e foto" /></div>
    {!remake && real && !homeless && <Suggest key={`${project} ${module}`} projectId={project} moduleId={module || null} objective={objective} why={helpless} title={title} from={draft.from} onBusy={on => { setHelping(on); if (on) keepHere(); }} onCriteria={found => setDraft(d => ({ ...d, picked: lines(found.join("\n")).filter(t => !lines(d.own).includes(t)).map(text => ({ text, on: d.picked.find(p => p.text === text)?.on ?? true })) }))}
      onAnswers={said => { const text = `${objective.trim()}\n\nDecidido:\n${said.map(([q, a]) => `- ${q} ${a}`).join("\n")}`.slice(0, 4000); write({ objective: text }); return text; }} />}
    {picked.length > 0 && <fieldset className="feature-ready"><legend>Pronto quando: sugestões da IA</legend>{picked.map((p: Choice, i) => <label key={p.text}><input type="checkbox" checked={p.on} onChange={e => write({ picked: picked.map((x, n) => n === i ? { ...x, on: e.target.checked } : x) })} /><span>{p.text}</span></label>)}</fieldset>}
    <div data-lugar="pronto"><Area label={picked.length ? "Pronto quando: o que você quiser acrescentar" : "Pronto quando"} hint={moved ? "Trouxe para cá a lista que estava no pedido. Uma linha para cada item." : "Opcional. Diga como você vai saber que ficou pronto. De preferência, uma linha para cada item; em uma linha só, a IA separa. Em branco, ela propõe no plano."} placeholder={deliver === "documentos" ? "Ex.: o documento explica o que a função faz e para quem serve" : "Ex.: dá para cadastrar um produto, e ele aparece na lista"} value={own} onChange={v => write({ own: v })} rows={3} /></div>
    <Input label="Nome curto do pedido" hint="É como ele aparece nas listas. Nasce do que você escreveu." value={name ?? shortName(objective)} onChange={v => write({ name: v })} max={160} />
    {real && remake?.how !== "edit" && who.first && <div data-lugar="quem"><WhoWorks who={who} /></div>}
    </div><div className="feature-side">
    {!remake && <div className="stack tight-start" data-lugar="onde"><div className="field" style={{ width: "100%" }}><span className="feature-label">Onde fica</span><div className="feature-where"><span><b>{where[0]}</b><small>{where[1]}</small></span>{!homeless && <button type="button" className="secondary" aria-expanded={moving} onClick={() => setMoving(!moving)}>Mudar</button>}</div></div>
      {moving && <div className="feature-start" style={{ width: "100%" }}>
        {!!modules.length && newFolder === null && <Select label="É parte de" value={module} onChange={id => change(project, id)} options={[["", "Nada: é uma funcionalidade nova"], ...modules.map(m => [m.id, m.name] as const)]} />}
        {!module && <fieldset className="places"><legend>Lugar do código</legend><label className={newFolder === null ? "on" : ""}><input type="radio" name="lugar" checked={newFolder === null} onChange={() => setNewFolder(null)} /><span><b>Dentro do projeto</b><small>O comum. Entra nas pastas que já existem.</small></span></label><label className={newFolder !== null ? "on" : ""}><input type="radio" name="lugar" checked={newFolder !== null} onChange={() => setNewFolder("")} /><span><b>Em uma pasta separada</b><small>Para uma parte que vive fora do projeto.</small></span></label></fieldset>}
        {!module && newFolder !== null && <Input label="Caminho da pasta separada" hint="O Primorion cria esta pasta, vazia, ao guardar o pedido. A pasta de cima precisa existir." value={folder} onChange={setNewFolder} max={500} />}
        {!module && newFolder === null && parts.length > 1 && <Checks label="Pastas que as IAs podem alterar" value={writes} onChange={setWrites} options={parts.map(p => [p.id, `${p.name} (${PART_KINDS[p.kind]})`] as const)} empty="" />}
        {!module && !helpless && !!title && <div className="stack tight-start"><div className="row"><button type="button" className="secondary" disabled={asking} onClick={askPlace}>{asking ? "Lendo o projeto…" : "Perguntar à IA onde fica melhor"}</button>{asking ? <button type="button" className="ghost" onClick={() => cancel(placeId(project))}>Cancelar</button> : <small className="muted">Opcional. Só lê, e usa a sua cota.</small>}</div>
          {typeof advice === "string" ? <p className="notice warn">{advice}</p> : advice && <div className="notice info stack tight-start"><p><b>{advice.opcao === "junto" ? "A IA sugere deixar dentro do projeto." : "A IA sugere uma pasta separada."}</b> {advice.motivo}</p>{!!advice.riscos.length && <ul>{advice.riscos.map(r => <li key={r}>{r}</li>)}</ul>}{(advice.opcao === "junto") !== (newFolder === null) && <button type="button" className="secondary" onClick={() => setNewFolder(advice.opcao === "junto" ? null : "")}>Usar esta sugestão</button>}</div>}</div>}
      </div>}</div>}
    {homeless && <div className="notice warn row" data-lugar="comecar"><span>Este projeto ainda não tem uma pasta. É nela que o resultado entra, quando você aprovar.</span><button type="button" className="secondary" onClick={() => setPicking(true)}>Escolher a pasta</button></div>}
    {!!fixable.length && !remake && <div className="notice warn row" data-lugar="comecar"><span>Falta neste projeto: {fixable.join("; ")}.</span><button type="button" className="secondary" disabled={busy} onClick={() => void patchProject({ allowAgents: true, team: [...new Set([...chosen!.team, ...needed])] }, "Projeto pronto para as IAs.")}>Resolver</button></div>}
    {needTests && !homeless && !fixable.length && <div className="feature-start" data-lugar="testes"><div><h3>Como testar o que a IA fizer</h3><p className="muted">Antes de concluir, o Primorion roda estes comandos no seu computador.</p></div>
      {!presets ? <small className="muted" role="status">Olhando a pasta…</small> : uncheckedParts.map(p => { const { found, all } = offersOf(p.id), now = testOf(p.id); return <div key={p.id} className="feature-test">
        <Select label={uncheckedParts.length > 1 ? `Linguagem de ${p.name}` : "Linguagem do projeto"} value={now?.language ?? ""} onChange={l => setTests({ ...tests, [p.id]: l })} options={[...(now ? [] : [["", "Escolha uma"] as const]), ...all.map(o => [o.language, o.language] as const)]} />
        <small>{!now ? <>Esta pasta ainda não tem programa. Escolha a linguagem que a IA vai usar. <button type="button" className="ref" onClick={() => setPicked("documentos")}>Não sei: começar só pela documentação</button></> : <><b>{now.first || !found.includes(now) ? "Ainda não há testes: a IA cria os primeiros. Vai rodar: " : tests[p.id] ? "Vai rodar: " : "Encontrei na pasta. Vai rodar: "}</b>{now.commands.map((c, i) => <span key={c}>{i ? " e " : ""}<code>{c}</code></span>)}</>}</small></div>; })}</div>}
    {real && !missing && !remake && <AccountGone />}
    {missing && !remake && <p className="notice info"><b>{missing.what}</b> Guarde o pedido agora: ele espera. Na tela dele, um botão leva você para resolver isso.</p>}
    {real && <Slim legend="O que entregar" name="deliver" value={deliver} onChange={setPicked} off={d => onlyDocuments && d !== "documentos"} options={(Object.keys(DELIVER) as Deliver[]).map(d => [d, d === "completo" ? "Código e documentação" : DELIVER[d][0], onlyDocuments ? `O fluxo “${flow!.name}” não tem testes, então só entrega documentos. Para código, escolha outro fluxo no projeto, em Configurar.` : DELIVER[d][1]] as const)} />}
    {remake?.how !== "edit" && <PacePicker slim legend="Quando parar e esperar você" value={pace} onChange={setPace} decisions={flow && decisionsOf(activeWorkflow(flow), real && deliver !== "documentos")} />}
    {!real && <p className="notice info"><b>Simulação:</b> é um ensaio. As etapas do fluxo andam na tela, com respostas inventadas pelo Primorion, para você ver como um pedido funciona. Nenhuma IA trabalha, nenhum arquivo muda e nada da sua cota é gasto.</p>}
    </div>
    <details className="feature-more" onToggle={e => { if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: "end" }); }}><summary><span>Quem trabalha, limites e modo</span>{real && remake?.how !== "edit" && !who.first && who.alone && <small className="conta-alone">{PROVIDER[who.alone]} faz tudo, sem revisão por outra IA</small>}</summary><div className="feature-options">
      {real && remake?.how !== "edit" && !who.first && <div className="whole" data-lugar="quem"><WhoWorks who={who} /></div>}
      {real && remake?.how !== "edit" && pace === "fim" && tested && deliver !== "documentos" && <p className="notice warn">Neste ritmo, os testes rodam código recém-escrito no seu computador, com o seu acesso, sem você olhar antes.</p>}
      {real && remake?.how !== "edit" && <><div className="whole"><LimitsPicker value={{ minutes, tokens, fixes }} onChange={l => { setMinutes(l.minutes); setTokens(l.tokens); setFixes(l.fixes ?? ""); }} deliver={deliver} /></div>{!remake && <Input label="US$ por etapa do Claude" type="number" value={budget} onChange={setBudget} placeholder="Sem limite" />}</>}
      {!remake && <Select label="Como fazer" value={mode} onChange={setMode} options={[["real", `Com as suas IAs${readyNames(state.real).length ? `: ${listed(readyNames(state.real))}` : ""}`], ["simulation", "Só simular, sem gastar IA"]]} />}
      {!real && !remake && <><Select label="Cenário simulado" value={scenario} onChange={setScenario} options={Object.entries(state.scenarios) as [Scenario, string][]} /><label className="check"><input type="checkbox" checked={requireApproval} onChange={e => setApproval(e.target.checked)} />Exigir minha aprovação antes de concluir</label></>}
    </div></details>
    {twin && <div className="notice warn stack" role="alert"><p><b>Já existe um pedido parecido:</b> “{twin.title}”, {twin.id}{twin.idle ? ", que ainda não começou" : ", em aberto"}. Fazer os dois gasta em dobro.</p><div className="row"><button type="button" className="secondary" onClick={() => { onClose(); go(`execucoes/${twin.id}`); }}>Abrir {twin.id}</button><button type="button" className="ghost" disabled={busy} onClick={() => void save(!twin.later, true)}>Criar mesmo assim</button></div></div>}
    <footer className="row end">{real && !remake && !lacks.length && <small className="muted feature-sent">O conteúdo do projeto é enviado {listed(AIS.filter(ai => state.real.ais.some(a => a.id === ai.id && a.ready && a.approved)).map(ai => ai.sentTo)) || "às IAs que você aprovar"}. Seus arquivos só mudam quando você aprovar o resultado e mandar trazer.</small>}<button type="button" className="ghost" onClick={onClose}>Voltar</button>{lacks.length ? <Lacks of={lacks} /> : null}
      {!later && <button type="button" className="secondary" disabled={!ready} onClick={() => void save(false)}>Guardar para depois</button>}<button className="primary" disabled={!ready}>{remake?.how === "edit" ? "Salvar pedido" : later ? "Guardar pedido" : "Criar e começar"}</button></footer>
  </form></Dialog>;
}
