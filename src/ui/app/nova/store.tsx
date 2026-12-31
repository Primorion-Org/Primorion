/** The Loja: a shop window, a catalogue with filters, each item in a box over it, and what the person has. Everything is free. */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AREAS, needs, STORE, type StoreItem } from "../../../catalog/store.ts";
import type { Workflow } from "../../../workflows/definition.ts";
import { Dialog, Head, Markdown, useApp, Go } from "../ui.tsx";
import { McpConnect } from "./mcp-connect.tsx";
import { StudioHead } from "./studio.tsx";
import { Icon, Symbol, type IconName } from "./icons.tsx";
import { ExportButton, FromFile, KIND, Tag, type Kind } from "./installer.tsx";
import { bodyOf, Leaving, leaveWord, McpLeaving, mineOf, modelOf, own, ownOf, Seal, sealOf, useOriginal, type Own } from "./own.tsx";
import { Art, ArtLine, ArtOf, PIECE, themeTone, wayOf } from "./art.tsx";
import { PieceLine, PieceTile, type PieceKind } from "./piece.tsx";
import { useView, ViewSwitch, Pick } from "./view.tsx";
import { mcpHere, MCPS } from "../../../catalog/mcps.ts";
import { describeMcp } from "../../../integrations/mcp/known.ts";
import { api, type State } from "../api.ts";
import { tryTheme } from "./trial.tsx";
import type { ColourTheme } from "../../../catalog/themes.ts";
import { SLOTS, WARDROBE } from "../../../catalog/wear.ts";
import { isStill } from "./still.ts";
import { Folded, isDark, Sample, Sides, Swatches, ThemeMaker, useTheme } from "./themes.tsx";
import "./store.css";

type Mcp = (typeof MCPS)[number];
/** What the shelves hold: the items to install and the services to connect. */
type Shelf = Kind | "mcp";
const KINDS = Object.keys(KIND) as Kind[], SHELVES: readonly Shelf[] = [...KINDS, "mcp"];
/** The filters that have an address of their own. All of them are the same screen. */
export const SHELF: Readonly<Record<string, Shelf>> = { temas: "theme", agentes: "agent", skills: "skill", fluxos: "workflow", mcps: "mcp" };
const ROUTE = Object.fromEntries(Object.entries(SHELF).map(([to, k]) => [k, to])) as Record<Shelf, string>;
const many = (k: Shelf) => k === "mcp" ? "MCPs" : KIND[k][1], colour = (k: Shelf) => k === "mcp" ? "k-mcp" : KIND[k][3];
const NOTE: Readonly<Record<Shelf, string>> = { theme: "Cores e enfeites para o programa inteiro, no claro e no escuro.", agent: "Papéis prontos para a equipe dos seus projetos.", skill: "Instruções que um agente segue quando a tarefa pede.", workflow: "Caminhos prontos para o trabalho. A capa mostra as etapas de cada um.", mcp: "Ligações com outros programas e serviços, para os seus agentes usarem." };
/** Each call holds for every item of its list, and the item changes with the week. */
type Call = readonly [call: string, ids: readonly string[]];
const EYES: Call = ["Mais um par de olhos antes de aprovar", ["com-seguranca", "mexer-no-banco", "antes-de-publicar"]], COLOURS: Call = ["Troque a cor do seu dia", ["tema-mar-profundo", "tema-floresta", "tema-amanhecer", "tema-lavanda", "tema-cafe"]];
const CLEAR: Call = ["Sua tela se explica sozinha?", ["olhar-de-quem-usa", "design"]], ONE: Call = ["Um agente de olho em um assunto só", ["cuidado-com-o-banco", "cacador-de-lentidao", "seguranca", "documentacao-em-dia"]], TESTS: Call = ["Testes que avisam de verdade", ["testes-que-pegam-erro"]];
const FRONT: readonly Call[] = [EYES, COLOURS, CLEAR, ONE, TESTS];
/** Weeks since a Monday, so that a highlight stays the same from Monday to Sunday. */
const week = (now = new Date()) => Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5 + 3) / 7);
const ofWeek = <T,>(all: readonly T[], turn = 0): T => all[(week() + turn) % all.length]!;
const START = ["ajuste-rapido", "corrigir-um-erro", "seguranca", "testes-que-pegam-erro"];
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const find = (id: string) => STORE.find(i => i.id === id)!;
const writes = (item: StoreItem): boolean => item.kind === "agent" ? item.body.permissions.write !== "deny" : item.kind === "workflow";

/** What was clicked opens in a box over the screen where the person is. The screen under it stays as it was. An MCP is `mcp:id`. */
const Look = createContext<(what: string) => void>(() => {});
type Way = "cards" | "list";
/** An item in one of the two ways of seeing. */
function Offer({ item, way = "cards", onInstall }: { item: StoreItem; way?: Way; onInstall: (item: StoreItem) => void }) {
  const { state, go } = useApp(), look = useContext(Look), mine = mineOf(item, state), had = ownOf(item, state), [leaving, setLeaving] = useState(false), open = () => look(item.id);
  const tags = <><Tag of={item.kind} />{way === "list" && item.area === "animados" && <small className="moves">Animado</small>}</>, gone = leaving && had && <Leaving of={had} onClose={() => setLeaving(false)} />;
  const deed = mine ? <span className="has"><button className="link see-mine" title={`${item.title} já está aqui. Abre na Biblioteca`} aria-label={`Ver ${item.title} na Biblioteca`} onClick={() => go(item.kind === "theme" ? "loja/meus-itens" : `${KIND[item.kind][4]}/${mine.id}`)}><Icon name="check" />Ver na Biblioteca</button>{had && <button className="icon" aria-label={`${leaveWord(had)} ${item.title}`} title={leaveWord(had)} onClick={() => setLeaving(true)}><Icon name="trash" /></button>}</span> : <button className="get" aria-label={`Instalar ${item.title}`} onClick={() => onInstall(item)}>Instalar</button>;
  if (way === "list") return <div className="offer line"><button className="line-open" onClick={open}><ArtLine kind={item.kind} id={item.id} body={item.body} icon={item.icon} /><span><b>{item.title}</b><small>{item.summary}</small></span></button><span className="line-tags">{tags}</span>{deed}{gone}</div>;
  return <article className={`card offer ${KIND[item.kind][3]}`} style={item.kind === "theme" ? themeTone(item.body) : undefined}><button className="offer-open" onClick={open}>{item.area === "animados" && <small className="moves on-cover">Animado</small>}<Art item={item} /><span className="about"><b>{item.title}</b><span>{item.summary}</span></span></button><footer>{tags}{deed}</footer>{gone}</article>;
}
const Soon = () => <span className="seal editado" title="Ainda não conferimos esta ligação do começo ao fim.">Em teste</span>;
/** A service. It is installed like every other item, and then its box asks what it needs to connect. */
function McpOffer({ of, way = "cards" }: { of: Mcp; way?: Way }) {
  const { state, act, busy, go } = useApp(), look = useContext(Look), mine = mcpHere(of, state.mcps), [leaving, setLeaving] = useState(false), to = () => look(`mcp:${of.id}`);
  const install = () => void act(() => api(`mcps/install/${of.id}`, {}), `${of.name}: instalado.`).then(ok => { if (ok) to(); });
  const deed = <>{mine ? <span className="has"><button className="link see-mine" title={`${of.name} já está aqui. Abre na Biblioteca`} aria-label={`Ver ${of.name} na Biblioteca`} onClick={() => go("mcps")}><Icon name="check" />Ver na Biblioteca</button><button className="icon" aria-label={`Desinstalar ${of.name}`} title="Desinstalar" onClick={() => setLeaving(true)}><Icon name="trash" /></button></span> : of.launch ? <button className="get" disabled={busy} aria-label={`Instalar ${of.name}`} onClick={install}>Instalar</button> : <button className="get plain-get" aria-label={`Saber mais: ${of.name}`} onClick={to}>Saber mais</button>}{leaving && mine && <McpLeaving id={mine.id} onClose={() => setLeaving(false)} />}</>;
  if (way === "list") return <div className="offer line"><button className="line-open" onClick={to}><ArtLine kind="mcp" id={of.id} body={of} /><span><b>{of.name}</b><small>{of.summary}</small></span></button><span className="line-tags"><span className="kind k-mcp">MCP</span><Soon /></span>{deed}</div>;
  return <article className="card offer k-mcp"><button className="offer-open" onClick={to}><span className="on-cover"><Soon /></span><ArtOf kind="mcp" id={of.id} body={of} /><span className="about"><b>{of.name}</b><span>{of.summary}</span></span></button><footer><span className="kind k-mcp">MCP</span>{deed}</footer></article>;
}
export function Store({ id }: { id?: string | undefined }) {
  const { go, act } = useApp(), asked = STORE.some(i => i.id === id) ? id! : "";
  // What is open in the box, and behind it what was open before, for who follows the ones that are alike.
  const [trail, setTrail] = useState<readonly string[]>(asked ? [asked] : []), now = trail.at(-1) ?? "", item = STORE.find(i => i.id === now);
  useEffect(() => { if (asked) setTrail([asked]); }, [asked]);
  const close = () => { setTrail([]); if (asked) go("loja"); }, look = (what: string) => setTrail(t => [...t, what]);
  // It goes in at once, without a box in the middle. The card changes, and the notice says what came along.
  const install = (i: StoreItem) => { const along = [...new Set(needs(i).flatMap(n => [n, ...needs(n)]))].map(n => n.title); void act(() => api(`store/${i.id}/install`, {}), `${i.title}: instalad${i.kind === "skill" ? "a" : "o"}.${along.length ? ` Veio junto: ${along.join(", ")}.` : ""}`); };
  return <Look.Provider value={look}>{id === "criar-tema" ? <ThemeMaker /> : id?.startsWith("editar-") ? <ThemeMaker id={id.slice(7)} /> : id === "meus-itens" ? <Mine /> : <Browse only={SHELF[id ?? ""] ?? null} onInstall={install} />}
    {item && <Dialog title={item.title} onClose={close} wide><Item item={item} onInstall={install} onClose={close} {...(trail.length > 1 ? { onBack: () => setTrail(t => t.slice(0, -1)) } : {})} /></Dialog>}
    {now.startsWith("mcp:") && <McpConnect key={now} id={now.slice(4)} onClose={close} />}</Look.Provider>;
}

const ALL_PIECES: readonly PieceKind[] = ["theme", "agent", "skill", "flow", "mcp"];
type Slide = Readonly<{ key: string; name: string; colour: string; tag: ReactNode; call: string; text: ReactNode; does: ReactNode; art: ReactNode }>;
/** Of the whole Loja, and not of what is being filtered: it stays the same, and in the same slide, when the person changes the kind. */
function Front({ onInstall, onStart }: { onInstall: (item: StoreItem) => void; onStart: () => void }) {
  const { state, go } = useApp(), look = useContext(Look), [at, setAt] = useState(0), [held, setHeld] = useState(false), still = isStill(state.settings.motion);
  const about: Slide = { key: "loja", name: "Loja do Primorion", colour: "", tag: <small>Loja do Primorion</small>, call: "Deixe o Primorion do seu jeito", text: "Temas, agentes, skills, fluxos e MCPs prontos para usar. É tudo grátis, e você tira quando quiser.",
    does: <><button className="front-get" onClick={onStart}>Comece por aqui</button><button className="front-see" onClick={() => go("loja/criar-tema")}>Criar tema</button></>,
    art: <span className="art front-family"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path vectorEffect="non-scaling-stroke" d="M19 27L50 45L81 27M19 73L50 45L81 73M50 45V84" /></svg><span className="family-mark"><Symbol /></span>{ALL_PIECES.map(k => <PieceTile key={k} kind={k} size={58} />)}</span> };
  const calls = FRONT.map(([call, ids]): Slide => { const item = find(ofWeek(ids)); return { key: item.id, name: item.title, colour: KIND[item.kind][3], tag: <><Tag of={item.kind} /><small>Em destaque</small></>, call, text: <><b>{item.title}.</b> {item.summary}</>,
    does: <>{mineOf(item, state) ? <span className="have"><Icon name="check" />Instalado</span> : <button className="front-get" onClick={() => onInstall(item)}>Instalar grátis</button>}<button className="front-see" onClick={() => look(item.id)}>Conhecer</button></>, art: item.kind === "theme" ? <Sample body={item.body} dark={false} large /> : <Art item={item} /> }; });
  const links = (MCPS.length ? [ofWeek(MCPS)] : []).map((m): Slide => ({ key: `mcp-${m.id}`, name: m.name, colour: "k-mcp", tag: <><span className="kind k-mcp">MCP</span><Soon /></>, call: `Seus agentes com o ${m.name}`, text: m.summary, does: <button className="front-get" onClick={() => look(`mcp:${m.id}`)}>Conhecer</button>, art: <ArtOf kind="mcp" id={m.id} body={m} /> }));
  const all = [about, ...calls, ...links], now = all[at]!;
  useEffect(() => { if (still || held) return; const t = setTimeout(() => setAt((at + 1) % all.length), 8000); return () => clearTimeout(t); }, [at, still, held, all.length]);
  return <section className={`front ${now.colour}`} aria-label="Destaques" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <div key={now.key} className="front-in"><div className="front-text"><span className="row">{now.tag}</span><h2>{now.call}</h2><p>{now.text}</p><span className="row">{now.does}</span></div><div className="front-art"><div className="front-card">{now.art}</div></div></div>
    <div className="dots">{all.map((s, i) => <button key={s.key} aria-label={`Destaque ${i + 1}: ${s.name}`} aria-current={i === at} onClick={() => setAt(i)} />)}</div></section>;
}
/** `sample`: only some of them, so a line that does not fit four shows three. */
function Row({ id, title, note, to, sample = !!to, way = "cards", children }: { id?: string; title: string; note: string; to?: string; sample?: boolean; way?: Way; children: ReactNode }) {
  return <section id={id} className={`store-row ${sample ? "one-line" : ""}`}><header><h2>{title}</h2>{to && <a className="secondary go" href={`#/loja/${to}`} aria-label={`Ver todos: ${title}`} title={`Abre só ${title}`}>Ver todos<Icon name="forward" /></a>}<p>{note}</p></header><Things way={way}>{children}</Things></section>;
}
const Things = ({ way, children }: { way: Way; children: ReactNode }) => <div className={way === "list" ? "card offer-lines" : "shelf"}>{children}</div>;
const THEME_AREAS = [["animados", "Cores e enfeites que se mexem pelo programa."], ["cores", "Só a troca de cores, sem nada se mexendo."]] as const;
const toStart = () => document.getElementById("comece-por-aqui")?.scrollIntoView({ block: "start", behavior: document.documentElement.hasAttribute("data-still") ? "auto" : "smooth" });
/** One screen for the whole Loja. The kind comes from the address, and the rest of what was asked stays when it changes. */
function Browse({ only, onInstall }: { only: Shelf | null; onInstall: (item: StoreItem) => void }) {
  const { state, go } = useApp(), [search, setSearch] = useState(""), [asked, setAsked] = useState(""), [lacking, setLacking] = useState(false), [view, setView] = useView("loja", ["cards", "list"]), starting = useRef(false);
  useEffect(() => { if (starting.current && !only) { starting.current = false; toStart(); } }, [only]);
  const items = STORE.filter(i => !only || i.kind === only), mcps = !only || only === "mcp" ? MCPS : [];
  const subjects: readonly string[] = [...new Set<string>([...Object.values(AREAS).filter(a => items.some(i => AREAS[i.area] === a)), ...mcps.map(m => m.group)])], subject = subjects.includes(asked) ? asked : "";
  const words = plain(search).split(/\s+/).filter(Boolean), asking = words.length > 0 || !!subject || lacking, says = (text: string) => words.every(w => plain(text).includes(w));
  const shown = items.filter(i => (!subject || AREAS[i.area] === subject) && (!lacking || !mineOf(i, state)) && says(`${i.title} ${i.summary} ${AREAS[i.area]} ${KIND[i.kind].slice(0, 2).join(" ")}`));
  const links = mcps.filter(m => (!subject || m.group === subject) && (!lacking || !mcpHere(m, state.mcps)) && says(`${m.name} ${m.summary} ${m.group} MCP MCPs`)), found = shown.length + links.length;
  const way: Way = view, offers = (of: readonly StoreItem[]) => of.map(i => <Offer key={i.id} item={i} way={way} onInstall={onInstall} />), services = (of: readonly Mcp[]) => of.map(m => <McpOffer key={m.id} of={m} way={way} />);
  const hidAll = lacking && !words.length && !subject;
  return <><Head title="Loja" icon="store" sub="Partes prontas para o seu Primorion. É tudo grátis, e nada roda só por ser instalado." />
    <div className="toolbar two-lines"><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar na Loja" placeholder="Buscar na Loja" value={search} onChange={e => setSearch(e.target.value)} /></label><span className="bar-end">{only === "theme" && <button className="primary" onClick={() => go("loja/criar-tema")}><Icon name="plus" />Criar tema</button>}<Go to="loja/meus-itens">Meus itens</Go><FromFile /><ViewSwitch views={["cards", "list"]} view={view} onChange={setView} /></span>
      <span className="bar-line"><span className="seg" role="group" aria-label="Tipo">{([null, ...SHELVES] as const).map(k => <button key={k ?? ""} className={k ? colour(k) : ""} aria-pressed={only === k} onClick={() => go(`loja${k ? `/${ROUTE[k]}` : ""}`)}>{k ? <PieceLine kind={PIECE[k]} /> : <Icon name="icons" />}{k ? many(k) : "Tudo"}</button>)}</span>
      <span className="bar-end"><Pick label="Categoria" value={subject} onChange={setAsked} options={[["", "Todas"], ...subjects.map(s => [s, s] as const)]} /><button className={`pill ${lacking ? "on" : ""}`} title={lacking ? "Os que você já tem estão escondidos. Clique para mostrar." : "Os que você já tem estão aparecendo. Clique para esconder."} aria-pressed={lacking} onClick={() => setLacking(!lacking)}><Icon name={lacking ? "eye-off" : "eye"} />Esconder instalados</button></span></span></div>
    {!words.length && <Front onInstall={onInstall} onStart={() => { setAsked(""); setLacking(false); if (only || asking) { starting.current = true; go("loja"); setTimeout(() => { if (starting.current) { starting.current = false; toStart(); } }, 60); } else toStart(); }} />}
    {!asking ? <>
        {only === "theme" ? THEME_AREAS.map(([a, note]) => <Row key={a} title={AREAS[a]} note={note} way={way}>{offers(items.filter(i => i.area === a))}</Row>) : only ? <Row title={many(only)} note={NOTE[only]} way={way}>{offers(items)}{services(mcps)}</Row>
        : <><Row id="comece-por-aqui" title="Comece por aqui" note="O que mais ajuda nos primeiros projetos." sample>{offers(START.map(find))}</Row>{KINDS.map(k => <Row key={k} title={many(k)} note={NOTE[k]} to={ROUTE[k]}>{offers(STORE.filter(i => i.kind === k).sort((a, b) => Number(START.includes(a.id)) - Number(START.includes(b.id))).slice(0, 4))}</Row>)}<Row title="MCPs" note={NOTE.mcp} to={ROUTE.mcp}>{services(MCPS.slice(0, 4))}</Row></>}</>
      : <section className="store-row"><header className="found"><h2 role="status">{found} {found === 1 ? "item" : "itens"}{words.length > 0 && <> para “{search.trim()}”</>}</h2><button className="link" onClick={() => { setSearch(""); setAsked(""); setLacking(false); }}>Limpar</button></header>
          {found ? <Things way={way}>{offers(shown)}{services(links)}</Things> : <div className="card empty"><strong>{hidAll ? "Você já tem tudo daqui" : "Nada encontrado"}</strong><p>{hidAll ? "Clique no olho para mostrar de novo os instalados." : "Tente outra palavra ou limpe os filtros."}</p></div>}</section>}</>;
}

/** The way of a flow, from the first step to the person. */
const Path = ({ of }: { of: Workflow }) => <ol className="path-steps">{wayOf(of).map((n, i) => <li key={n.id}><i>{i + 1}</i>{n.name}</li>)}</ol>;
/** Where each piece of a theme goes, in few words. */
const WORN: Readonly<Record<string, readonly [IconName, string]>> = { air: ["motion", "Atrás dos cartões, em todas as telas"], logo: ["spark", "Em cima do símbolo"], garland: ["flow", "No alto do menu"], side: ["home", "Embaixo do menu"], mini: ["spark", "No menu recolhido"], card: ["pen", "Na borda do campo de pedido"], crowd: ["palette", "No fim da tela Início"] };
/** Each kind of thing that a theme brings has always the same colour, so that they can be told apart. */
const HUE: Readonly<Record<string, string>> = { air: "k-mcp", logo: "k-you", garland: "k-end", side: "k-skill", mini: "k-skill", card: "k-agent", crowd: "k-flow" };
type Brought = readonly [icon: IconName, name: string, about: string, to?: string, hue?: string];
function bringsOf(item: StoreItem): readonly Brought[] {
  const along = needs(item).map((n): Brought => [n.icon, n.title, `${KIND[n.kind][0]} que vem junto`, n.id, KIND[n.kind][3]]);
  if (item.kind === "theme") return [["palette", "Cores", "Fundo, texto, destaque e cartões", undefined, "k-theme"], ...SLOTS.flatMap((slot): Brought[] => { const worn = item.body.wear?.[slot]; return worn && !WARDROBE[slot].pieces[worn.piece]!.none ? [[WORN[slot]?.[0] ?? "spark", WARDROBE[slot].pieces[worn.piece]!.name, WORN[slot]?.[1] ?? WARDROBE[slot].name, undefined, HUE[slot]]] : []; })];
  if (item.kind === "skill") return [["book", "Instruções prontas", "Só texto, que um agente segue"], ...item.suits.map((s): Brought => ["people", s, "Agente em que faz sentido"])];
  if (item.kind === "agent") return [[writes(item) ? "pen" : "eye", writes(item) ? "Lê e escreve" : "Só lê o projeto", writes(item) ? "Na cópia de trabalho, nunca na sua pasta" : "Não altera nenhum arquivo"], ["shield", "Sem internet", "Não pesquisa fora do projeto"], ...along];
  return [["flow", `${wayOf(item.body).length} etapas`, "Do começo até você aprovar"], ["check", "Espera o seu sim", "O resultado só entra na sua pasta com você"], ...along];
}
function Item({ item, onInstall, onClose, onBack }: { item: StoreItem; onInstall: (item: StoreItem) => void; onClose: () => void; onBack?: () => void }) {
  const { state, go, busy } = useApp(), look = useContext(Look), box = useRef<HTMLDivElement>(null), use = useTheme(), [dark, setDark] = useState(isDark), [folded, setFolded] = useState(false), mine = mineOf(item, state), had = ownOf(item, state), [leaving, setLeaving] = useState(false), inUse = item.kind === "theme" && !!mine && state.settings.colours === mine.id;
  const text = item.kind === "agent" ? item.body.instructions : item.kind === "skill" ? item.body.files[0]!.content.replace(/^---\n[^]*?\n---\n+/, "").replace(/^# .+\n+/, "") : "";
  const alike = STORE.filter(i => i.id !== item.id && (item.kind === "theme" ? i.kind === "theme" : i.area === item.area || i.kind === item.kind)).sort((a, b) => Number(b.area === item.area) - Number(a.area === item.area)).slice(0, 4);
  // Another item in the same box starts from its top.
  useLayoutEffect(() => { box.current?.closest("dialog")?.scrollTo(0, 0); }, [item.id]);
  return <div ref={box} className={`item-page ${KIND[item.kind][3]}`} style={item.kind === "theme" ? themeTone(item.body) : undefined}><header className="item-top"><span className="item-cover"><Art item={item} /></span><div>{onBack && <button className="secondary item-back" onClick={onBack}><Icon name="back" />Voltar ao anterior</button>}<p>{item.summary}</p><span className="row"><Tag of={item.kind} />{item.area === "animados" && <small className="moves">Animado</small>}</span></div>
      <div className="item-do">{mine ? <><span className="have t-ok"><Icon name="check" /><b>{inUse ? "Em uso" : "Instalado"}</b></span>{item.kind === "theme" ? inUse ? <button className="secondary" disabled={busy} onClick={() => void use("", "")}>Voltar ao tema Primorion</button> : <button className="primary" disabled={busy} onClick={() => void use(mine.id, item.title)}>Usar agora</button> : <button className="primary" onClick={() => go(`${KIND[item.kind][4]}/${mine.id}`)}>Ver na Biblioteca</button>}{had && <button className="link leave" onClick={() => setLeaving(true)}><Icon name="trash" />{leaveWord(had)}</button>}</> : <button className="primary big-get" onClick={() => onInstall(item)}>Instalar</button>}</div></header>
    <div className="offer-page"><section className="card reading">{item.kind === "theme" ? <><div className="maker-side row"><h2>Como fica</h2><span className="row">{!inUse && <button className="secondary" onClick={() => { onClose(); tryTheme(item.title, item.body); }}><Icon name="eye" />Experimentar no programa</button>}<Folded on={folded} set={setFolded} /><Sides dark={dark} set={setDark} /></span></div><Sample body={item.body} dark={dark} large folded={folded} /><Swatches of={dark ? item.body.dark : item.body.light} /></>
        : item.kind === "workflow" ? <><h2>O caminho do trabalho</h2><Path of={item.body} /><p className="muted">Se um teste falhar, volta para corrigir, com limite de tentativas. Se a revisão reprovar ou as tentativas acabarem, o pedido para e espera você.</p></> : <><h2>{item.kind === "agent" ? "O que este agente vai seguir" : "Instruções da skill"}</h2><Markdown text={text} /></>}</section>
      <div className="offer-side"><section className="card"><h2>O que ele traz</h2><ul className="brings">{bringsOf(item).map(([icon, name, about, to, hue]) => <li key={name} className={hue}><i><Icon name={icon} /></i><span>{to ? <button className="ref" title="Abre aqui mesmo" onClick={() => look(to)}>{name}</button> : <b>{name}</b>}<small>{about}</small></span></li>)}</ul></section>
        <section className="card"><h2>Sobre este item</h2><dl className="about-item"><div><dt>Feito por</dt><dd>Primorion</dd></div><div><dt>Tipo</dt><dd>{item.kind === "theme" ? item.area === "animados" ? "Tema animado" : "Tema só de cores" : KIND[item.kind][0]}</dd></div>{item.kind !== "theme" && <div><dt>Categoria</dt><dd>{AREAS[item.area]}</dd></div>}<div><dt>Preço</dt><dd>Grátis</dd></div></dl>
          <p className="item-safe"><Icon name="shield" />{item.kind === "theme" ? "Só muda a aparência. Não roda nada." : item.kind === "skill" ? "É só texto. Não roda nada sozinho." : "Só trabalha quando você inicia um pedido."}</p></section></div></div>
    <Row title="Parecidos" note="Outros itens que combinam com este." sample>{alike.map(i => <Offer key={i.id} item={i} onInstall={onInstall} />)}</Row>{leaving && had && <Leaving of={had} onClose={() => setLeaving(false)} />}</div>;
}

const FROM = [["", "Todos"], ["fora", "Loja ou arquivo"], ["voce", "Criados por mim"], ["fabrica", "Do Primorion"]] as const;
function Piece({ of: o, way, onLeave }: { of: Own; way: Way; onLeave: () => void }) {
  const { state, go, busy } = useApp(), look = useContext(Look), [back, setBack] = useState(false), use = useTheme(), original = useOriginal(), now = o.kind === "theme" && state.settings.colours === o.id, seal = sealOf(o, state), body = bodyOf(o, state);
  const open = () => o.kind === "theme" && o.store && seal === "oficial" ? look(o.store.id) : go(o.kind === "theme" ? `loja/editar-${o.id}` : `${KIND[o.kind][4]}/${o.id}`);
  const icon = o.store && o.kind === "skill" ? { icon: o.store.icon } : {}, came = o.from === "loja" ? "Da Loja" : o.from === "arquivo" ? `De um arquivo${o.author ? `, por ${o.author}` : ""}` : o.from === "voce" ? "Só neste computador" : "Veio com o programa";
  const tags = <><Tag of={o.kind} /><Seal of={seal} />{now && <small className="have t-ok"><Icon name="check" />Em uso</small>}<small>{came}</small></>;
  const deeds = <>{back && <Dialog title={`Voltar ${o.name} ao original?`} onClose={() => setBack(false)}><p>{o.kind === "theme" ? "As cores e os enfeites que você mudou neste tema se perdem. Se quiser guardar, exporte antes." : "Ele volta a ser como é na Loja. A versão de agora continua no histórico."}</p><footer className="row end"><button className="ghost" onClick={() => setBack(false)}>Cancelar</button><button className="primary" disabled={busy} onClick={() => { setBack(false); void original(o); }}>Voltar ao original</button></footer></Dialog>}{o.kind === "theme" && <button className="get" disabled={busy} onClick={() => void use(now ? "" : o.id, o.name)}>{now ? "Deixar de usar" : "Usar"}</button>}{(o.kind !== "theme" || way === "list") && <button className="get plain-get" onClick={open}>{o.kind === "theme" && o.store && seal === "oficial" ? "Ver" : o.kind === "theme" ? "Editar" : "Abrir"}</button>}
      <span className="mine-more">{o.kind === "theme" && way !== "list" && !(o.store && seal === "oficial") && <button className="icon" aria-label={`Editar ${o.name}`} title="Editar" onClick={open}><Icon name="pen" /></button>}{o.kind === "theme" && !now && body && <button className="icon" aria-label={`Experimentar ${o.name}`} title="Experimentar no programa" onClick={() => tryTheme(o.name, body as ColourTheme)}><Icon name="eye" /></button>}{seal === "editado" && modelOf(o) && <button className="icon" aria-label={`Voltar ao original: ${o.name}`} title="Voltar ao original" disabled={busy} onClick={() => setBack(true)}><Icon name="back" /></button>}
        <ExportButton className="icon" kind={o.kind} id={o.id} name={o.name} />{o.from !== "fabrica" && <button className="icon" aria-label={`${leaveWord(o)} ${o.name}`} title={leaveWord(o)} onClick={onLeave}><Icon name="trash" /></button>}</span></>;
  if (way === "list") return <article className="offer line mine-line" aria-label={o.name}><button className="line-open" onClick={open}>{body && <ArtLine kind={o.kind} id={o.id} body={body} {...icon} />}<span><b>{o.name}</b><small>{o.about}</small></span></button><span className="line-tags">{tags}</span><span className="line-do">{deeds}</span></article>;
  return <article className={`card offer mine-card ${KIND[o.kind][3]}`} aria-label={o.name}><button className="offer-open" onClick={open}>{body && <ArtOf kind={o.kind} id={o.id} body={body} {...icon} />}<span className="about"><b>{o.name}</b><span>{o.about}</span></span></button><p className="mine-from">{tags}</p><footer>{deeds}</footer></article>;
}
/** An MCP among the items of the person. */
function McpPiece({ of: m, way }: { of: State["mcps"][number]; way: Way }) {
  const { go } = useApp(), look = useContext(Look), [leaving, setLeaving] = useState(false), offer = MCPS.find(o => mcpHere(o, [m])), about = offer?.summary ?? describeMcp(m.body.name, m.body.target).about, open = () => offer ? look(`mcp:${offer.id}`) : go(`mcps/${m.id}`);
  const tags = <><span className="kind k-mcp">MCP</span>{offer && <Soon />}<small>{offer ? "Da Loja" : "Só neste computador"}</small></>, gone = leaving && <McpLeaving id={m.id} onClose={() => setLeaving(false)} />;
  const deeds = <><button className="get plain-get" onClick={open}>Abrir</button><span className="mine-more"><button className="icon" aria-label={`Desinstalar ${m.body.name}`} title="Desinstalar" onClick={() => setLeaving(true)}><Icon name="trash" /></button></span></>;
  if (way === "list") return <article className="offer line mine-line" aria-label={m.body.name}><button className="line-open" onClick={open}><ArtLine kind="mcp" id={m.id} body={offer ?? MCPS[0]!} /><span><b>{m.body.name}</b><small>{about}</small></span></button><span className="line-tags">{tags}</span><span className="line-do">{deeds}</span>{gone}</article>;
  return <article className="card offer mine-card k-mcp" aria-label={m.body.name}><button className="offer-open" onClick={open}><ArtOf kind="mcp" id={m.id} body={offer ?? MCPS[0]!} /><span className="about"><b>{m.body.name}</b><span>{about}</span></span></button><p className="mine-from">{tags}</p><footer>{deeds}</footer>{gone}</article>;
}
function Mine() {
  const { state, go } = useApp(), [search, setSearch] = useState(""), [kind, setKind] = useState<Shelf | null>(null), [from, setFrom] = useState<(typeof FROM)[number][0]>(""), [leaving, setLeaving] = useState<Own | null>(null), [view, setView] = useView("meus-itens", ["cards", "list"]);
  const all = own(state), found = all.filter(o => plain(`${o.name} ${o.about} ${o.author}`).includes(plain(search.trim())) && (!from || (from === "fora" ? o.from === "loja" || o.from === "arquivo" : o.from === from)));
  // What the person made or brought comes first.
  const rank = { voce: 0, arquivo: 1, loja: 1, fabrica: 2 }, shown = found.filter(o => !kind || o.kind === kind).sort((a, b) => rank[a.from] - rank[b.from]);
  const mcps = state.mcps.filter(m => plain(m.body.name).includes(plain(search.trim())) && (!from || from === (MCPS.some(o => mcpHere(o, [m])) ? "fora" : "voce"))), links = !kind || kind === "mcp" ? mcps : [];
  return <><StudioHead on="loja/meus-itens"><button className="secondary" onClick={() => go("loja/criar-tema")}><Icon name="palette" />Criar tema</button><FromFile label="Importar" className="primary" /></StudioHead>
    <div className="toolbar two-lines"><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar nos meus itens" placeholder="Buscar nos meus itens" value={search} onChange={e => setSearch(e.target.value)} /></label><span className="bar-end"><ViewSwitch views={["cards", "list"]} view={view} onChange={setView} /></span><span className="bar-line">
      <span className="seg" role="group" aria-label="Tipo">{([null, ...SHELVES] as const).map(k => <button key={k ?? ""} className={k ? colour(k) : ""} aria-pressed={kind === k} onClick={() => setKind(k)}>{k ? <PieceLine kind={PIECE[k]} /> : <Icon name="icons" />}{k ? many(k) : "Tudo"} <small>{found.filter(o => !k || o.kind === k).length + (!k || k === "mcp" ? mcps.length : 0)}</small></button>)}</span>
      <span className="bar-end"><Pick label="De onde veio" value={from} onChange={setFrom} options={FROM} /></span></span></div>
    {shown.length + links.length ? <Things way={view}>{shown.map(o => <Piece key={`${o.kind}/${o.id}`} of={o} way={view} onLeave={() => setLeaving(o)} />)}{links.map(m => <McpPiece key={m.id} of={m} way={view} />)}</Things>
      : <div className="card empty"><strong>{search.trim() ? "Nada encontrado" : from === "fora" ? "Você ainda não instalou nada" : from === "voce" ? "Nada criado por você ainda" : "Nada deste tipo aqui"}</strong>{from === "fora" && !search.trim() ? <button className="link" onClick={() => go("loja")}>Ver a Loja</button> : <button className="link" onClick={() => { setSearch(""); setKind(null); setFrom(""); }}>Limpar os filtros</button>}</div>}
    {leaving && <Leaving of={leaving} onClose={() => setLeaving(null)} />}</>;
}
