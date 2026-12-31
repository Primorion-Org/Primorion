/** Finds anything by the words that people use, and takes there. Ctrl K from any screen. */
import { useEffect, useRef, useState } from "react";
import { STORE } from "../../../catalog/store.ts";
import type { State } from "../api.ts";
import { projectName } from "../ui.tsx";
import { ago, Mark, recentProjects, waitOf } from "./common.tsx";
import { Icon, type IconName } from "./icons.tsx";
import "./search.css";

type Found = Readonly<{ path: string; name: string; about: string; icon?: IconName; /** The project whose mark goes at the left. */ project?: string; /** Other words for the same thing. */ also?: string }>;
type Group = Readonly<{ title: string; found: readonly Found[] }>;
/** What can be done from anywhere. The old names keep working: whoever learned them still finds it. */
const ACTIONS: readonly Found[] = [
  { path: "execucoes/nova", name: "Novo pedido", about: "Escrever e começar", icon: "plus", also: "criar fazer feature nova funcionalidade execução módulo tela" },
  { path: "projetos/novo", name: "Novo projeto", about: "Começar do zero", icon: "folder", also: "criar cadastrar" },
  { path: "projetos/pasta", name: "Adicionar pasta que já existe", about: "Trazer um projeto", icon: "folder", also: "projeto cadastrar importar abrir repositório" },
  { path: "conversas", name: "Conversar com uma IA", about: "Tirar dúvidas e planejar", icon: "chat", also: "chat conversa perguntar nova" },
  { path: "loja/criar-tema", name: "Criar tema", about: "Cores e enfeites", icon: "palette", also: "novo cor aparência" },
];
const PLACES: readonly Found[] = ([
  ["", "Início", "home", "começo"], ["painel", "Painel", "panel", "resumo dashboard"], ["projetos", "Projetos", "folder", "pastas"], ["execucoes", "Pedidos", "play", "execuções execução funcionalidades"],
  ["erros", "Erros e aprendizado", "alert", "erro problema falha regras incidentes"], ["conversas", "Conversas", "chat", "chat"], ["workflows", "Estúdio", "studio", "montar fluxo board desenhar"], ["fluxos", "Biblioteca: fluxos", "flow", "estúdio"], ["agentes", "Biblioteca: agentes", "people", "estúdio"], ["skills", "Biblioteca: skills", "book", "estúdio"], ["mcps", "Biblioteca: MCPs", "box", "estúdio"],
  ["loja", "Loja", "store", ""], ["loja/meus-itens", "Meus itens", "list", "biblioteca loja estúdio instalados"], ["configuracoes", "Configurações", "gear", "ajustes opções"], ["configuracoes/aparencia", "Aparência: temas", "palette", "cor escuro claro"], ["configuracoes/sons", "Sons", "sound", "toque aviso barulho volume silêncio"], ["configuracoes/animacoes", "Aparência: animações", "motion", "movimento"], ["configuracoes/ias", "IAs", "spark", "claude codex gemini opencode"],
  ["configuracoes/ferramentas", "Ferramentas", "tools", ""], ["configuracoes/conexoes", "Conexões", "loop", "mcp claude codex ligar conectar outra ia chave banco de dados dbflux sql postgres mysql sqlite"], ["configuracoes/backup", "Backup", "data", "cópia de segurança"], ["configuracoes/atualizacao", "Atualização", "download", "versão"], ["configuracoes/diagnostico", "Diagnóstico", "tools", "instalar conta"], ["ajuda", "Ajuda", "help", "dúvida"], ["novidades", "Novidades", "spark", "versão mudou"],
] as const).map(([path, name, icon, also]) => ({ path, name, icon, also, about: "Tela" }));
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** “Abrir a tela de projetos”, “Abrir o projeto Loja da Ana”, “Ver o pedido R-005”: the address, or null when it is something to be said to the AI. */
export function placeSaid(state: State, text: string): string | null {
  const said = /^(abr\w+|ir|va|ver|veja|mostr\w+)\s+(?:para\s+)?(?:[ao]s?\s+)?(telas?\s+|pagina\s+)?(?:(?:d[aeo]s?|[ao]s?)\s+)*(.+?)[.!]*$/.exec(plain(text).trim()); if (!said) return null;
  const [, verb, screen, what = ""] = said, run = /^(?:pedido\s+)?(r-\d+)$/.exec(what)?.[1]?.toUpperCase(); if (run) return state.runs.some(r => r.id === run) ? `execucoes/${run}` : null;
  if (!screen && !/^abr/.test(verb!)) return null;
  const named = state.projects.filter(p => !p.archived && plain(p.name) === what.replace(/^projeto\s+/, "")); if (named.length === 1) return `projetos/${named[0]!.id}`;
  return PLACES.find(p => { const name = plain(p.name); return name === what || name.split(":").at(-1)!.trim() === what || name.split(":")[0] === what; })?.path ?? null;
}
export function find(state: State, query: string): readonly Group[] {
  const words = plain(query).split(/\s+/).filter(Boolean), asked = words.join(" "), projects = recentProjects(state).map((p): Found => ({ path: `projetos/${p.id}`, name: p.name, about: "Abrir o projeto", project: p.id, also: "projeto" }));
  if (!words.length) return [{ title: "Projetos recentes", found: projects.slice(0, 4) }, { title: "Fazer", found: ACTIONS }].filter(g => g.found.length);
  const pick = (title: string, all: readonly Found[], many: number): Group => ({ title, found: all.filter(f => { const text = plain(`${f.name} ${f.about} ${f.also ?? ""}`); return words.every(w => text.includes(w)); }).sort((a, b) => Number(plain(b.name).startsWith(asked)) - Number(plain(a.name).startsWith(asked))).slice(0, many) });
  const about = (r: State["runs"][number]) => `${projectName(state.projects, r.projectId)}, ${waitOf(r) ? "espera você" : r.working ? "andando" : ago(state, r.finishedAt ?? r.startedAt ?? r.createdAt)}`;
  const groups = [pick("Projetos", projects, 4), pick("Pedidos", state.runs.map(r => ({ path: `execucoes/${r.id}`, name: r.title, about: about(r), icon: "play", also: `pedido execução ${r.id}` })), 4), pick("Fazer", ACTIONS, 3), pick("Telas", PLACES, 5),
    pick("Na Biblioteca", [...state.workflows.map((w): Found => ({ path: `workflows/${w.id}`, name: w.body.name, about: "Fluxo", icon: "flow" })), ...state.agents.map((a): Found => ({ path: `agentes/${a.id}`, name: a.body.name, about: "Agente", icon: "people" })), ...state.skills.map((s): Found => ({ path: `skills/${s.id}`, name: s.body.name, about: "Skill", icon: "book" }))], 3),
    pick("Na Loja", STORE.map(i => ({ path: `loja/${i.id}`, name: i.title, about: "Loja", icon: "store" })), 3)].filter(g => g.found.length);
  // Whoever writes the name of something, whole or its beginning, means it, wherever it is.
  const near = (g: Group) => { const name = plain(g.found[0]!.name); return name === asked ? 2 : name.startsWith(asked) ? 1 : 0; };
  return groups.sort((a, b) => near(b) - near(a));
}
export function Search({ state, onClose }: { state: State; onClose: () => void }) {
  const [text, setText] = useState(""), [at, setAt] = useState(0), field = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const groups = find(state, text), all = groups.flatMap(g => g.found), go = (f: Found | undefined) => { if (!f) return; onClose(); location.hash = `#/${f.path}`; };
  // The keyboard goes back to where it was, unless the person went to another screen.
  useEffect(() => { const before = document.activeElement as HTMLElement | null, from = location.hash; field.current?.focus(); return () => { if (location.hash === from && before?.isConnected) before.focus({ preventScroll: true }); }; }, []);
  useEffect(() => { list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [at]);
  return <div className="busca-veil" onMouseDown={e => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } }}><div className="busca-box" role="dialog" aria-modal="true" aria-label="Buscar">
    <div className="busca-field"><Icon name="search" /><input ref={field} type="text" role="combobox" aria-label="Buscar no Primorion" aria-expanded={all.length > 0} aria-controls="busca-achados" aria-activedescendant={all[at] ? `achado-${at}` : undefined} placeholder="Buscar projetos, pedidos e telas" value={text} maxLength={80} autoComplete="off" spellCheck={false}
      onChange={e => { setText(e.target.value); setAt(0); }} onBlur={e => { if (e.relatedTarget) onClose(); }}
      onKeyDown={e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (all.length) setAt((at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length); } else if (e.key === "Enter") { e.preventDefault(); go(all[at]); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } else if (e.key === "Tab") e.preventDefault(); }} /><kbd>Esc</kbd></div>
    <div className="busca-list" id="busca-achados" role="listbox" aria-label="Resultados" ref={list}>{groups.map(g => <div key={g.title} role="group" aria-label={g.title}><p aria-hidden="true">{g.title}</p>{g.found.map(f => { const i = all.indexOf(f), owner = f.project && state.projects.find(p => p.id === f.project); return <div key={f.path} id={`achado-${i}`} role="option" aria-selected={i === at} onMouseMove={() => { if (at !== i) setAt(i); }} onMouseDown={e => { e.preventDefault(); go(f); }}>{owner ? <Mark project={owner} /> : <Icon name={f.icon ?? "forward"} />}<b>{f.name}</b><small>{f.about}</small></div>; })}</div>)}
      {!all.length && <p className="busca-none">Nada encontrado com “{text.trim()}”. Tente outra palavra.</p>}</div></div></div>;
}
