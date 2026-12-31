import { useEffect, useState } from "react";
import { STORE } from "../../../catalog/store.ts";
import type { State } from "../api.ts";
import { Icon, Symbol } from "./icons.tsx";
import { dressed } from "./dress.tsx";
import { foldMenu, useMenu } from "./menu.ts";
import { Spinner } from "./motion.tsx";
import { useSlow } from "../api.ts";
import "./mold.css";

/** Told by the program before the page exists: this is its window, and whether it came without the frame of Windows. */
declare global { interface Window { primorionJanela?: Readonly<{ barra: boolean }> } }
export const inWindow = () => !!window.primorionJanela;
export const ownBar = (state: State | null) => inWindow() && (state ? state.settings.titleBar !== "windows" : window.primorionJanela!.barra);
/** The page has no access to the program. It asks for an address that does not exist, and the program catches it before any request. */
export const ask = (what: "minimizar" | "maximizar" | "esconder" | "arrastar" | "caixa-pronta" | "fechar-caixa" | `abrir/${string}` | `tamanho/${string}` | `bandeja/${"abrir" | "navegador" | "junto" | "desligar" | "fechar" | `ir/${string}`}`) => { window.open(`http://acao.harness/${what}`); };

const PART: Readonly<Record<string, string>> = { workflows: "Montar", fluxos: "Fluxos", agentes: "Agentes", skills: "Skills", mcps: "MCPs" }, SHELF: Readonly<Record<string, string>> = { temas: "Temas", agentes: "Agentes", skills: "Skills", fluxos: "Fluxos", mcps: "MCPs" };
const TOP: Readonly<Record<string, string>> = { "": "Início", painel: "Painel", projetos: "Projetos", execucoes: "Pedidos", conversas: "Conversas", erros: "Erros e aprendizado", ajuda: "Ajuda", novidades: "Novidades", configuracoes: "Configurações", loja: "Loja" };
const SETTING: Readonly<Record<string, string>> = { geral: "Geral", aparencia: "Aparência", animacoes: "Aparência", sons: "Sons", ias: "IAs", diagnostico: "Diagnóstico", ferramentas: "Ferramentas", conexoes: "Conexões", backup: "Backup", atualizacao: "Atualização" };
const RUNS: Readonly<Record<string, string>> = { nova: "Novo pedido", esperando: "Esperando você", andando: "Em andamento", encerrados: "Encerrados" };
type Step = readonly [name: string, to: string];
/** Where the person is, from the menu to the open item. The last one is this screen. */
export function wayTo(state: State, page: string, id = ""): readonly Step[] {
  const named = (all: readonly Readonly<{ id: string; body: Readonly<{ name: string }> }>[]) => all.find(x => x.id === id)?.body.name ?? id;
  if (page === "diagnostico") return [["Configurações", "configuracoes"], ["Diagnóstico", "configuracoes/diagnostico"]];
  if (page === "configuracoes") return [["Configurações", "configuracoes"], [SETTING[id] ?? "Geral", `configuracoes/${id || "geral"}`]];
  if (page === "loja" && id === "meus-itens") return [["Biblioteca", "fluxos"], ["Meus itens", "loja/meus-itens"]];
  if (page === "loja") return [["Loja", "loja"], ...(!id ? [] : [[id === "criar-tema" ? "Criar tema" : id.startsWith("editar-") ? "Editar tema" : SHELF[id] ?? STORE.find(i => i.id === id)?.title ?? id, `loja/${id}`] as const])];
  if (page === "conversas") return [["Início", ""], ["Conversas", "conversas"]];
  if (!page) return [["Início", ""]];
  if (PART[page]) {
    const item = !id ? "" : id === "novo" ? "Novo" : page === "workflows" ? named([...state.workflows, ...state.drafts ?? []]) : page === "agentes" ? named(state.agents) : page === "skills" ? named(state.skills) : id.startsWith("conectar-") ? "Conectar" : named(state.mcps);
    if (page === "workflows") return [["Estúdio", "workflows"], ...(item ? [[item, `${page}/${id}`] as const] : [])];
    return [["Biblioteca", "fluxos"], [PART[page]!, page], ...(item ? [[item, `${page}/${id}`] as const] : [])];
  }
  const name = page === "projetos" ? state.projects.find(p => p.id === id)?.name : page === "execucoes" ? RUNS[id] ?? state.runs.find(x => x.id === id)?.title : page === "novidades" ? id : id;
  return [[TOP[page] ?? "Início", page], ...(id && id !== "novo" && id !== "pasta" ? [[name || id, `${page}/${id}`] as const] : [])];
}
type Moves = Readonly<{ canGoBack: boolean; canGoForward: boolean }>;
const moves = (): Moves => (window as unknown as { navigation?: Moves }).navigation ?? { canGoBack: history.length > 1, canGoForward: true };
/** The top of the window, drawn by the Primorion: the mark over the menu, the way, who is working and the buttons of the window. The empty space moves it, and a double click maximizes, as in any window. */
export function TitleBar({ state, page = "", id, framed = true, working = 0, onStop }: { state: State | null; page?: string; id?: string | undefined; /** Whether the buttons of the window are here too. */ framed?: boolean; /** How many requests have an AI working now. */ working?: number; onStop?: (() => void) | undefined }) {
  const way = state ? wayTo(state, page, id) : [], can = moves(), parent = way.length > 1 ? way.at(-2)![1] : "", size = useMenu(), name = size === "small" ? "Abrir o menu" : "Recolher o menu";
  const back = () => { if (can.canGoBack) history.back(); else location.hash = `#/${parent}`; };
  const hat = dressed(state)("logo"), mark = <><Symbol />{hat && <hat.Draw still={hat.still} />}<b>Primorion</b></>;
  const [full, setFull] = useState(false), slow = useSlow();
  useEffect(() => { const told = (e: Event) => setFull((e as CustomEvent<boolean>).detail); addEventListener("primorion-janela", told); return () => removeEventListener("primorion-janela", told); }, []);
  useEffect(() => { document.documentElement.dataset.bar = ""; return () => { delete document.documentElement.dataset.bar; }; }, []);
  return <header className="title-bar" onMouseDown={e => { if (!framed || e.button !== 0 || (e.target as Element).closest("button, input, a")) return; e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); ask(e.detail === 2 ? "maximizar" : "arrastar"); }}>
    {state ? <a className="mold-brand" href="#/" aria-label="Primorion, ir para o Início" title="Início">{mark}</a> : <div className="mold-brand">{mark}</div>}
    <div className="mold-way">{state && <><button className="mold-door" data-fold onClick={foldMenu} aria-expanded={size !== "small"} aria-label={name} title={name}><Icon name="menu" /></button>
      <button onClick={back} disabled={!can.canGoBack && way.length < 2} aria-label="Voltar" title="Voltar para a tela de antes"><Icon name="back" /><span>Voltar</span></button><button onClick={() => history.forward()} disabled={!can.canGoForward} aria-label="Avançar" title="Ir de novo para a tela de que você voltou"><span>Avançar</span><Icon name="forward" /></button>
      <nav aria-label="Onde você está"><ol>{way.map(([name, to], i) => <li key={`${i} ${to}`}>{i < way.length - 1 ? <a href={`#/${to}`}>{name}</a> : <b aria-current="location" title={name}>{name}</b>}</li>)}</ol></nav></>}</div>
    {slow && <span className="mold-slow" role="status" title="O Primorion está aberto e esperando. Costuma acontecer quando o Linux está abrindo ou há muitos programas abertos."><Icon name="clock" /><span>Computador lento agora</span></span>}
    {onStop && <div className="mold-busy"><button title="Ver o que está rodando" onClick={() => dispatchEvent(new Event("primorion-rodando"))}><Spinner />{working} trabalhando</button><button className="mold-stop" aria-label="Parar os agentes" title="Para todas as IAs agora. Pergunta antes." onClick={onStop}><Icon name="stop" />Parar</button></div>}
    {framed && <div className="mold-window"><button aria-label="Minimizar" title="Minimizar" onClick={() => ask("minimizar")}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.500 6h9" /></svg></button><button aria-label={full ? "Restaurar" : "Maximizar"} title={full ? "Restaurar" : "Maximizar"} onClick={() => ask("maximizar")}><svg viewBox="0 0 12 12" aria-hidden="true">{full ? <path d="M1.500 3.500h7v7h-7zM3.500 3.500v-2h7v7h-2" /> : <path d="M1.500 1.500h9v9h-9z" />}</svg></button><button className="mold-shut" aria-label="Fechar a janela" title="Fechar. O Primorion continua perto do relógio." onClick={() => ask("esconder")}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.500 1.500l9 9M10.500 1.500l-9 9" /></svg></button></div>}</header>;
}
