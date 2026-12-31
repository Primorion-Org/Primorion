/** What the menu has, and whether it is open. To change the order, the titles or the items, change only the lists of this file. */
import { useSyncExternalStore } from "react";
import { api } from "../api.ts";
import type { IconName } from "./icons.tsx";

export type Item = Readonly<{ /** The address, without `#/`. */ to: string; icon: IconName; label: string; /** The list that opens under it. */ under?: "projects" | "library"; /** The number at the right. */ counts?: "waiting" | "errors" }>;
export type Group = Readonly<{ title?: string; items: readonly Item[] }>;
const HOME: Item = { to: "", icon: "home", label: "Início" };
const PANEL: Item = { to: "painel", icon: "panel", label: "Painel" };
const PROJECTS: Item = { to: "projetos", icon: "folder", label: "Projetos", under: "projects" };
const RUNS: Item = { to: "execucoes", icon: "play", label: "Pedidos", counts: "waiting" };
const ERRORS: Item = { to: "erros", icon: "alert", label: "Erros e aprendizado", counts: "errors" };
const STUDIO: Item = { to: "workflows", icon: "studio", label: "Estúdio" };
const LIBRARY: Item = { to: "fluxos", icon: "layers", label: "Biblioteca", under: "library" };

/** Chosen by the owner on 28 and 29/12/2026: the Estúdio is where one draws, the Biblioteca is what one has, and the Loja is what can be installed. The Loja is not here: it is by itself at the end of the list, after a line. */
export const MENU: readonly Group[] = [
  { items: [HOME, PANEL] },
  { title: "Trabalho", items: [PROJECTS, RUNS, ERRORS] },
  { title: "Criar", items: [STUDIO, LIBRARY] },
];
/** The parts of the Biblioteca, under its name. “Meus itens” is only in its tabs: the menu has to show whole in 768 px. */
export const PARTS: readonly Item[] = [
  { to: "fluxos", icon: "flow", label: "Fluxos" },
  { to: "agentes", icon: "people", label: "Agentes" },
  { to: "skills", icon: "book", label: "Skills" },
  { to: "mcps", icon: "box", label: "MCPs" },
];

/** Open, only the drawings, or open over the screen: in a narrow window it always begins with only the drawings. The choice belongs to this window. */
export type Size = "open" | "small" | "over";
const PLACE = "primorion-menu", narrow = matchMedia("(max-width: 1099px)"), wakes = new Set<() => void>();
let kept = (() => { try { return localStorage.getItem(PLACE) === "recolhido"; } catch { return false; } })(), over = false;
const size = (): Size => narrow.matches ? over ? "over" : "small" : kept ? "small" : "open";
/** Painted before the first screen, so nothing jumps. */
function paint(): void {
  const { dataset } = document.documentElement, now = size();
  if (now === "open") delete dataset.menu; else dataset.menu = now === "over" ? "por-cima" : "recolhido";
}
const tell = () => { paint(); for (const wake of wakes) wake(); };
paint(); narrow.addEventListener("change", () => { over = false; tell(); });
export const useMenu = () => useSyncExternalStore(wake => { wakes.add(wake); return () => { wakes.delete(wake); }; }, size);
export function foldMenu(): void {
  if (narrow.matches) over = !over;
  else { kept = !kept; try { localStorage.setItem(PLACE, kept ? "recolhido" : "aberto"); } catch { /* it holds until the page closes */ } void api("settings", { menu: kept ? "small" : "open" }).catch(() => {}); }
  tell();
}
/** What was chosen before, kept with the program: it also holds when the window forgets. The first time, what this window had is kept. */
export function keepMenu(saved: string | undefined): void {
  if (!saved) { if (kept) void api("settings", { menu: "small" }).catch(() => {}); return; }
  if ((saved === "small") === kept) return;
  kept = saved === "small"; try { localStorage.setItem(PLACE, kept ? "recolhido" : "aberto"); } catch { /* it holds until the page closes */ } tell();
}
/** Whoever chose something, or clicked outside, does not need it over the screen anymore. */
export function leaveMenu(): void { if (over) { over = false; tell(); } }
