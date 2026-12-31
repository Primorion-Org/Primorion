/** The bar that floats at the bottom of the drawing, in the middle: the tool in the hand, what is added, what is undone, how near the drawing is, and the picture of it. Each thing is only here. */
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { GROUNDS, type Ground } from "./picture.ts";

export type Tool = "select" | "hand";
export type Picture = Readonly<{ ground: Ground; only: boolean; copy: boolean }>;
type Props = Readonly<{ tool: Tool; onTool: (to: Tool) => void; add: () => void; link: (() => void) | null; undo: readonly [string, (() => void) | null]; redo: readonly [string, (() => void) | null]; tidy: (() => void) | null; zoom: (by: number) => void; percent: React.RefObject<HTMLOutputElement | null>; z: number; fit: () => void; chosen: number; empty: boolean; picture: (how: Picture) => void }>;
const Draw = ({ d }: { d: string }) => <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ARROW = "M5 3l14 8-6 2-2 6z", HAND = "M8 11V5.500a1.500 1.500 0 013 0V10m0-5.500a1.500 1.500 0 013 0V10m0-3.500a1.500 1.500 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.700L5 14.500a1.500 1.500 0 012.500-1.600L8 13.500";

export function Dock(p: Props) {
  const [open, setOpen] = useState(false), [ground, setGround] = useState<Ground>("light"), [only, setOnly] = useState(false), box = useRef<HTMLDivElement>(null), part = p.chosen > 0 && only;
  useEffect(() => { if (!open) return; const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); box.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus(); } }; addEventListener("pointerdown", out, { capture: true }); addEventListener("keydown", key, { capture: true }); return () => { removeEventListener("pointerdown", out, { capture: true }); removeEventListener("keydown", key, { capture: true }); }; }, [open]);
  const send = (copy: boolean) => { setOpen(false); p.picture({ ground, only: part, copy }); };
  return <div className="brd-dock fb-float" role="toolbar" aria-label="Ferramentas do board" onPointerDown={e => e.stopPropagation()}>
    <button className="fb-b" aria-pressed={p.tool === "select"} aria-label="Selecionar" aria-keyshortcuts="V" title="Selecionar (V): clique em uma etapa, ou arraste no vazio para marcar várias. Com Shift ou Ctrl, uma por vez." onClick={() => p.onTool("select")}><Draw d={ARROW} /></button>
    <button className="fb-b" aria-pressed={p.tool === "hand"} aria-label="Mover o quadro" aria-keyshortcuts="H" title="Mover o quadro (H): arraste em qualquer lugar. Segurar a barra de espaço faz o mesmo." onClick={() => p.onTool("hand")}><Draw d={HAND} /></button><i className="fb-sep" />
    <button className="fb-b" aria-label="Adicionar etapa" aria-keyshortcuts="N" title="Adicionar etapa (N): escolha qual, e ela entra no meio do quadro" onClick={p.add}><Icon name="plus" /></button>
    <button className="fb-b" aria-label="Ligar à próxima etapa" aria-keyshortcuts="L" disabled={!p.link} title={p.link ? "Ligar (L): escolha o que vem depois da etapa selecionada" : "Ligar (L): selecione antes uma etapa que ainda tenha saída"} onClick={() => p.link?.()}><Icon name="flow" /></button><i className="fb-sep" />
    <button className="fb-b" aria-label="Desfazer" disabled={!p.undo[1]} title={p.undo[0]} onClick={() => p.undo[1]?.()}><Icon name="undo" /></button><button className="fb-b" aria-label="Refazer" disabled={!p.redo[1]} title={p.redo[0]} onClick={() => p.redo[1]?.()}><Icon name="redo" /></button>
    <button className="fb-b brd-more" aria-label="Organizar" disabled={!p.tidy} title="Organizar: leva todas as etapas para a grade, de uma vez. Dá para desfazer." onClick={() => p.tidy?.()}><Icon name="icons" /></button><i className="fb-sep brd-more" />
    <span className="fb-zoom" role="group" aria-label="Tamanho do desenho"><button className="fb-b" aria-label="Diminuir" title="Diminuir (tecla -, ou Ctrl e a roda do mouse)" onClick={() => p.zoom(1 / 1.15)}><Icon name="minus" /></button><output ref={p.percent} aria-live="polite">{`${Math.round(p.z * 100)}%`}</output><button className="fb-b" aria-label="Aumentar" title="Aumentar (tecla +, ou Ctrl e a roda do mouse)" onClick={() => p.zoom(1.15)}><Icon name="plus" /></button></span>
    <button className="fb-b" aria-label="Recentralizar" aria-keyshortcuts="1" disabled={p.empty} title="Recentralizar (1): traz o fluxo inteiro para o meio da janela" onClick={p.fit}><Icon name="center" /></button><i className="fb-sep" />
    <div className="brd-out" ref={box}><button className="fb-b" aria-label="Exportar como imagem" aria-expanded={open} aria-haspopup="dialog" disabled={p.empty} title="Exportar ou copiar o fluxo como imagem PNG" onClick={() => setOpen(!open)}><Icon name="download" /></button>
      {open && <div className="brd-pop" role="dialog" aria-label="Exportar como imagem"><b>Imagem do fluxo (PNG)</b>
        <span className="seg" role="group" aria-label="O que vai na imagem"><button aria-pressed={!part} onClick={() => setOnly(false)}>Tudo</button><button aria-pressed={part} disabled={!p.chosen} title={p.chosen ? undefined : "Selecione antes as etapas que quer na imagem"} onClick={() => setOnly(true)}>Só o selecionado</button></span>
        <span className="seg" role="group" aria-label="Fundo">{GROUNDS.map(([id, name]) => <button key={id} aria-pressed={ground === id} onClick={() => setGround(id)}>{name}</button>)}</span>
        <span className="row"><button className="secondary" onClick={() => send(true)}><Icon name="copy" />Copiar</button><button className="primary" data-first onClick={() => send(false)}><Icon name="download" />Salvar arquivo</button></span></div>}</div></div>;
}
