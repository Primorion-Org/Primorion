/** Choosing a folder: usual places at the side, the way to where the person is on top, and one clear choice below. */
import { useEffect, useRef, useState } from "react";
import { api, type Folder, type Place } from "../api.ts";
import { Dialog, useApp } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import "./folder.css";

const ICONS: Record<Place["kind"], IconName> = { home: "home", desktop: "panel", documents: "book", downloads: "download", disk: "data" };
const windows = (path: string) => /^[A-Za-z]:|^\\\\/.test(path);
const nameOf = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
/** Every folder from the disk to here, each one with its own path. */
export function wayTo(path: string): readonly Readonly<{ name: string; path: string }>[] {
  const win = windows(path), net = path.startsWith("\\\\"), parts = path.split(/[\\/]/).filter(Boolean);
  // A shared folder of the network starts at computer and share together.
  if (net) parts.splice(0, 2, `\\\\${parts[0]}\\${parts[1] ?? ""}`);
  if (!win) return [{ name: "Computador", path: "/" }, ...parts.map((name, i) => ({ name, path: `/${parts.slice(0, i + 1).join("/")}` }))];
  return parts.map((name, i) => ({ name: i || net ? name : `Disco ${name}`, path: i ? parts.slice(0, i + 1).join("\\") : `${name}\\` }));
}

export function FolderPicker({ start, onClose, onPick }: { start: string; onClose: () => void; onPick: (path: string) => void }) {
  const { state } = useApp();
  const [places, setPlaces] = useState<readonly Place[]>([]), [folder, setFolder] = useState<Folder | null>(null), [error, setError] = useState("");
  const [search, setSearch] = useState(""), [typing, setTyping] = useState<string | null>(null), [naming, setNaming] = useState<string | null>(null);
  // The window belongs to the computer, so the answer only comes when the person closes it.
  const [waiting, setWaiting] = useState(false);
  const last = useRef(0), list = useRef<HTMLDivElement>(null);
  const open = async (path: string) => {
    const turn = ++last.current; setError("");
    try {
      const found = await api<Folder>("folders", { path });
      // Two quick clicks: only the last one counts.
      if (turn !== last.current) return true;
      setFolder(found); setSearch(""); setTyping(null); setNaming(null); if (list.current) list.current.scrollTop = 0;
      return true;
    } catch (e) { if (turn === last.current) setError((e as Error).message); return false; }
  };
  const root = state.settings.projectsRoot ?? "";
  useEffect(() => {
    void (async () => {
      const found = await api<Place[]>("folders/places").catch(() => []); setPlaces(found);
      const first = found.find(p => p.kind === "documents") ?? found[0];
      if (start && await open(start)) return;
      if (first && await open(first.path) && start) setError("A pasta de antes não foi encontrada. Escolha outra.");
    })();
  }, []);
  const native = () => { setError(""); setWaiting(true); api<{ path: string | null }>("folders/choose", { path: folder?.path ?? "" }).then(r => { setWaiting(false); if (r.path) onPick(r.path); }, e => { setWaiting(false); setError(e.message); }); };
  const create = async () => { try { const made = await api<{ path: string }>("folders/create", { path: folder!.path, name: naming }); await open(made.path); } catch (e) { setError((e as Error).message); } };
  const same = (a: string, b: string) => windows(a) ? a.toLowerCase() === b.toLowerCase() : a === b;
  const shown = folder?.folders.filter(f => f.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"))) ?? [];
  const side = [...(root ? [{ name: "Meus projetos", path: root, icon: "folder" as IconName }] : []), ...places.map(p => ({ ...p, icon: ICONS[p.kind] }))];
  return <Dialog title="Escolher pasta" onClose={onClose} wide><div className="folder-pick">
    <nav aria-label="Lugares">{side.map(p => <button type="button" key={p.name} aria-current={folder && same(folder.path, p.path) ? "true" : undefined} onClick={() => void open(p.path)}><Icon name={p.icon} />{p.name}</button>)}
      <button type="button" className="native" disabled={waiting} onClick={native}><Icon name="leave" />{waiting ? "Escolha na janela que abriu…" : "Abrir a janela do computador"}</button></nav>
    <section>
      {typing === null ? <div className="way-bar"><ol aria-label="Onde você está">{folder && wayTo(folder.path).map((s, i, all) => <li key={s.path}>{i < all.length - 1 ? <button type="button" onClick={() => void open(s.path)}>{s.name}</button> : <b aria-current="page">{s.name}</b>}</li>)}</ol>
          <button type="button" className="link" onClick={() => setTyping(folder?.path ?? start)}>Colar um caminho</button></div>
        : <form className="way-bar" onSubmit={e => { e.preventDefault(); void open(typing.trim().replace(/^"(.*)"$/, "$1")); }}><input aria-label="Caminho da pasta" autoFocus onFocus={e => e.target.select()} value={typing} maxLength={500} placeholder="C:\Projetos\Minha loja" onChange={e => setTyping(e.target.value)} />
          <button className="secondary" disabled={!typing.trim()}>Ir</button><button type="button" className="ghost" onClick={() => { setTyping(null); setError(""); }}>Cancelar</button></form>}
      <div className="tools"><button type="button" className="secondary" disabled={!folder || folder.whole} onClick={() => void open(folder!.parent)}><Icon name="back" />Voltar uma pasta</button>
        <input type="search" aria-label="Buscar nesta pasta" placeholder="Buscar nesta pasta" value={search} onChange={e => setSearch(e.target.value)} />
        <button type="button" className="secondary" disabled={!folder} onClick={() => setNaming("")}><Icon name="plus" />Nova pasta</button></div>
      {naming !== null && <form className="way-bar" onSubmit={e => { e.preventDefault(); void create(); }}><input aria-label="Nome da pasta nova" autoFocus value={naming} maxLength={120} placeholder="Nome da pasta nova" onChange={e => setNaming(e.target.value)} />
        <button className="secondary" disabled={!naming.trim()}>Criar</button><button type="button" className="ghost" onClick={() => { setNaming(null); setError(""); }}>Cancelar</button></form>}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="inside" ref={list}>{shown.map(f => { const known = state.projects.find(p => p.rootPath && same(p.rootPath, f.path)); return <button type="button" key={f.path} title={f.name} onClick={() => void open(f.path)}><Icon name="folder" /><span>{f.name}</span>{known && <small>Já é um projeto</small>}<Icon name="right" /></button>; })}
        {folder && !shown.length && <p>{search.trim() ? "Nenhuma pasta com esse nome aqui." : "Não há outras pastas aqui dentro."}</p>}</div>
    </section>
    <footer><Icon name="folder" /><p>{!folder ? "Escolha um lugar para começar." : folder.whole ? <>Entre em uma pasta para escolher.<small>O disco inteiro não pode ser um projeto.</small></> : <><b>{nameOf(folder.path)}</b><small title={folder.path}>{folder.path}</small></>}</p>
      <button type="button" className="ghost" onClick={onClose}>Cancelar</button><button type="button" className="primary" disabled={!folder || folder.whole} onClick={() => onPick(folder!.path)}>Usar esta pasta</button></footer>
  </div></Dialog>;
}
