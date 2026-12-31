/** What the right button of the mouse opens over the board: what can be done with a step, with a line or in an empty place. Shift+F10 opens the same. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, useEffect } from "react";
import { plural } from "../../ui.tsx";
import { canSwitchOff } from "../../../../workflows/definition.ts";
import { Icon, type IconName } from "../icons.tsx";
import type { Point } from "../lines.ts";
import type { Bench } from "./bench.ts";
import { CONDITION, EXITS, freeExit, GRID, high, nameOf, W, WORKERS } from "./model.ts";
import type { Side } from "./route.ts";
import { GROUNDS, type Ground } from "./picture.ts";

export type Spot = Readonly<{ /** In the window. */ x: number; y: number; /** In the drawing. */ at: Point; /** In the board. */ bx: number; by: number; step?: string; line?: string }>;
type Item = "rule" | Readonly<{ label: string; icon?: IconName; keys?: string; run?: () => void; /** Opens in the same place, instead of these. */ page?: readonly Item[]; off?: boolean; bad?: boolean; /** Why it is off, or what it does. */ about?: string; /** One of a list where one is chosen. */ on?: boolean }>;
type Props = Readonly<{ b: Bench; spot: Spot; onClose: () => void; board: Readonly<{ picture: (how: Readonly<{ ground: Ground; only: boolean; copy: boolean }>) => void; fit: () => void; tidy: () => void; full: () => void; isFull: boolean; gridOn: boolean; grid: () => void }> }>;

function itemsOf({ b, spot, board }: Props): readonly [string, readonly Item[]] {
  const image = (only: boolean): Item[] => [{ label: only ? "Copiar a seleção como PNG" : "Copiar como PNG", icon: "copy", page: GROUNDS.map(([ground, label]) => ({ label, run: () => board.picture({ ground, only, copy: true }) })) }, { label: only ? "Exportar a seleção como PNG" : "Exportar como PNG", icon: "download", page: GROUNDS.map(([ground, label]) => ({ label, run: () => board.picture({ ground, only, copy: false }) })) }];
  const n = spot.step ? b.nodes.find(x => x.id === spot.step) : undefined, l = spot.line ? b.lines.find(x => x.key === spot.line) : undefined, near = { x: spot.bx, y: spot.by };
  if (n && b.sel.size > 1 && b.sel.has(n.id)) return [`${b.sel.size} etapas`, [{ label: "Duplicar", icon: "copy", keys: "Ctrl+D", run: () => b.repeat(b.sel) }, { label: "Copiar", keys: "Ctrl+C", run: () => b.copy(b.sel) }, { label: "Recortar", keys: "Ctrl+X", run: () => { b.copy(b.sel); b.remove(b.sel); } }, ...image(true), "rule", { label: `Remover as ${b.sel.size} etapas`, icon: "trash", keys: "Delete", bad: true, run: () => b.remove(b.sel) }]];
  if (n) {
    const me = new Set([n.id]), exits = EXITS[n.kind].length > 0;
    return [nameOf(n), [{ label: "Abrir", icon: "details", keys: "Enter", run: () => b.pick(n.id, "open") }, ...(exits ? [{ label: "Colocar a próxima etapa", icon: "plus" as const, keys: "Alt+→", run: () => b.ask({ from: n.id, at: [n.x + W + 3 * GRID, n.y + high(n) / 2], ...near }) }] : []),
      ...(WORKERS.includes(n.kind) ? [{ label: "Trocar quem faz", icon: "people" as const, page: b.state.agents.map(a => ({ label: a.body.name, on: a.id === n.agentId, run: () => b.setNode(n.id, { agentId: a.id }) })) }] : []),
      { label: b.draft.start === n.id ? "O fluxo começa aqui" : "Começar por aqui", icon: "play", off: b.draft.start === n.id, run: () => b.change(w => ({ ...w, start: n.id })) }, "rule", { label: "Duplicar", icon: "copy", keys: "Ctrl+D", run: () => b.repeat(me) }, { label: "Copiar", keys: "Ctrl+C", run: () => b.copy(me) }, { label: "Recortar", keys: "Ctrl+X", run: () => { b.copy(me); b.remove(me); } }, "rule",
      ...(canSwitchOff(n) ? [{ label: n.off ? "Ligar de novo" : "Desligar: passa direto", icon: "off" as const, run: () => b.setNode(n.id, { off: !n.off }) }] : []), { label: "Remover", icon: "trash", keys: "Delete", bad: true, run: () => b.remove(me) }]];
  }
  if (l) {
    const from = b.nodes.find(x => x.id === l.from)!, to = b.nodes.find(x => x.id === l.to)!, back = freeExit(to, b.lines.filter(x => x.key !== l.key)), hand = b.hands.get(l.key), { out: _o, bends: _b, ...rest } = hand ?? {}, { in: _i, bends: _c, ...restIn } = hand ?? {};
    const sides = (now: Side | undefined, set: (to: Side | undefined) => void): Item[] => [{ label: "Automático", on: !now, run: () => set(undefined) }, ...([["r", "Direita"], ["b", "Baixo"], ["l", "Esquerda"], ["t", "Cima"]] as const).map(([side, label]) => ({ label, on: now === side, run: () => set(side) }))];
    return [`${nameOf(from)} → ${nameOf(to)}`, [{ label: "Abrir", icon: "details", keys: "Enter", run: () => b.pickLine(l.key, true) }, { label: "Colocar etapa no meio", icon: "plus", run: () => b.ask({ from: l.from, on: l.on, at: spot.at, ...near }) },
      { label: "Quando segue", icon: "flow", page: EXITS[from.kind].map(on => ({ label: CONDITION[on], on: on === l.on, run: () => { if (on !== l.on) b.when(l.key, on); } })) },
      ...(l.limit ? [{ label: `Limite: ${plural(l.limit.times, "vez", "vezes")}`, icon: "loop" as const, page: [1, 2, 3, 4, 5].map(times => ({ label: plural(times, "vez", "vezes"), on: times === l.limit!.times, run: () => b.limit(l.key, { times }) })) }] : []),
      // Where the line passes is of the drawing only: the work goes the same way.
      { label: "Sair por", icon: "right", page: sides(hand?.out, out => b.setHand(l.key, out ? { ...rest, out } : rest, out ? "A linha agora sai por esse lado." : "A linha escolhe sozinha por onde sai.")) }, { label: "Chegar por", icon: "left", page: sides(hand?.in, into => b.setHand(l.key, into ? { ...restIn, in: into } : restIn, into ? "A linha agora chega por esse lado." : "A linha escolhe sozinha por onde chega.")) },
      { label: "Voltar ao automático", icon: "loop", off: !hand, about: hand ? "Desfaz o que você arrumou nesta linha: o caminho, os lados e o lugar da etiqueta" : "Esta linha já se arruma sozinha", run: () => b.setHand(l.key, null, "A linha voltou a se arrumar sozinha.") }, "rule",
      { label: "Inverter o sentido", icon: "undo", off: !back, about: back ? "A linha passa a ir para o outro lado" : `“${nameOf(to)}” não tem saída livre`, run: () => b.turn(l.key) }, "rule", { label: "Tirar a ligação", icon: "trash", keys: "Delete", bad: true, run: () => b.cut(l.key) }]];
  }
  return ["Board", [{ label: "Colocar etapa aqui", icon: "plus", run: () => b.ask({ from: "", at: spot.at, ...near }) }, { label: "Colar aqui", icon: "copy", keys: "Ctrl+V", off: !b.canPaste, run: () => b.paste(spot.at) }, { label: "Selecionar tudo", keys: "Ctrl+A", off: !b.nodes.length, run: () => b.pickAll(new Set(b.nodes.map(x => x.id))) }, "rule",
    { label: "Alinhar tudo à grade", icon: "icons", off: !b.nodes.length, run: board.tidy }, { label: "Grudar na grade ao arrastar", on: board.gridOn, run: board.grid }, "rule", ...(b.nodes.length ? image(false) : []), "rule", { label: "Recentralizar", icon: "center", keys: "1", off: !b.nodes.length, run: board.fit }, { label: board.isFull ? "Sair da tela cheia" : "Tela cheia", icon: board.isFull ? "shrink" : "expand", keys: "F", run: board.full }]];
}
export function BoardMenu(props: Props) {
  const { spot, onClose } = props, [page, setPage] = useState<Readonly<{ title: string; items: readonly Item[] }> | null>(null), box = useRef<HTMLDivElement>(null), [at, setAt] = useState<Readonly<{ left: number; top: number }>>({ left: spot.x, top: spot.y });
  const [title, first] = itemsOf(props), items = page?.items ?? first;
  // It never goes out of the window: near an edge it opens to the other side.
  useLayoutEffect(() => { const { offsetWidth: w, offsetHeight: h } = box.current!; setAt({ left: Math.max(6, spot.x + w > innerWidth - 6 ? spot.x - w : spot.x), top: Math.max(48, Math.min(spot.y, innerHeight - h - 6)) }); box.current!.querySelector<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])")?.focus({ preventScroll: true }); }, [page, spot]);
  useEffect(() => { const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); }; addEventListener("pointerdown", out, { capture: true }); addEventListener("wheel", out, { capture: true }); addEventListener("blur", onClose); addEventListener("resize", onClose); return () => { removeEventListener("pointerdown", out, { capture: true }); removeEventListener("wheel", out, { capture: true }); removeEventListener("blur", onClose); removeEventListener("resize", onClose); }; }, []);
  const back = () => setPage(null), choose = (i: Exclude<Item, "rule">) => { if (i.off) return; if (i.page) return setPage({ title: i.label, items: i.page }); onClose(); i.run?.(); };
  const keys = (e: KeyboardEvent) => {
    const all = [...box.current!.querySelectorAll<HTMLElement>("button")], now = all.indexOf(document.activeElement as HTMLElement), go = (n: number) => all[(n + all.length) % all.length]?.focus(); let used = true;
    if (e.key === "ArrowDown") go(now + 1); else if (e.key === "ArrowUp") go(now - 1); else if (e.key === "Home") go(0); else if (e.key === "End") go(-1); else if (e.key === "Tab") onClose(); else if (e.key === "Escape" || e.key === "ArrowLeft") { if (page) back(); else if (e.key === "Escape") onClose(); } else if (e.key === "ArrowRight" && (document.activeElement as HTMLElement).getAttribute("aria-haspopup")) (document.activeElement as HTMLElement).click();
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey) { const next = [...all.slice(now + 1), ...all].find(x => x.innerText.trim().toLowerCase().startsWith(e.key.toLowerCase())); next?.focus(); } else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }
  };
  return <div ref={box} className="fb-context fb-float" role="menu" aria-label={page?.title ?? title} style={at} onKeyDown={keys} onContextMenu={e => e.preventDefault()}>
    {page ? <button className="fb-back" role="menuitem" onClick={back}><Icon name="left" /><b>{page.title}</b></button> : <small className="fb-of">{title}</small>}
    {items.map((i, n) => i === "rule" ? <hr key={n} /> : <button key={i.label} role={i.on === undefined ? "menuitem" : page ? "menuitemradio" : "menuitemcheckbox"} aria-checked={i.on} aria-disabled={i.off || undefined} title={i.about} aria-haspopup={i.page ? "menu" : undefined} className={i.bad ? "t-bad" : ""} onClick={() => choose(i)}><i>{i.on ? <Icon name="check" /> : i.icon && <Icon name={i.icon} />}</i><span>{i.label}</span>{i.page ? <Icon name="right" /> : i.keys && <kbd>{i.keys}</kbd>}</button>)}</div>;
}
