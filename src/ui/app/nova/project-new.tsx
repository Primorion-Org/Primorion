/** Two different things: a project from nothing, that the Primorion makes, and a folder that is already there, that it only reads. And the image of each project. */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { FolderLook, FoundImage, Fresh } from "../../../api/routes/projects.ts";
import { slugify } from "../../../catalog/parts.ts";
import { api, ApiError, type PartKind, type Project } from "../api.ts";
import { Beside, beside, FormerNotice, More, useMore, type Former } from "../projects.tsx";
import { Area, Dialog, Input, Lacks, useApp } from "../ui.tsx";
import { Mark } from "./common.tsx";
import { FolderPicker } from "./folder.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { CANNOT, drawSmall, hasImage, readImage } from "./images.ts";
import { Spinner } from "./motion.tsx";
import "./feature.css";

const HAS: readonly (readonly [PartKind, string])[] = [["completo", "Tudo: tela e servidor"], ["front", "Só a tela"], ["back", "Só o servidor"], ["banco", "Banco de dados"], ["documentos", "Documentos"], ["outro", "Outra coisa"]];
const last = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? "", above = (path: string) => path.replace(/[\\/][^\\/]+[\\/]?$/, "") || path;
type Props = Readonly<{ /** What the person asked for before having a project. */ wish?: string; onClose: () => void; /** Instead of opening the project. */ onSaved?: (id: string) => void }>;

function Allow({ on, onChange, off = false }: { on: boolean; onChange: (on: boolean) => void; off?: boolean }) {
  return <label className="check"><input type="checkbox" checked={on && !off} disabled={off} onChange={e => onChange(e.target.checked)} /><span>Permitir que as IAs trabalhem neste projeto<small>Em uma cópia: nada muda na pasta sem o seu sim. O que elas leem é enviado à empresa da IA que você usar.</small></span></label>;
}
/** A file of the computer, drawn again before it is used. */
function PickImage({ label, onPick, onError }: { label: string; onPick: (image: string) => void; onError: (text: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  return <><button type="button" className="secondary" onClick={() => field.current?.click()}><Icon name="upload" />{label}</button><input ref={field} type="file" hidden aria-label={label} accept=".png,.jpg,.jpeg,.webp,.ico,.svg" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) readImage(file).then(onPick, () => onError(CANNOT)); }} /></>;
}
/** The image that the folder already has is only offered. Each one is drawn again before it is shown. */
function useDrawn(found: readonly FoundImage[] | undefined): readonly FoundImage[] {
  const [drawn, setDrawn] = useState<readonly FoundImage[]>([]);
  useEffect(() => { let live = true; setDrawn([]); if (found?.length) void Promise.all(found.map(f => drawSmall(f.data).then(data => ({ path: f.path, data }), () => null))).then(all => { if (live) setDrawn(all.filter(f => !!f)); }); return () => { live = false; }; }, [found]);
  return drawn;
}
function Choices({ found, name, value, onChange, onError }: { found: readonly FoundImage[]; name: string; value: string | null; onChange: (image: string | null) => void; onError: (text: string) => void }) {
  const mine = value && !found.some(f => f.data === value) ? value : null, one = (image: string | null, label: string, tip: string) => <button type="button" key={tip} aria-pressed={value === image} title={tip} onClick={() => onChange(image)}><Mark project={{ id: "novo", name: name || "?" }} image={image} /><span>{label}</span></button>;
  return <div className="projetos-images" role="group" aria-label="Imagem do projeto">{one(null, "Só as letras", "As letras do nome")}{found.map(f => one(f.data, last(f.path), `Achada em ${f.path}`))}{mine && one(mine, "A sua", "A imagem que você escolheu")}<PickImage label="Outro arquivo" onPick={onChange} onError={onError} /></div>;
}
const keepImage = async (id: string, image: string | null) => { if (image) await api(`projects/${id}/image`, { data: image }); };

/** From nothing: the folder, the README and the rules are made by the Primorion. */
export function NewProject({ wish = "", onClose, onSaved }: Props) {
  const { state, act, busy, go } = useApp(), more = useMore(), [name, setName] = useState(""), [description, setDescription] = useState(wish), [content, setContent] = useState<PartKind>("completo"), [typed, setTyped] = useState<string | null>(null), [allow, setAllow] = useState(true), [git, setGit] = useState(true), [image, setImage] = useState<string | null>(null), [error, setError] = useState(""), [taken, setTaken] = useState(""), [loose, setLoose] = useState(false), [picking, setPicking] = useState(false), [existing, setExisting] = useState<string | null>(null);
  const usual = state.settings.projectsRoot || (() => { const p = state.projects.find(x => x.rootPath)?.rootPath; return p ? above(p) : ""; })(), [inside, setInside] = useState(usual), folder = typed ?? (name.trim() ? slugify(name) : ""), slash = inside.includes("\\") ? "\\" : "/";
  if (existing !== null) return <AddFolder start={existing} wish={wish} onClose={onClose} {...(onSaved ? { onSaved } : {})} />;
  if (picking) return <FolderPicker start={inside} onClose={() => setPicking(false)} onPick={path => { setInside(path); setPicking(false); setError(""); }} />;
  const save = async () => {
    let made: Fresh | undefined; setError(""); setTaken("");
    const ok = await act(async () => {
      try {
        made = loose ? { project: await api<Project>("projects", { name, description, rootPath: "", allowAgents: false, mainKind: content, ...more.body }), folder: "", warning: "" } : await api<Fresh>("projects/fresh", { name, description, folder, inside, content, allowAgents: allow, git, workflowId: more.workflowId, team: more.team, checks: more.body.checks });
      } catch (e) { if (!(e instanceof ApiError) || !e.data) throw e; setError(e.message); setTaken(typeof e.data.taken === "string" ? e.data.taken : ""); return; }
      await keepImage(made.project.id, image).catch(() => { made = { ...made!, warning: `${made!.warning} A imagem não foi guardada. Escolha de novo na tela Projetos.`.trim() }; });
    });
    if (!ok || !made) return;
    const { project, warning } = made; await act(async () => {}, `Projeto “${project.name}” criado.${warning ? ` ${warning}` : ""}`); onClose(); if (onSaved) onSaved(project.id); else go(`projetos/${project.id}`);
  };
  const lacks = [!name.trim() && "Nome", !loose && !!name.trim() && !folder.trim() && "Nome da pasta", !loose && !inside.trim() && "Onde vai ficar"], born = (icon: IconName, file: string, does: string) => <li><Icon name={icon} /><span>{file}</span><small>{does}</small></li>;
  return <Dialog wide title="Novo projeto" onClose={onClose}><form className="projetos-new" onSubmit={e => { e.preventDefault(); if (!busy && !lacks.some(Boolean)) void save(); }}>
    <p className="projetos-lead">{wish ? "Dê um nome, e o seu pedido abre para você conferir. O que você escrever aqui é o que as IAs vão saber sobre ele." : "Do zero. O que você escrever aqui é o que as IAs vão saber sobre ele."}</p>
    <div className="projetos-half">
      <div className="projetos-face"><Mark project={{ id: "novo", name: name || "?" }} size="mid" image={image} /><Input label="Nome" value={name} onChange={v => { setName(v); setError(""); }} max={120} placeholder="Ex.: Barbearia do Zé" />{image ? <button type="button" className="secondary" onClick={() => setImage(null)}>Só as letras</button> : <PickImage label="Escolher imagem" onPick={setImage} onError={setError} />}</div>
      <Beside of={beside(state.projects, name, "")} />
      <Area label="O que é, e para quem" value={description} onChange={setDescription} max={1500} rows={3} placeholder="Ex.: agenda para o celular. O cliente escolhe o barbeiro, o dia e o horário livre." />
      <fieldset className="projetos-pick"><legend>O que ele vai ter</legend>{HAS.map(([kind, label]) => <label key={kind}><input type="radio" name="tem" checked={content === kind} onChange={() => setContent(kind)} /><span>{label}</span></label>)}</fieldset>
      {!loose && <><div className="with-action"><Input label="Onde vai ficar" hint={inside ? "O Primorion cria a pasta do projeto dentro desta." : "Escolha a pasta em que você guarda os seus projetos."} value={inside} onChange={v => { setInside(v); setError(""); }} max={500} placeholder="C:\Projetos" /><button type="button" className="secondary" onClick={() => setPicking(true)}>Trocar</button></div>
        <Input label="Nome da pasta" value={folder} onChange={v => { setTyped(v); setError(""); }} max={120} /></>}
      {error && <div className="notice warn row" role="alert"><span>{error}</span>{taken && <button type="button" className="secondary" onClick={() => setExisting(taken)}>Adicionar a pasta que existe</button>}</div>}
    </div>
    <div className="projetos-half projetos-side">
      <div><h3>O que vai nascer</h3>{loose ? <p className="projetos-born">Só o cadastro, sem pasta. As IAs não trabalham nele até você escolher uma.</p> : <ul className="projetos-born"><li><Icon name="folder" /><b>{folder || "pasta-do-projeto"}</b></li>{born("doc", "README.md", "a sua descrição")}{born("doc", "AGENTS.md", "regras para as IAs")}{git && born("branch", "Git", "para poder voltar atrás")}</ul>}{!loose && inside && folder && <small className="projetos-where">{`${inside.replace(/[\\/]$/, "")}${slash}${folder}`}</small>}</div>
      {!loose && <><Allow on={allow} onChange={setAllow} /><label className="check"><input type="checkbox" checked={git} onChange={e => setGit(e.target.checked)} /><span>Começar com Git<small>Guarda a história das mudanças, só neste computador.</small></span></label></>}
      <details className="feature-more"><summary>Mais opções</summary><label className="check"><input type="checkbox" checked={loose} onChange={e => setLoose(e.target.checked)} /><span>Sem pasta por enquanto<small>Guarda só a ideia. A pasta você escolhe depois.</small></span></label><More of={more} rootPath={null} /></details>
      <button type="button" className="secondary projetos-other" onClick={() => setExisting("")}><Icon name="folder" />Já tenho uma pasta com ele</button>
    </div>
    <footer className="row end"><small>Criar não gasta cota.</small><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={lacks} /><button className="primary" disabled={busy || lacks.some(Boolean)}><Icon name="plus" />Criar o projeto</button></footer>
  </form></Dialog>;
}

const Found = ({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) => <li><Icon name={icon} /><span><b>{title}</b><small>{children}</small></span></li>;
/** A folder that is already there. The Primorion reads it, says what it found, and changes nothing. */
export function AddFolder({ start = "", wish = "", onClose, onSaved }: Props & { start?: string }) {
  const { state, act, busy, go } = useApp(), more = useMore(), [rootPath, setRootPath] = useState(start), [picking, setPicking] = useState<"main" | number | null>(start ? null : "main"), [found, setFound] = useState<FolderLook | null>(null), [looking, setLooking] = useState(false), [name, setName] = useState(""), [description, setDescription] = useState(""), [mainKind, setMainKind] = useState<PartKind>("completo"), [allow, setAllow] = useState(true), [image, setImage] = useState<string | null>(null), [error, setError] = useState(""), [former, setFormer] = useState<Former | null>(null);
  const given = useRef({ name: "", description: "", checks: "" }), drawn = useDrawn(found?.images), path = rootPath.trim();
  // What was found fills only what the person did not write.
  useEffect(() => {
    setFound(null); setError(""); setFormer(null); if (!path) return; let live = true; setLooking(true);
    const t = setTimeout(() => { api<FolderLook>("folders/look", { path }).then(f => { if (!live) return; const test = f.tests.find(x => !x.first), before = given.current, next = { name: f.name, description: f.description, checks: test?.commands.join("\n") ?? "" }; given.current = next; setFound(f); setName(n => n === before.name ? next.name : n); setDescription(d => d === before.description ? next.description : d); more.setChecks(c => c === before.checks ? next.checks : c); }, e => { if (live) setError((e as Error).message); }).finally(() => { if (live) setLooking(false); }); }, 350);
    return () => { live = false; clearTimeout(t); setLooking(false); };
  }, [path]);
  if (picking !== null) return <FolderPicker start={(picking === "main" ? rootPath : more.parts[picking]!.path) || state.settings.projectsRoot || ""} onClose={() => { if (picking === "main" && !rootPath) onClose(); else setPicking(null); }} onPick={at => { if (picking === "main") setRootPath(at); else more.change(picking, { path: at, name: more.parts[picking]!.name || last(at) }); setPicking(null); }} />;
  const end = async (id: string, said: string) => { await act(async () => {}, said); onClose(); if (onSaved) onSaved(id); else go(`projetos/${id}`); };
  const back = async () => { let id = former!.id; if (await act(async () => { id = (await api<Project>(`projects/${former!.id}/restore`, {})).id; })) await end(id, "O projeto voltou, com o histórico."); };
  const save = async (fresh = false) => {
    let saved: (Project & { warning?: string }) | undefined, missed = false; setError("");
    const ok = await act(async () => {
      try { saved = await api<Project>("projects", { ...(fresh ? { fresh: true } : {}), name, description, rootPath: path, allowAgents: allow, mainKind, ...more.body }); }
      catch (e) { if (!(e instanceof ApiError) || !e.data) throw e; if (e.data.removed) setFormer(e.data.removed as Former); else setError(e.message); return; }
      await keepImage(saved.id, image).catch(() => { missed = true; });
    });
    if (ok && saved) await end(saved.id, `Projeto “${saved.name}” adicionado. Nada mudou na pasta.${missed ? " A imagem não foi guardada." : ""}`);
  };
  const test = found?.tests[0], lacks = [!path && "Pasta do projeto", !!path && !name.trim() && "Nome", more.lacks && "nome e pasta do que foi vinculado"];
  return <Dialog wide title="Adicionar pasta que já existe" onClose={onClose}><form className="projetos-new" onSubmit={e => { e.preventDefault(); if (!busy && !former && !lacks.some(Boolean)) void save(); }}>
    <p className="projetos-lead">O Primorion só lê. Nada muda na pasta ao adicionar.{wish ? " Depois, o seu pedido abre para você conferir." : ""}</p>
    <div className="projetos-half">
      <div className="with-action"><Input label="Pasta do projeto" value={rootPath} onChange={setRootPath} max={500} placeholder="C:\Repos\..." /><button type="button" className="secondary" onClick={() => setPicking("main")}>Procurar</button></div>
      {former && <FormerNotice former={former} busy={busy} back={() => void back()} fresh={() => void save(true)} />}
      {error && <p className="notice warn" role="alert">{error}</p>}
      {looking && !found && <p className="projetos-look" role="status"><Spinner />Lendo a pasta</p>}
      {found && <div><h3>O que já existe nela</h3><ul className="projetos-found">
        {found.empty ? <Found icon="folder" title="A pasta está vazia">Dá para começar do zero nela.</Found> : <>
          {found.documents.length > 0 ? <Found icon="doc" title={found.documents.join(", ")}>{found.description ? "O começo do README virou a descrição. Mude abaixo, se quiser." : "As IAs leem antes de começar."}</Found> : <Found icon="doc" title="Sem README">Diga abaixo o que é o projeto: ajuda as IAs.</Found>}
          {test ? <Found icon="code" title={test.language}>{test.first ? "Ainda não há testes. A IA cria os primeiros quando você pedir." : <>Testes com <code>{test.commands.join(" e ")}</code>. Conferem o trabalho das IAs, só depois do seu sim.</>}</Found> : <Found icon="code" title="Não reconheci a linguagem">O projeto funciona assim mesmo. Os testes você diz em “Mais opções”.</Found>}
          {found.git === "ready" && <Found icon="branch" title="Usa Git">As IAs partem do último commit.</Found>}</>}</ul></div>}
    </div>
    <div className="projetos-half projetos-side">
      <Input label="Nome" value={name} onChange={setName} max={120} /><Beside of={beside(state.projects, name, path)} />
      <Area label="O que é" value={description} onChange={setDescription} max={1500} rows={2} />
      <div className="field"><span className="feature-label">{drawn.length ? "Usar uma imagem que está na pasta?" : "Imagem"}</span><Choices found={drawn} name={name} value={image} onChange={setImage} onError={setError} /></div>
      <Allow on={allow} off={!path} onChange={setAllow} />
      <details className="feature-more"><summary>Mais opções</summary><fieldset className="projetos-pick"><legend>O que há nesta pasta</legend>{HAS.map(([kind, label]) => <label key={kind}><input type="radio" name="tem" checked={mainKind === kind} onChange={() => setMainKind(kind)} /><span>{label}</span></label>)}</fieldset><More of={more} rootPath={path} onPick={setPicking} /></details>
    </div>
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={lacks} /><button className="primary" disabled={busy || looking || !!former || lacks.some(Boolean)}>Adicionar projeto</button></footer>
  </form></Dialog>;
}

/** A project with only letters, and an image in its folder: it is shown, and the person decides. */
export function FoundFace({ project }: { project: Project }) {
  const { act, busy } = useApp(), [found, setFound] = useState<readonly FoundImage[]>(), first = useDrawn(found)[0], none = !hasImage(project.id);
  useEffect(() => { let live = true; if (none && project.rootPath) api<FolderLook>("folders/look", { path: project.rootPath }).then(f => { if (live) setFound(f.images); }, () => {}); return () => { live = false; }; }, [project.rootPath, none]);
  return none && first ? <div className="ped-line"><Mark project={project} image={first.data} /><div className="ped-told"><b>Achei esta imagem na pasta do projeto</b><small className="path">{first.path}</small></div><button type="button" className="secondary" disabled={busy} title="O Primorion guarda uma cópia pequena. Nada muda na pasta" onClick={() => void act(() => api(`projects/${project.id}/image`, { data: first.data }), "Imagem do projeto trocada.")}>Usar esta imagem</button></div> : null;
}
/** Changing the image of a project that is here: what the folder has, a file, or the letters. */
export function ImageBox({ project, onClose }: { project: Project; onClose: () => void }) {
  const { act, busy } = useApp(), id = useId(), [found, setFound] = useState<readonly FoundImage[]>(), [picked, setPicked] = useState<string | null | undefined>(undefined), [error, setError] = useState(""), drawn = useDrawn(found);
  useEffect(() => { let live = true; if (project.rootPath) api<FolderLook>("folders/look", { path: project.rootPath }).then(f => { if (live) setFound(f.images); }, () => {}); return () => { live = false; }; }, []);
  const save = () => void act(() => api(`projects/${project.id}/image`, picked ? { data: picked } : { remove: true }), picked ? "Imagem do projeto trocada." : "O projeto voltou às letras.").then(ok => { if (ok) onClose(); });
  return <Dialog title={`Imagem de ${project.name}`} onClose={onClose}><div className="stack"><div className="projetos-face"><Mark project={project} size="big" {...(picked === undefined ? {} : { image: picked })} /><p id={id}>Aparece no menu, nas listas e nos pedidos. O Primorion guarda uma cópia pequena: nada muda na pasta do projeto.</p></div>
    <Choices found={drawn} name={project.name} value={picked === undefined ? hasImage(project.id) ? "" : null : picked} onChange={v => { setPicked(v); setError(""); }} onError={setError} />{error && <p className="notice warn" role="alert">{error}</p>}
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><button type="button" className="primary" disabled={busy || picked === undefined} onClick={save}>{picked === null ? "Usar as letras" : "Usar esta imagem"}</button></footer></div></Dialog>;
}
