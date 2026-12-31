/** The “?” of the editor: what each mark of a Markdown document turns into. It opens with the mouse over it, with the keyboard or with a click. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons.tsx";
import "./docs-marks.css";

const MARKS: readonly (readonly [write: string, looks: ReactNode, said: string])[] = [
  ["# Título", <b className="doced-m-big">Título</b>, "Quanto mais #, menor o título"], ["**texto**", <b>texto</b>, "Negrito"], ["*texto*", <em>texto</em>, "Itálico"],
  ["- item", <span>• item</span>, "Traço e espaço: lista"], ["1. item", <span>1. item</span>, "Lista com números"],
  ["- [ ] tarefa", <span><i className="doced-m-box" /> tarefa</span>, "Tarefa por fazer"], ["- [x] tarefa", <span><i className="doced-m-box doced-m-done">✓</i> tarefa</span>, "Tarefa feita"],
  ["> aviso", <span className="doced-m-quote">aviso</span>, "Citação"], ["[site](https://…)", <u>site</u>, "Link"], ["`npm start`", <code>npm start</code>, "Código na linha"], ["~~velho~~", <s>velho</s>, "Riscado"],
  ["```sql\nselect 1\n```", <code>select 1</code>, "Caixa de código, com as cores da linguagem"], ["---", <hr />, "Linha que separa"], ["| A | B |\n|---|---|\n| 1 | 2 |", <table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>, "Tabela"],
];
export function MarkHelp() {
  const [open, setOpen] = useState(false), [kept, setKept] = useState(false), box = useRef<HTMLSpanElement>(null), on = open || kept;
  useEffect(() => {
    if (!on) return;
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setKept(false); } }, key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); setKept(false); } };
    addEventListener("pointerdown", out); addEventListener("keydown", key, true); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key, true); };
  }, [on]);
  return <span className="doced-marks" ref={box} onPointerEnter={e => { if (e.pointerType === "mouse") setOpen(true); }} onPointerLeave={() => setOpen(false)}>
    <button type="button" className="doced-tool" aria-label="Como escrever: o que cada marca faz" aria-expanded={on} onClick={() => setKept(!kept)}><Icon name="help" /></button>
    {on && <span className="doced-m-panel" role="group" aria-label="O que cada marca faz"><b>Você escreve</b><b>Aparece assim</b><b /> {MARKS.map(([write, looks, said]) => <span key={write} className="doced-m-row"><code>{write}</code><span>{looks}</span><small>{said}</small></span>)}</span>}</span>;
}
