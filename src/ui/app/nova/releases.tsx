import { Skeleton } from "./motion.tsx";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Badge, Dialog, Head, Markdown, useApp } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";

type Release = Readonly<{ version: string; date: string; /** Only the versions that have one. */ title: string; groups: readonly Readonly<{ name: string; items: readonly string[] }>[] }>;
/** What each filter shows, in whole words: "Mudou 11" did not say eleven of what. */
const FILTER: Record<string, string> = { Novo: "O que é novo", Mudou: "O que mudou", Corrigido: "O que foi corrigido", Saiu: "O que saiu" };
const TONE: Record<string, string> = { Adicionado: "new", Alterado: "changed", Corrigido: "fixed", Removido: "fixed" }, SAID: Record<string, string> = { Adicionado: "Novo", Alterado: "Mudou", Corrigido: "Corrigido", Removido: "Saiu" };
/** docs/CHANGELOG.md is the only source: versions, then groups in bold, then one item per line. */
export function releases(markdown: string): readonly Release[] {
  return markdown.replaceAll("\r\n", "\n").split(/^## /m).slice(1).map(part => {
    const [, version = "", date = "", title = ""] = /^(\S+)\s*\(?([^)\n]*)\)?(?::[ ]*(.+))?/.exec(part) ?? [];
    const groups = part.slice(part.indexOf("\n")).split(/^\*\*(.+?)\*\*\s*$/m), loose = groups[0]!.split("\n").filter(l => l.startsWith("- ")).map(l => l.slice(2));
    const named = Array.from({ length: (groups.length - 1) / 2 }, (_, i) => ({ name: groups[i * 2 + 1]!, items: groups[i * 2 + 2]!.split("\n").filter(l => l.startsWith("- ")).map(l => l.slice(2)) }));
    return { version, date, title: title.trim(), groups: [...(loose.length ? [{ name: "Alterado", items: loose }] : []), ...named] };
  });
}
/** A build for tests has the number of the last published version, and its news are in "Próxima" until the publication. */
/** A test of a number comes before the number itself. Going back to a smaller one is not news. */
export const isLater = (a: string, b: string) => { const parts = (v: string) => { const m = /^(\d+)\.(\d+)\.(\d+)(?:-teste\.(\d+))?$/.exec(v); return m ? [m[1], m[2], m[3], m[4] ?? 1e9].map(Number) : [0]; }, [x, y] = [parts(a), parts(b)], at = x.findIndex((n, i) => n !== (y[i] ?? 0)); return at >= 0 && x[at]! > (y[at] ?? 0); };
export const versionName = (version = "") => version.replace(/-teste\.(\d+)$/, ", em teste $1");
const sectionOf = (version = "") => /-teste\./.test(version) ? "Próxima" : version;
/** The first sentence says what it is; the rest explains. */
const halves = (text: string) => { const cut = /[.:] (?=[A-ZÀ-Ú"“])/.exec(text); return cut ? [text.slice(0, cut.index + 1), text.slice(cut.index + 2)] as const : [text, ""] as const; };

/** The part of the program that a change is about, from its own words. The first that matches is the one shown. */
const ABOUT: readonly (readonly [RegExp, string, IconName, string])[] = [
  [/^(início|botões|listas)/i, "Telas", "panel", "k-skill"], [/^(diagnóstico|configurações, ias)/i, "IAs", "spark", "k-agent"],
  [/instalador|atualiz|instala(?:r|ção) (?:do|o) primorion/i, "Instalação", "download", "k-you"], [/\bmcps?\b/i, "MCPs", "box", "k-mcp"], [/loja|vitrine|destaque|prateleira/i, "Loja", "store", "k-theme"],
  [/\btemas?\b|enfeite|cores?\b|aparência|animaç|natal|ano-novo|part[ií]cula/i, "Aparência", "palette", "k-theme"], [/diagnóstico|linux|codex|gemini|opencode|claude|\bIAs?\b|ativa/i, "IAs", "spark", "k-agent"],
  [/biblioteca/i, "Biblioteca", "layers", "k-flow"], [/estúdio|fluxo|agente|skill/i, "Estúdio", "studio", "k-flow"], [/projeto|pasta/i, "Projetos", "folder", "k-agent"], [/execuç|pedido|etapa|revis|teste/i, "Pedidos", "play", "k-test"], [/tela|menu|janela|lista|botão|filtro|título|página/i, "Telas", "panel", "k-skill"],
];
const aboutOf = (text: string) => ABOUT.find(([r]) => r.test(text)) ?? [/./, "Primorion", "rocket", "k-stop"] as const;
const Said = ({ text }: { text: string }) => /[`*[]/.test(text) ? <Markdown text={text} /> : <>{text}</>;

/** After each update, once: from which version to which, and the main changes. A version that only corrects has a smaller list. */
export function Arrived({ from, version, onClose, onMore }: { from: string; version: string; onClose: () => void; onMore: () => void }) {
  const [now, setNow] = useState<Release | null>(null), line = (v: string) => v.split(".").slice(0, 2).join(".");
  // Coming from an older line, what matters are the functions, which are in the first version of this one.
  useEffect(() => { void api<{ markdown: string }>("changelog").then(r => { const all = releases(r.markdown), mine = all.find(v => v.version === sectionOf(version)), first = from && line(from) !== line(version) ? all.filter(v => line(v.version) === line(version)).find(v => v.groups.some(g => g.name === "Adicionado")) : undefined; const it = first ?? mine; if (it) setNow(it); else onClose(); }, onClose); }, []);
  if (!now) return null;
  const all = now.groups.flatMap(g => g.items.map(text => ({ text, group: g.name }))), shown = all.slice(0, 6);
  return <Dialog title="Primorion atualizado" onClose={onClose} wide><div className="arrived"><header><span className="arrived-mark"><Icon name="rocket" /></span><div><small>Atualização instalada</small><strong>{now.title || "Correções e ajustes"}</strong><span className="arrived-way">{from && from !== version && <><span>{from}</span><Icon name="forward" /></>}<b>{versionName(version)}</b></span></div></header>
    <ul>{shown.map(({ text, group }) => { const [what, why] = halves(text), [, area, icon, colour] = aboutOf(text); return <li key={text} className={colour}><span className="news-icon" title={area}><Icon name={icon} /></span><div><small>{SAID[group] ?? group} em {area}</small><b><Said text={what} /></b>{why && <p><Said text={why} /></p>}</div></li>; })}</ul>
    <footer><span className="muted">{all.length > shown.length ? `E mais ${all.length - shown.length} nesta versão.` : "É tudo o que mudou nesta versão."}</span><button className="secondary go" title="Abre a tela Novidades" onClick={onMore}>Ver todas as novidades<Icon name="forward" /></button><button className="primary" data-first="" onClick={onClose}>Começar a usar</button></footer></div></Dialog>;
}

export function Releases({ id }: { id?: string | undefined }) {
  const { state, go, refresh } = useApp();
  const [all, setAll] = useState<readonly Release[] | null>(null), [error, setError] = useState(""), [only, setOnly] = useState("");
  useEffect(() => { if (state.version && state.settings.read !== state.version) void api("settings", { read: state.version }).then(refresh, () => {}); }, [state.version]);
  useEffect(() => { void api<{ markdown: string }>("changelog").then(r => setAll(releases(r.markdown)), e => setError(e.message)); }, []);
  const open = all?.find(r => r.version === id) ?? all?.find(r => r.version === sectionOf(state.version)) ?? all?.[0], groups = open?.groups.filter(g => !only || (SAID[g.name] ?? g.name) === only) ?? [];
  // A filter that this version does not have would leave the screen empty.
  useEffect(() => setOnly(""), [open?.version]);
  return <><Head icon="rocket" title="Novidades" sub={state.version ? `O que mudou em cada versão. Você usa a ${versionName(state.version)}.` : "O que mudou em cada versão."} />
    {error ? <p className="notice bad" role="alert">{error}</p> : !open ? <Skeleton rows={6} /> : <div className="news-page">
      <nav className="card news-list" aria-label="Versões">{all!.map(r => <button key={r.version} aria-current={r === open ? "true" : undefined} onClick={() => go(`novidades/${r.version}`)}><b>{r.version}</b><small>{r.date}</small><span>{r.title || "Correções e ajustes"}</span>{r.version === sectionOf(state.version) && <em>Você está aqui</em>}</button>)}</nav>
      <article key={open.version} className="release" aria-label={`Versão ${open.version}`}><header><div><small>Versão {open.version} · {open.date}</small><h2>{open.title || "Correções e ajustes"}</h2></div>{open.version === sectionOf(state.version) && <Badge tone="info">Você está aqui</Badge>}
          {open.groups.length > 1 && <span className="news-filter"><small id="mostrar">Mostrar:</small><span className="seg" role="group" aria-labelledby="mostrar"><button aria-pressed={!only} onClick={() => setOnly("")}>Tudo ({open.groups.reduce((n, g) => n + g.items.length, 0)})</button>{open.groups.map(g => { const said = SAID[g.name] ?? g.name; return <button key={g.name} className={TONE[g.name] ?? "changed"} aria-pressed={only === said} onClick={() => setOnly(said)}>{FILTER[said] ?? said} ({g.items.length})</button>; })}</span></span>}</header>
        {groups.map(g => <section key={g.name} className={`news-group ${TONE[g.name] ?? "changed"}`}><h3>{FILTER[SAID[g.name] ?? g.name] ?? g.name}</h3><ul>{g.items.map(text => { const [what, why] = halves(text), [, area, icon, colour] = aboutOf(text); return <li key={text} className={`card ${colour}`}><span className="news-icon" title={area}><Icon name={icon} /></span><div><small>{area}</small><b><Said text={what} /></b>{why && <p><Said text={why} /></p>}</div></li>; })}</ul></section>)}</article></div>}
  </>;
}
