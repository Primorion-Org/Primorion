/** What the person wrote and did not send. It stays in this computer until the request is made, so closing a box never loses it. */
import type { Choice } from "./suggest.tsx";
export type Draft = Readonly<{ /** The text that opened the box. Another one begins another draft. */ from: string; objective: string; own: string; picked: readonly Choice[]; name: string | null }>;
const place = (key: string) => `primorion-rascunho-${key}`;
const text = (v: unknown) => typeof v === "string" ? v : "";
export function readDraft(key: string): Draft | null {
  try {
    const v = JSON.parse(localStorage.getItem(place(key)) ?? "null");
    return v && typeof v === "object" ? { from: text(v.from), objective: text(v.objective), own: text(v.own), name: typeof v.name === "string" ? v.name : null, picked: Array.isArray(v.picked) ? v.picked.filter((p: any) => typeof p?.text === "string").map((p: any) => ({ text: p.text, on: p.on === true })) : [] } : null;
  } catch { return null; }
}
export function keepDraft(key: string, draft: Draft | null): void { try { if (draft) localStorage.setItem(place(key), JSON.stringify(draft)); else localStorage.removeItem(place(key)); } catch { /* without room it only lasts while the box is open */ } }
/** The sentence of the Início and of the project, the same way. */
export const readWish = (key: string): string => { try { return localStorage.getItem(place(`pedido-${key}`)) ?? ""; } catch { return ""; } };
export const keepWish = (key: string, wish: string): void => { try { if (wish.trim()) localStorage.setItem(place(`pedido-${key}`), wish); else localStorage.removeItem(place(`pedido-${key}`)); } catch { /* the same */ } };
