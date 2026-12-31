/** The documents of a project: the list, and the one that is open. What can be written is in docs-edit.tsx, which comes with the first document. Who reads and writes the disk is integrations/documents.ts. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAIN_PART, projectParts } from "../../../catalog/parts.ts";
import type { DocumentList, ErasedDocument, ListedDocument, OpenDocument } from "../../../integrations/documents.ts";
import { api, type Project, type RepositoryState } from "../api.ts";
import { dateTime, Dialog, Empty, Input, isLive, Lacks, Select, useApp } from "../ui.tsx";
import { Markdown } from "../markdown.tsx";
import { diskOf, type Disk } from "./docs-disk.ts";
import { guardDocs, leaveDocs } from "./docs-door.tsx";
import { draftsOf, folderOf, hour, keepDraft, nameOf, readDraft, sameAt, whenUsed, type At } from "./docs-draft.ts";
import type { Begin, Editor, Unsaved } from "./docs-edit.tsx";
import { linked } from "./docs-place.ts";
import { Icon } from "./icons.tsx";

const wasOpen = new Map<string, At>();
let Writing: typeof Editor | null = null;

const README = (name: string) => `# ${name}\n\nEm uma ou duas frases, diga o que é e para quem serve.\n\n## Como usar\n\n1. \n\n## Como testar\n\n1. \n\n## O que falta\n\n- [ ] \n`;
const DECISIONS = `# Decisões\n\nO que já foi resolvido neste projeto, e por quê. A mais nova fica em cima.\n\n## ${new Date().toLocaleDateString("pt-BR")}: título da decisão\n\n**O que ficou decidido.** \n\n**Por quê.** \n`;

export function Docs({ project, repository, onLink }: { project: Project; repository: RepositoryState | null; /** The project has no folder: the person can choose one. */ onLink: () => void }) {
  const { state, act, busy, setDirty: setLeaving } = useApp();
  const parts = useMemo(() => projectParts(project), [project]), base = `projects/${project.id}/documents`, disk = useMemo(() => diskOf(base), [base]);
  const [list, setList] = useState<DocumentList | null>(null), [failed, setFailed] = useState(""), [find, setFind] = useState(""), /** The text uses all the room there is, or stays in a column that is easy to read. */ [wide, setWide] = useState(() => { try { return localStorage.getItem("primorion-doc-largura") === "toda"; } catch { return false; } });
  const [at, setAt] = useState<At | null>(null), [doc, setDoc] = useState<OpenDocument | null>(null), [problem, setProblem] = useState(""), [note, setNote] = useState("");
  const [begin, setBegin] = useState<Begin | null>(null), [dirty, setDirty] = useState(false), [box, setBox] = useState<"new" | "erased" | Readonly<{ erase: OpenDocument; /** The editor lets go of what was not saved. */ forget: () => void }> | null>(null);
  const page = useRef<HTMLElement>(null), turn = useRef(0), listed = useRef(0), now = useRef({ at, doc, begin }); now.current = { at, doc, begin };
  // In the edition, what the screen knows is newer than what was kept.
  const drafts = useMemo(() => [...draftsOf(project.id).filter(d => !begin || !sameAt(d, at)), ...(dirty ? [at!] : [])], [project.id, begin, at, doc, dirty, list]);

  const load = useCallback(() => { listed.current = Date.now(); return api<DocumentList>(base).then(l => { setFailed(""); setList(l); return l; }, (e: Error) => { setFailed(e.message); return null; }); }, [base]);
  const bring = async () => { Writing ??= (await import("./docs-edit.tsx")).Editor; };
  const write = async (from: Begin) => {
    const mine = turn.current;
    try { await bring(); } catch { if (mine === turn.current) { setDoc(from.doc); setProblem("Não consegui abrir o editor. Dá para ler, e nada mudou no arquivo. Para escrever, carregue a tela de novo."); } return; }
    if (mine === turn.current) { setDoc(from.doc); setBegin(from); }
  };
  // The editor and the text are asked for at the same time.
  useEffect(() => { bring().catch(() => {}); }, []);
  const open = useCallback(async (to: At, edit = false) => {
    const mine = ++turn.current; setBegin(null); setAt(to); wasOpen.set(project.id, to); setProblem(""); setNote(""); setBox(null);
    const draft = readDraft(project.id, to); let found: OpenDocument | null = null, why = "";
    try { found = await disk.open(to); } catch (e) { why = (e as Error).message; }
    if (mine !== turn.current) return;
    // Another document begins at its first line. The rest of the screen stays where the person left it.
    const main = page.current?.closest("main"), bar = page.current?.querySelector(".doced-top"); if (main && bar) main.scrollTop += Math.min(0, page.current!.getBoundingClientRect().top - bar.getBoundingClientRect().top + 1);
    // It goes on from where it stopped. The file may have changed, or gone, in the meantime.
    if (draft && (!found || found.status !== "loaded" || found.text !== draft.text)) return write({ doc: found, draft, start: null });
    if (draft) keepDraft(project.id, to, null);
    if (found?.status === "loaded" && !found.readOnly) return write({ doc: found, draft: null, start: edit ? found.text.length : null });
    setDoc(found); if (!found) setProblem(why);
  }, [base, project.id]);
  useEffect(() => { void load().then(l => {
    if (!l || l.status !== "loaded" || now.current.at) return;
    const last = wasOpen.get(project.id), all = sorted(l.documents), first = all.find(d => sameAt(d, last ?? null)) ?? (last && readDraft(project.id, last) ? last : null) ?? all.find(d => /^readme\./i.test(d.path) && d.part === MAIN_PART) ?? all[0];
    if (first) void open({ part: first.part, path: first.path });
  }); }, [load, project.updatedAt]);
  useEffect(() => () => { turn.current++; }, []);
  /* The file may change by another program. When it can be written, who looks at it is the editor. */
  useEffect(() => whenUsed(async () => {
    if (document.hasFocus() && Date.now() - listed.current > 15_000) void load();
    const n = now.current, mine = turn.current; if (!n.at || !n.doc || n.begin) return;
    const found = await disk.look(n.at, n.doc.version);
    if (mine !== turn.current || now.current.begin || now.current.doc !== n.doc || !found || found === "same") return;
    if (found === "gone") { void load(); setDoc(null); setProblem("Este documento saiu da pasta do projeto, por fora do Primorion."); return; }
    // It was too big, or only to be read, and now it can be written.
    if (found.status === "loaded" && !found.readOnly) return write({ doc: found, draft: null, start: null });
    setDoc(found); setNote(`Atualizado às ${hour(Date.now())}: este documento mudou fora do Primorion.`);
  }), [base, load]);
  // The browser would save the page.
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") e.preventDefault(); }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);

  /** The rest of the program knows that there is something not saved, and asks before leaving it. */
  const unsaved = useCallback((u: Unsaved | null) => { setDirty(!!u); setLeaving(u?.question ?? false); guardDocs(u?.ask ?? null); }, []);
  const choose = (to: At) => { if (!sameAt(to, at) || problem) leaveDocs(() => void open(to)); };
  const widen = (hold?: () => void) => { hold?.(); setWide(!wide); try { localStorage.setItem("primorion-doc-largura", wide ? "coluna" : "toda"); } catch { /* only for now */ } };
  const done = (d: OpenDocument | null) => { turn.current++; setBegin(null); setDirty(false); setDoc(d); if (!d) { setProblem("Este documento não está mais na pasta do projeto."); void load(); } };

  // The same function while the documents are the same: each piece of the page is drawn again only when it changes.
  const leads = useRef<(target: string) => (() => void) | null>(() => null); leads.current = target => list && at ? follow(target, list.documents, at, page, choose) : null;
  const names = useMemo(() => list?.documents.map(d => `${d.part}:${d.path}`).join("\n"), [list]), path = at?.path ?? "";
  const reading = useCallback((text: string) => /\.(md|markdown|mdx)$/i.test(path) ? <Markdown text={text} mark open={target => leads.current(target)} /> : <pre className="doced-plain">{text}</pre>, [path, at?.part, names]);

  if (failed && !list) return <p className="notice bad row"><span>{failed}</span><button className="secondary" onClick={() => void load()}>Tentar de novo</button></p>;
  if (!list) return <p className="muted">Lendo a pasta…</p>;
  if (list.status !== "loaded") return <section className="card"><Empty title={list.detail}><button className="secondary" onClick={onLink}>Escolher a pasta</button></Empty></section>;

  const known = new Set(list.documents.map(d => `${d.part}:${d.path}`)), lost = drafts.filter(d => !known.has(`${d.part}:${d.path}`) && parts.some(p => p.id === d.part));
  const working = state.runs.filter(r => r.projectId === project.id && r.mode === "real" && isLive(r) && r.workspace);
  const git = project.allowAgents && !!repository && (at?.part === MAIN_PART || !at ? !repository.folder && repository.status === "ready" : repository.parts?.some(p => p.id === at.part && !p.folder && p.status === "ready"));
  const none = !list.documents.length && !lost.length, name = at ? nameOf(at.path) : "", where = at ? [parts.length > 1 ? parts.find(p => p.id === at.part)?.name : "", folderOf(at.path)].filter(Boolean).join(" / ") : "";
  const wider = (hold?: () => void) => <button className="secondary doced-wider" aria-label={wide ? "Compactar" : "Estender"} title={wide ? "O texto volta para uma coluna mais estreita, no meio" : "O texto usa toda a largura da tela"} onMouseDown={e => e.preventDefault()} onClick={() => widen(hold)}><Icon name={wide ? "shrink" : "expand"} /><span>{wide ? "Compactar" : "Estender"}</span></button>;
  const renamed = (made: OpenDocument) => { setAt({ part: made.part, path: made.path }); wasOpen.set(project.id, made); setDoc(made); void load(); };
  const title = (d: OpenDocument | null, made?: (d: OpenDocument) => void) => <Title key={path} name={name || "Documentos"} doc={d} path={path} disk={disk} onMade={n => { made?.(n); renamed(n); }} />;
  const eraser = (d: OpenDocument, forget = () => {}) => <button className="secondary doced-erase" aria-label="Apagar" title="Apaga este arquivo. Antes, pergunta" onClick={() => setBox({ erase: d, forget })}><Icon name="trash" /><span>Apagar</span></button>;
  const saves = (d: OpenDocument, back: (again: boolean) => Promise<void>) => <>
    {d.back !== null && <button className="secondary" disabled={busy} title={`Volta o arquivo para como estava antes de você salvar em ${dateTime(d.back)}`} onClick={() => void act(() => back(false), "O arquivo voltou para a versão de antes. Se mudar de ideia, use “Refazer o que salvei”.")}><Icon name="undo" />Desfazer o que salvei</button>}
    {d.forward !== null && <button className="secondary" disabled={busy} title="Coloca de novo no arquivo o que você desfez" onClick={() => void act(() => back(true), "O que você tinha salvo voltou para o arquivo.")}><Icon name="redo" />Refazer o que salvei</button>}</>;
  const erase = (d: OpenDocument, forget: () => void) => { setBox(null); void act(async () => { await disk.erase(d, d.version); forget(); turn.current++; setBegin(null); setDirty(false); setAt(null); setDoc(null); wasOpen.delete(project.id); const l = await load(), first = l && sorted(l.documents)[0]; if (first) await open({ part: first.part, path: first.path }); }, `${nameOf(d.path)} foi apagado. Para trazer de volta, abra “Apagados”.`); };
  const tips = <>{working.length > 0 && <p className="doced-tip"><Icon name="flow" />{working.length === 1 ? `O pedido ${working[0]!.id} trabalha` : `Os pedidos ${working.map(r => r.id).join(", ")} trabalham`} em uma cópia feita antes. O que você mudar aqui vale só para os próximos.</p>}
    {git && <p className="doced-tip"><Icon name="flow" />Este projeto usa Git. As IAs só veem o que você mudar aqui depois de um commit.</p>}</>;

  return <div className={`doced ${wide ? "doced-wide" : ""}`}>
    {!none && <DocList list={list} parts={parts} at={at} drafts={drafts} lost={lost} find={find} reads={project.allowAgents} onFind={setFind} onOpen={choose} onNew={() => leaveDocs(() => setBox("new"))} onErased={() => setBox("erased")} />}
    {none ? <section className="card empty big-empty doced-none"><span className="empty-art" aria-hidden="true"><Icon name="book" /></span><strong>Este projeto ainda não tem documentos</strong><p>Um README conta o que é o projeto e como usar. As IAs também leem esse texto antes de trabalhar.</p><div className="row"><button className="primary" onClick={() => setBox("new")}><Icon name="plus" />Criar o primeiro documento</button>{list.erased.length > 0 && <button className="secondary" onClick={() => setBox("erased")}><Icon name="trash" />Apagados · {list.erased.length}</button>}</div></section>
    : <section className="doced-sheet" ref={page} aria-label={name || "Documento"}>{begin && Writing ? <Writing key={turn.current} project={project.id} disk={disk} at={at!} begin={begin} wide={wide} wider={wider} tips={tips} page={reading} lead={target => leads.current(target)} title={title} saves={saves} eraser={eraser} onDone={done} onDirty={unsaved} onMade={() => void load()} /> : <>
      <header className="doced-top"><div className="doced-bar">
        <div className="doced-name">{title(doc)}<small>{where && <span>{where}</span>}{!!doc?.modifiedAt && <span>Mudou em {dateTime(doc.modifiedAt)}</span>}</small></div>
        {doc && <div className="doced-does">{doc.status === "loaded" && wider()}{eraser(doc)}</div>}
      </div></header>
      <div className="doced-notes">
        {problem && <p className={`notice ${doc ? "bad" : "warn"} row`} role="alert"><span>{problem}</span><button className="secondary" onClick={() => { setProblem(""); if (!doc) { void load(); if (at) void open(at); } }}>{doc ? "Entendi" : "Procurar de novo"}</button></p>}
        {note && <p className="notice info" role="status">{note}</p>}
        {doc?.readOnly && doc.status === "loaded" && <p className="notice info">Este arquivo está marcado como somente leitura no computador. Dá para ler aqui, e não para mudar.</p>}
      </div>
      {!doc ? !problem && <p className="muted doced-wait">Abrindo…</p>
        : doc.status !== "loaded" ? <Empty title={doc.status === "big" ? `${name} é grande demais para abrir aqui.` : `${name} não é um texto que dê para ler aqui.`}><p className="muted">{doc.status === "big" ? "O máximo é 512 KB. Abra pelo VS Code, na aba Resumo." : "O arquivo tem conteúdo que não é de texto. Ele não foi alterado."}</p></Empty>
        : <article className="doced-page">{doc.text.trim() ? reading(doc.text) : <Empty title="Este documento está em branco." />}</article>}</>}
    </section>}
    {box === "new" && <NewDoc project={project} list={list} parts={parts} base={base} onClose={() => setBox(null)} onMade={made => { setBox(null); void load(); void open(made, true); }} />}
    {box && typeof box === "object" && <Dialog title={`Apagar ${nameOf(box.erase.path)}?`} onClose={() => setBox(null)}><div className="stack"><p><b>Tem certeza que quer apagar este arquivo?</b> Ele sai da pasta do projeto. O Primorion guarda uma cópia em “Apagados”, no fim da lista, e você pode trazer de volta quando quiser.</p>{dirty && <p className="notice warn">O que você escreveu e ainda não salvou não vai para essa cópia. Para guardar também, volte e salve antes.</p>}{git && <p className="muted">Este projeto usa Git: para as IAs, ele só some depois de um commit.</p>}<footer className="row end"><button className="ghost" onClick={() => setBox(null)}>Voltar</button><button className="danger" disabled={busy} onClick={() => erase(box.erase, box.forget)}>Apagar</button></footer></div></Dialog>}
    {box === "erased" && <Erased all={list.erased} parts={parts} onClose={() => setBox(null)} onBack={e => leaveDocs(() => { setBox(null); void act(async () => { const made = await api<OpenDocument>(`${base}/restore`, { id: e.id }); await load(); await open({ part: made.part, path: made.path }); }, `${nameOf(e.path)} voltou para o projeto.`); })} />}
  </div>;
}

/** Where the documents of a project live: beside its code, and in `docs`. What is in another folder waits in a group of its own. */
const inDocs = (d: At) => !folderOf(d.path) || /^docs(\/|$)/i.test(folderOf(d.path));
/** The README first, then the folder of the project, `docs`, and each other one. */
const rank = (d: At) => (d.part === MAIN_PART ? "0" : `1${d.part}`) + (folderOf(d.path) ? `${inDocs(d) ? 1 : 2}${folderOf(d.path)}/` : "0") + (/^(readme|leiame)(\.|$)/i.test(nameOf(d.path)) ? "0" : "1");
const sorted = <T extends At>(all: readonly T[]): T[] => [...all].sort((a, b) => rank(a).localeCompare(rank(b), "pt-BR") || nameOf(a.path).localeCompare(nameOf(b.path), "pt-BR", { numeric: true }));
const plainWords = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type Lines = Readonly<{ docs: readonly At[]; extra?: string; at: At | null; drafts: readonly At[]; onOpen: (to: At) => void }>;
const PIECE = 80;
/** A long list comes in pieces, and the one that is open is always in it. */
function DocLines({ docs, extra, at, drafts, onOpen }: Lines) {
  const [many, setMany] = useState(PIECE), here = docs.findIndex(d => sameAt(d, at)), end = Math.max(many, here + 1), current = useRef<HTMLButtonElement>(null);
  useEffect(() => { // Only the list moves, never the screen.
    const b = current.current?.getBoundingClientRect(), box = current.current?.closest(".doced-all"), r = box?.getBoundingClientRect(); if (b && r) box!.scrollTop += b.top < r.top ? b.top - r.top : b.bottom > r.bottom ? b.bottom - r.bottom : 0; }, [at?.path, at?.part]);
  return <ul>{docs.slice(0, end).map((d, i) => <li key={`${d.part}:${d.path}`}><button ref={i === here ? current : undefined} aria-current={i === here || undefined} title={d.path} onClick={() => onOpen({ part: d.part, path: d.path })}><Icon name="book" /><span>{nameOf(d.path)}{extra && <small>{extra}</small>}</span>{drafts.some(x => sameAt(x, d)) && <em title="Há mudanças suas que ainda não estão no arquivo">rascunho</em>}</button></li>)}
    {end < docs.length && <li><button className="doced-more" onClick={() => setMany(end + PIECE)}>Mostrar mais {Math.min(PIECE, docs.length - end)}</button></li>}</ul>;
}
/** The names inside a closed folder are not drawn. */
function Folder({ title, start, ...lines }: Lines & { title: string; start: boolean }) {
  const [open, setOpen] = useState(start), holds = lines.docs.some(d => sameAt(d, lines.at));
  useEffect(() => { if (holds) setOpen(true); }, [holds, lines.at?.path]);
  return <details open={open}><summary title={title} onClick={e => { e.preventDefault(); setOpen(!open); }}><span>{title}</span><small>{lines.docs.length}</small></summary>{open && <DocLines {...lines} />}</details>;
}
/** All that is outside the folder of the project and `docs`: closed until asked for, or until the open document is inside it. */
function Others({ count, holds, start, children }: { count: number; holds: boolean; start: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(start);
  useEffect(() => { if (holds) setOpen(true); }, [holds]);
  return <details className="doced-others" open={open}><summary title="Textos que estão fora da pasta principal e da pasta docs" onClick={e => { e.preventDefault(); setOpen(!open); }}><span>Outras pastas</span><small>{count}</small></summary>{open && children}</details>;
}
function DocList({ list, parts, at, drafts, lost, find, reads, onFind, onOpen, onNew, onErased }: { list: DocumentList; parts: ReturnType<typeof projectParts>; at: At | null; drafts: readonly At[]; lost: readonly At[]; find: string; /** The AIs work in this project. */ reads: boolean; onFind: (v: string) => void; onOpen: (to: At) => void; onNew: () => void; onErased: () => void }) {
  const all = useMemo(() => sorted(list.documents), [list]), words = plainWords(find.trim()).split(/\s+/), found = find.trim() ? all.filter(d => { const name = plainWords(d.path); return words.every(w => name.includes(w)); }) : all, same = { at, drafts, onOpen };
  const near = found.filter(inDocs), others = found.filter(d => !inDocs(d)), titleOf = (d: ListedDocument) => [parts.length > 1 ? parts.find(p => p.id === d.part)?.name : "", folderOf(d.path)].filter(Boolean).join(" / ");
  const folders = (docs: readonly ListedDocument[], start: boolean) => [...Map.groupBy(docs, d => `${d.part}:${folderOf(d.path)}`)].map(([key, own]) => { const title = titleOf(own[0]!), id = `${key}${find.trim() ? "?" : ""}`; return title ? <Folder key={id} title={title} start={!!find.trim() || start} docs={own} {...same} /> : <DocLines key={id} docs={own} {...same} />; });
  return <nav className="card doced-list" aria-label="Documentos">
    <header><b>Documentos</b></header>
    <button className="secondary doced-new" onClick={onNew}><Icon name="plus" />Novo documento</button>
    {all.length > 8 && <label className="search doced-search"><Icon name="search" /><input type="search" aria-label="Buscar documento pelo nome" placeholder="Buscar pelo nome" value={find} onChange={e => onFind(e.target.value)} /></label>}
    <div className="doced-all">
      {folders(near, near.length <= 40)}
      {others.length > 0 && <Others key={find.trim() ? "?" : ""} count={others.length} holds={others.some(d => sameAt(d, at))} start={!!find.trim()}>{folders(others, false)}</Others>}
      {!found.length && <p className="muted">Nenhum documento com esse nome.</p>}
      {!find && lost.length > 0 && <div><b className="doced-title">Só o rascunho</b><DocLines docs={lost} extra="o arquivo não está mais na pasta" {...same} /></div>}
      {list.cut && <p className="muted">A pasta tem muitos arquivos. Aqui estão os primeiros {list.documents.length} documentos.</p>}
      {list.away.length > 0 && <p className="muted">Não encontrei a pasta: {list.away.join(", ")}.</p>}
    </div>
    {list.erased.length > 0 && <button className="doced-erased" onClick={onErased}><Icon name="trash" />Apagados<small>{list.erased.length}</small></button>}
    {reads && <small className="doced-about">As IAs leem README, AGENTS e CLAUDE antes de cada trabalho. O que você escreve neles muda o que elas sabem.</small>}
  </nav>;
}

/** What a link of a document does: another document opens here, a place of this one is shown, and a site goes to the browser. */
function follow(target: string, all: readonly ListedDocument[], at: At, page: { current: HTMLElement | null }, open: (to: At) => void): (() => void) | null {
  if (/^https?:\/\//i.test(target)) return () => { window.open(target, "_blank", "noopener"); };
  const slug = (s: string) => plainWords(s).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
  if (target.startsWith("#")) return () => { let to = target.slice(1); try { to = decodeURIComponent(to); } catch { /* as it is */ } const title = [...page.current!.querySelectorAll<HTMLElement>(".markdown :is(h3, h4, h5, h6)")].find(h => slug(h.textContent!) === slug(to)); title?.scrollIntoView({ block: "center" }); };
  const path = linked(at.path, target) ?? "", found = all.find(d => d.part === at.part && d.path === path) ?? all.find(d => !target.includes("/") && nameOf(d.path).replace(/\.md$/i, "") === target.split("#")[0]);
  return found ? () => open({ part: found.part, path: found.path }) : null;
}

type Start = "readme" | "decisions" | "blank";
function NewDoc({ project, list, parts, base, onClose, onMade }: { project: Project; list: DocumentList; parts: ReturnType<typeof projectParts>; base: string; onClose: () => void; onMade: (at: At) => void }) {
  const has = (test: RegExp) => list.documents.some(d => d.part === MAIN_PART && test.test(d.path)), readme = has(/^readme(\.\w+)?$/i), decided = has(/(^|\/)decis(oes|ões)\.md$/i);
  const names: Record<Start, string> = { readme: "README.md", decisions: "decisoes.md", blank: "" }, folders = (part: string) => [...new Set(["", "docs", ...list.documents.filter(d => d.part === part).map(d => folderOf(d.path))])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const [start, setStart] = useState<Start>(!readme ? "readme" : !decided ? "decisions" : "blank"), [name, setName] = useState(names[start]), [part, setPart] = useState(MAIN_PART), [folder, setFolder] = useState(start === "decisions" ? "docs" : ""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const pick = (s: Start) => { setStart(s); setName(n => !n || Object.values(names).includes(n) ? names[s] : n); setFolder(s === "decisions" ? "docs" : ""); setError(""); };
  const typed = name.trim(), whole = /\.(md|markdown|mdx|txt|rst|adoc)$/i.test(typed) ? typed : `${typed}.md`;
  const make = async () => { if (!typed || busy) return; setBusy(true); setError(""); const path = `${folder ? `${folder}/` : ""}${whole}`, title = whole.replace(/\.\w+$/, ""); try { await api(`${base}/create`, { part, path, text: start === "readme" ? README(project.name) : start === "decisions" ? DECISIONS : /\.txt$/i.test(whole) ? "" : `# ${title}\n\n` }); onMade({ part, path }); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return <Dialog title="Novo documento" onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); void make(); }}>
    <fieldset className="doced-starts"><legend>Começar com</legend>{([["readme", "README", readme ? "Já existe um neste projeto" : "O que é o projeto, como usar e como testar"], ["decisions", "Decisões", "O que foi resolvido, e por quê"], ["blank", "Em branco", "Só um título, e o resto é seu"]] as const).map(([key, label, about]) => <label key={key} className={start === key ? "doced-picked" : ""}><input type="radio" name="doced-start" checked={start === key} onChange={() => pick(key)} /><span><b>{label}</b><small>{about}</small></span></label>)}</fieldset>
    <Input label="Nome" value={name} onChange={v => { setName(v); setError(""); }} max={120} placeholder="Ex.: Ideias para a versão 2" hint={typed && typed !== whole ? `O arquivo vai se chamar ${whole}.` : ""} />
    <div className={parts.length > 1 ? "form2" : ""}>{parts.length > 1 && <Select label="Parte do projeto" value={part} onChange={v => { setPart(v); setFolder(""); }} options={parts.map(p => [p.id, p.name] as const)} />}
      <Select label="Pasta" value={folder} onChange={setFolder} options={folders(part).map(f => [f, f || "Pasta principal"] as const)} /></div>
    {error && <p className="notice bad" role="alert">{error}</p>}
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={[!typed && "Nome"]} /><button className="primary" disabled={!typed || busy}>Criar e escrever</button></footer></form></Dialog>;
}
/** The name of the document. Two clicks change it, and so does F2 with the keyboard. */
function Title({ name, path, doc, disk, onMade }: { name: string; path: string; /** Null: there is no file to change the name of. */ doc: OpenDocument | null; disk: Disk; onMade: (d: OpenDocument) => void }) {
  const [open, setOpen] = useState(false), title = useRef<HTMLHeadingElement>(null), back = useRef(false);
  useEffect(() => { if (!open && back.current) { back.current = false; title.current?.focus({ preventScroll: true }); } }, [open]);
  if (open && doc) return <Rename doc={doc} disk={disk} onClose={() => { back.current = !document.activeElement || !!document.activeElement.closest(".doced-rename"); setOpen(false); }} onMade={onMade} />;
  return <h2 ref={title} tabIndex={doc ? 0 : undefined} title={doc ? `${path}\nDois cliques, ou F2, para mudar o nome` : path} onDoubleClick={() => { if (doc) setOpen(true); }} onKeyDown={e => { if (doc && (e.key === "F2" || e.key === "Enter")) { e.preventDefault(); setOpen(true); } }}>{name}</h2>;
}
/** The name turns into a field in its own place, with the cursor right before the extension: the name changes at once, and the extension too if the person wants. */
function Rename({ doc, disk, onClose, onMade }: { doc: OpenDocument; disk: Disk; onClose: () => void; onMade: (d: OpenDocument) => void }) {
  const old = nameOf(doc.path), [name, setName] = useState(old), [error, setError] = useState(""), [busy, setBusy] = useState(false), field = useRef<HTMLInputElement>(null), over = useRef(false);
  useLayoutEffect(() => { const f = field.current!, dot = old.lastIndexOf("."), at = dot > 0 ? dot : old.length; f.focus({ preventScroll: true }); f.setSelectionRange(at, at); }, []);
  const send = async () => { if (busy || over.current) return; const to = name.trim(); if (!to || to === old) { over.current = true; return onClose(); } setBusy(true); setError(""); try { const made = await disk.rename(doc, doc.version, to); over.current = true; onMade(made); } catch (e) { setError((e as Error).message); setBusy(false); field.current?.focus(); } };
  return <form className="doced-rename" onSubmit={e => { e.preventDefault(); void send(); }}><input ref={field} aria-label="Nome do documento" aria-invalid={!!error} title="Enter guarda, Esc desiste" maxLength={120} spellCheck={false} value={name} readOnly={busy} onChange={e => { setName(e.target.value); setError(""); }} onBlur={() => { if (!error) void send(); }} onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); over.current = true; onClose(); } }} />{error && <small className="t-bad" role="alert">{error}</small>}</form>;
}
function Erased({ all, parts, onClose, onBack }: { all: readonly ErasedDocument[]; parts: ReturnType<typeof projectParts>; onClose: () => void; onBack: (e: ErasedDocument) => void }) {
  return <Dialog title="Documentos apagados" onClose={onClose}><div className="stack"><p className="muted">O Primorion guarda uma cópia do que você apaga aqui. O que foi apagado por outro programa não aparece.</p><ul className="doced-gone">{all.map(e => <li key={e.id}><div className="grow"><b>{nameOf(e.path)}</b><small>{[parts.length > 1 ? parts.find(p => p.id === e.part)?.name : "", folderOf(e.path) || "Pasta principal"].filter(Boolean).join(" / ")} · apagado em {dateTime(e.at)}</small></div><button className="secondary" aria-label={`Trazer de volta ${nameOf(e.path)}`} onClick={() => onBack(e)}><Icon name="undo" />Trazer de volta</button></li>)}</ul></div></Dialog>;
}
