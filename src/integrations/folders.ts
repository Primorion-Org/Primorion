/** What the screen that chooses a folder shows: the usual places, what is inside a folder, and a new one. */
import { mkdirSync, statSync } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { listFolders, ProjectPathError, resolveFolder } from "../context/project-reader.ts";

export type Place = Readonly<{ name: string; path: string; kind: "home" | "desktop" | "documents" | "downloads" | "disk" }>;
const isFolder = (at: string) => { try { return statSync(at).isDirectory(); } catch { return false; } };

/** A disk of the network that is off can take many seconds to answer: it is left out. */
const answers = (at: string) => Promise.race([access(at).then(() => true, () => false), new Promise<boolean>(done => setTimeout(done, 600, false).unref())]);

export async function places(home = homedir(), platform = process.platform): Promise<Place[]> {
  // OneDrive moves these folders into its own, and the names follow the language of Linux.
  const bases = [path.join(home, "OneDrive"), home];
  const first = (...names: string[]) => bases.flatMap(b => names.map(n => path.join(b, n))).find(isFolder);
  const usual = [
    ["Área de Trabalho", "desktop", first("Desktop", "Área de Trabalho")], ["Documentos", "documents", first("Documents", "Documentos")],
    ["Downloads", "downloads", first("Downloads")], ["Pasta pessoal", "home", isFolder(home) ? home : undefined],
  ] as const;
  const letters = platform === "win32" ? [..."CDEFGHIJKLMNOPQRSTUVWXYZ"].map(l => `${l}:\\`) : ["/"];
  const disks = (await Promise.all(letters.map(async at => await answers(at) ? at : ""))).filter(Boolean);
  return [...usual.flatMap(([name, kind, at]) => at ? [{ name, kind, path: at }] : []), ...disks.map(at => ({ name: at === "/" ? "Computador" : `Disco ${at.slice(0, 2)}`, kind: "disk" as const, path: at }))];
}

/** `whole` is the root of a disk: it can be looked at, not chosen. */
export function lookInside(input: string) {
  const root = resolveFolder(input), parent = path.dirname(root), whole = parent === root;
  return { path: root, parent, whole, folders: listFolders(root, 1000).map(name => ({ name, path: path.join(root, name) })) };
}

export function createFolder(inside: string, typed: string): string {
  const name = typed.trim(), root = resolveFolder(inside);
  if (!name || /[\\/:*?"<>|\u0000-\u001f]/.test(name) || /[. ]$/.test(name) || name.startsWith(".") || /^(con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³]) *(\..*)?$/i.test(name)) throw new ProjectPathError('Escolha outro nome. Não use \\ / : * ? " < > | nem ponto no começo ou no fim.');
  const at = path.join(root, name);
  try { mkdirSync(at); } catch (e) {
    throw new ProjectPathError((e as NodeJS.ErrnoException).code === "EEXIST" ? "Já existe algo com esse nome nesta pasta." : "O computador não deixou criar uma pasta aqui. Tente em outro lugar, como Documentos.");
  }
  return at;
}
