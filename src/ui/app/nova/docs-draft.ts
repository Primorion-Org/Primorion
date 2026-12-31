/** What was written in a document and not saved stays in this computer, so leaving never loses it. */
export type At = Readonly<{ part: string; path: string }>;
export type Draft = Readonly<{ text: string; version: string; at: number }>;
export const sameAt = (a: At | null, b: At | null) => a?.part === b?.part && a?.path === b?.path;
export const nameOf = (path: string) => path.split("/").at(-1)!, folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
export const hour = (at: number) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const draftKey = (project: string, at: At) => `primorion-doc-${project}-${at.part}:${at.path}`;
export function readDraft(project: string, at: At): Draft | null {
  try { const v = JSON.parse(localStorage.getItem(draftKey(project, at)) ?? "null"); return typeof v?.text === "string" && typeof v.version === "string" ? { text: v.text, version: v.version, at: Number(v.at) || 0 } : null; } catch { return null; }
}
/** False when there is no room for it. */
export function keepDraft(project: string, at: At, draft: Draft | null): boolean {
  try { if (draft) localStorage.setItem(draftKey(project, at), JSON.stringify(draft)); else localStorage.removeItem(draftKey(project, at)); return true; } catch { return false; }
}
export function draftsOf(project: string): At[] {
  try { const start = `primorion-doc-${project}-`; return Object.keys(localStorage).filter(k => k.startsWith(start)).map(k => { const [part, ...path] = k.slice(start.length).split(":"); return { part: part!, path: path.join(":") }; }); } catch { return []; }
}
/** How the person sees the document while writing. The last one chosen stays for the next documents, apart for the ones that are not Markdown. */
export type Look = "page" | "write" | "read" | "both";
const lookKey = (md: boolean) => `primorion-doc-modo${md ? "" : "-texto"}`;
export function readLook(md: boolean): Look { let kept: string | null = null; try { kept = localStorage.getItem(lookKey(md)); } catch { /* the first one */ } return (["page", "write", "read", "both"] as const).find(k => k === kept && (md || k === "write" || k === "read")) ?? (md ? "page" : "write"); }
export function keepLook(md: boolean, look: Look): void { try { localStorage.setItem(lookKey(md), look); } catch { /* only for now */ } }
/** The file is looked at when the person comes back to the window or uses it, at most once in a few seconds. With the screen still, nothing runs. */
export function whenUsed(look: () => void, wait = 4000): () => void {
  let last = Date.now();
  const turn = (e: Event) => { if (document.hidden || e.type !== "focus" && Date.now() - last < wait) return; last = Date.now(); look(); }, events = ["focus", "pointerdown", "pointermove", "keydown", "wheel"] as const;
  for (const e of events) addEventListener(e, turn, { passive: true });
  return () => { for (const e of events) removeEventListener(e, turn); };
}
