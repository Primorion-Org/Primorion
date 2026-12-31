/** The themes of the person: how one is drawn small, chosen, painted on the whole interface and created. */
import { useRef, useState, type CSSProperties } from "react";
import { contrast, corrected, fromPixels, opposite, palette, PARTS, SEASONAL, themeInUse, themesOf, weak, type Colours, type ColourTheme, type SavedTheme } from "../../../catalog/themes.ts";
import { api } from "../api.ts";
import { Lacks, Fold, Input, useApp, Head } from "../ui.tsx";
import { DrawingError, MAX_SVG, readSvg } from "../../../catalog/drawing.ts";
import { miniOf, SLOTS, WARDROBE, wornNew, type Slot, type Wear, type Worn } from "../../../catalog/wear.ts";
import { edgeOf, seasonNow } from "./dress.tsx";
import { Icon, Symbol } from "./icons.tsx";
import { Leaving, leaveWord, own, type Own } from "./own.tsx";
import { isStill } from "./still.ts";
import { Piece } from "./wear.tsx";

/** Paints the theme in use over the one of the Primorion. What a theme of the time of the year paints goes over both. */
export function paintColours(settings: Readonly<Record<string, string | undefined>>, dark: boolean, seasonal: boolean): void {
  const { style } = document.documentElement, body = themeInUse(settings)?.body, all = body && palette(dark ? body.dark : body.light, dark);
  for (const key of Object.keys(palette(BASE.light, false))) { const value = all && !(seasonal && (SEASONAL as readonly string[]).includes(key)) ? all[key] : undefined; if (value) style.setProperty(key, value); else style.removeProperty(key); }
}
export const BASE: ColourTheme = { name: "Primorion", about: "As cores de fábrica.", light: { bg: "#f8fafc", ink: "#0f172a", brand: "#2563eb", card: "#ffffff" }, dark: { bg: "#1b1c1e", ink: "#dcdee1", brand: "#3b6fe8", card: "#26282b" } };

/** The first page, small, in the colours of a theme. The large one also wears its pieces, and they move. */
export function Sample({ body, dark, large = false, folded = false }: { body: ColourTheme; dark: boolean; large?: boolean; /** With the menu closed: only the drawings, and the one that stays there. */ folded?: boolean }) {
  const { state } = useApp(), wear = large ? body.wear ?? {} : {}, still = isStill(state.settings.motion), edge = edgeOf(wear.card), alone = folded ? miniOf(wear) : undefined;
  const put = (slot: Slot) => wear[slot] && <Piece slot={slot} worn={wear[slot]!} still={still} />;
  return <span className={`sample ${large ? "large stage" : ""} ${wear.crowd ? "with-crowd" : ""} ${folded ? "bon-folded" : ""} ${edge.className}`} style={{ ...palette(dark ? body.dark : body.light, dark), ...edge.style } as CSSProperties} aria-hidden="true">
    <span className="s-menu"><span className="s-logo"><Symbol />{put("logo")}<i /></span>{!folded && put("garland")}<i className="on" /><i /><i /><i /><i />{!folded ? put("side") : alone && <Piece slot="mini" worn={alone} still={still} />}</span>
    <span className="s-page">{put("air")}{put("crowd")}<span className="s-hero">{large ? <b>O que vamos fazer hoje?</b> : <i className="s-title" />}<span className="s-ask"><i /><em>{large && "Conferir"}</em></span></span>
      <span className="s-cards">{[0, 1].map(n => <span key={n}>{large ? <b>{["Loja Aurora", "Central de notas"][n]}</b> : <i className="s-name" />}<i />{large && <u>{["Aprovar o resultado", "Testes, etapa 3 de 5"][n]}</u>}</span>)}</span></span></span>;
}
export const isDark = () => document.documentElement.dataset.theme === "dark";
/** For the preview: the menu open or closed. */
export const Folded = ({ on, set }: { on: boolean; set: (on: boolean) => void }) => <span className="seg" role="group" aria-label="Menu aberto ou recolhido"><button type="button" aria-pressed={!on} onClick={() => set(false)}>Menu aberto</button><button type="button" aria-pressed={on} onClick={() => set(true)}>Recolhido</button></span>;
export function Sides({ dark, set }: { dark: boolean; set: (dark: boolean) => void }) {
  return <span className="seg" role="group" aria-label="Claro ou escuro"><button type="button" aria-pressed={!dark} onClick={() => set(false)}>No claro</button><button type="button" aria-pressed={dark} onClick={() => set(true)}>No escuro</button></span>;
}
export const Swatches = ({ of }: { of: Colours }) => <ul className="swatches">{(Object.entries(PARTS) as [keyof Colours, string][]).map(([key, label]) => <li key={key}><i style={{ background: of[key] }} /><span><b>{label}</b><small>{of[key].toUpperCase()}</small></span></li>)}</ul>;
export function useTheme() {
  const { act } = useApp();
  return (id: string, name: string) => act(() => api("settings", { colours: id }), id ? `Usando o tema ${name}.` : "Cores do Primorion de volta.");
}

/** Aparência: the theme in use, among the ones that are here, and how each one leaves. */
export function ColourSettings() {
  const { state, go, busy } = useApp(), use = useTheme(), mine = themesOf(state.settings), now = state.settings.colours ?? "", [leaving, setLeaving] = useState<Own | null>(null), owns = own(state).filter(o => o.kind === "theme");
  return <Fold id="conf-cores" title="Tema" note="Cores e enfeites. Todo tema tem um lado claro e um escuro." action={<button className="secondary" onClick={() => go("loja/criar-tema")}><Icon name="plus" />Criar tema</button>}><div className="theme-picks" role="group" aria-label="Tema de cores">
    {[{ id: "", body: BASE } as Pick<SavedTheme, "id" | "body">, ...mine].map(t => { const o = owns.find(x => x.id === t.id); return <div key={t.id} className={`theme-pick ${now === t.id ? "on" : ""}`}><button className="pick-it" aria-pressed={now === t.id} disabled={busy} onClick={() => void use(t.id, t.body.name)}><Sample body={t.body} dark={isDark()} /><b>{t.body.name}{now === t.id && <Icon name="check" />}</b></button>
      <span className="pick-do">{o ? <><button className="icon" aria-label={`Editar ${t.body.name}`} title="Editar" onClick={() => go(`loja/editar-${t.id}`)}><Icon name="pen" /></button><button className="icon" aria-label={`${leaveWord(o)} ${t.body.name}`} title={leaveWord(o)} onClick={() => setLeaving(o)}><Icon name="trash" /></button></> : <small>De fábrica</small>}</span></div>; })}</div>
    <div className="row"><button className="secondary" onClick={() => go("loja/temas")}><Icon name="store" />Mais na Loja</button></div>{leaving && <Leaving of={leaving} onClose={() => setLeaving(null)} />}</Fold>;
}

const pixels = async (file: File): Promise<Uint8ClampedArray> => {
  const picture = await createImageBitmap(file), canvas = document.createElement("canvas"), side = 72;
  canvas.width = side; canvas.height = side;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!; pen.drawImage(picture, 0, 0, side, side); picture.close();
  return pen.getImageData(0, 0, side, side).data;
};
const LEVELS = { much: ["Poucas", "Médio", "Muitas"], pace: ["Calmo", "Normal", "Rápido"] } as const;
/** The piece as it is, small and still, so that the choice is made by looking. */
const Thumb = ({ slot, worn }: { slot: Slot; worn: Worn }) => { const edge = slot === "card" ? edgeOf(worn) : null; return <span className={`pick-art a-${slot} ${edge ? `stage ${edge.className}` : ""}`} style={edge?.style} aria-hidden="true">{edge ? <i className="s-hero" /> : <Piece slot={slot} worn={{ ...worn, much: 2 }} still />}</span>; };
/** The refusal may be under the fold: it comes to the screen by itself, once. */
const toView = (it: HTMLElement | null) => { it?.scrollIntoView({ block: "nearest" }); };
/** One place of the program: which piece goes there and, once there is one, how it is. */
function WearRow({ slot, worn, given, brand, put }: { slot: Slot; worn: Worn | undefined; /** Who comes by itself, from the landscape, while the person does not choose. */ given?: Worn | undefined; brand: string; put: (worn: Worn | undefined) => void }) {
  const { name, about, pieces } = WARDROBE[slot], offer = worn && pieces[worn.piece], own = Object.entries(pieces).find(([, p]) => p.own)?.[0], file = useRef<HTMLInputElement>(null), [fault, setFault] = useState("");
  const seg = (key: "much" | "pace", label: string) => <span>{label}<span className="seg" role="group" aria-label={`${name}: ${label.toLowerCase()}`}>{([1, 2, 3] as const).map(n => <button key={n} type="button" aria-pressed={worn![key] === n} onClick={() => put({ ...worn!, [key]: n })}>{LEVELS[key][n - 1]}</button>)}</span></span>;
  // How it was stays when the person tries another piece; the second tone belongs to each one.
  const pick = (id: string) => { const p = pieces[id]!, { second: _, drawing: __, ...was } = worn ?? wornNew(id); setFault(""); put({ ...was, piece: id, ...(p.tint ? {} : { colour: "" }), ...(p.moves ? {} : { still: false }) }); };
  const bring = async (from: File) => { try { if (from.size > MAX_SVG * 2) throw new DrawingError("Este desenho é grande demais. O limite é 60 KB."); const drawing = readSvg(await from.text()), { second: _, ...was } = worn ?? wornNew(own!); setFault(""); put({ ...was, piece: own!, still: false, drawing }); } catch (e) { setFault(e instanceof DrawingError ? e.message : "Não consegui abrir este arquivo."); } };
  const ready = Object.entries(pieces).filter(([, p]) => !p.own && !p.none), none = Object.entries(pieces).find(([, p]) => p.none)?.[0], groups = [...new Set(ready.map(([, p]) => p.group))];
  const colour = (key: "colour" | "second", label: string, now: string, first: string, back: string) => <span><label>{label}<input type="color" aria-label={`${label}: ${name}`} value={now || first} onChange={e => put({ ...worn!, [key]: e.target.value })} /></label>{now ? <button type="button" className="link" onClick={() => put(key === "colour" ? { ...worn!, colour: "" } : (({ second: _, ...rest }) => rest)(worn!))}>{back}</button> : key === "colour" && <small className="muted">A do tema</small>}</span>;
  return <section className="wear-row"><header><p className="muted">{about}</p></header>
    <div className="wear-fine"><b>{offer ? offer.name : given ? `${pieces[given.piece]!.name}, o da paisagem` : "Nada escolhido"}</b>{!worn || !offer || !(offer.tint || offer.moves) ? <p className="muted">{offer?.none ? "O menu recolhido fica sem ninguém." : offer ? "Este desenho não tem o que ajustar." : "Escolha um desenho abaixo. As opções dele aparecem aqui."}</p> : <div>{offer.tint && colour("colour", "Cor", worn.colour, brand, "Usar a do tema")}{offer.two && colour("second", "Segunda cor", worn.second ?? "", offer.two, "Voltar à original")}
      {slot === "air" && <>{seg("much", "Quantidade")}{seg("pace", "Velocidade")}</>}
      {offer.moves && <span className="seg" role="group" aria-label={`${name}: movimento`}><button type="button" aria-pressed={!worn.still} onClick={() => put({ ...worn, still: false })}>Animado</button><button type="button" aria-pressed={worn.still} onClick={() => put({ ...worn, still: true })}>Parado</button></span>}</div>}</div>
    <div role="group" aria-label={name} className="wear-groups"><div className="wear-picks"><button type="button" aria-pressed={!worn} onClick={() => { setFault(""); put(undefined); }}>{given ? <Thumb slot={slot} worn={given} /> : <span className="pick-art none" aria-hidden="true" />}{given ? "O da paisagem" : "Nada"}</button>
      {none && (given || worn?.piece === none) && <button type="button" aria-pressed={worn?.piece === none} onClick={() => pick(none)}><span className="pick-art none" aria-hidden="true" />Nenhum</button>}      {own && <button type="button" aria-pressed={worn?.piece === own} onClick={() => file.current?.click()}>{worn?.drawing ? <Thumb slot={slot} worn={worn} /> : <span className="pick-art none" aria-hidden="true"><Icon name="upload" /></span>}{worn?.drawing ? "Trocar o desenho" : "Enviar um desenho"}</button>}</div>
      {own && <div className="wear-own">{fault && <p key={fault} ref={toView} className="notice bad" role="alert"><b>Não usei esse desenho.</b> {fault}</p>}<small className="muted">O desenho é um arquivo SVG, só com formas simples. O Primorion guarda as formas, e não o arquivo.</small></div>}
      {groups.map((g, i) => { const inside = ready.filter(([, p]) => p.group === g); return <details key={g} className="more-part" open={worn ? inside.some(([id]) => id === worn.piece) || i === 0 : i === 0}><summary><span><b>{g}</b><small>{inside.length === 1 ? "1 desenho" : `${inside.length} desenhos`}{worn && inside.some(([id]) => id === worn.piece) ? `, em uso: ${offer!.name}` : ""}</small></span></summary><div className="wear-picks">{inside.map(([id, p]) => <button key={id} type="button" aria-pressed={worn?.piece === id} onClick={() => pick(id)}><Thumb slot={slot} worn={worn?.piece === id ? worn : { ...wornNew(id), colour: p.tint ? worn?.colour ?? "" : "" }} />{p.name}</button>)}</div></details>; })}</div>
    {own && <input ref={file} type="file" accept=".svg,image/svg+xml" hidden aria-label={`${name}: arquivo do desenho`} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void bring(f); }} />}</section>;
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(", ");
/** A colour, by the picker or by its code, pasted with or without the #. */
function ColourField({ label, where, value, onChange }: { label: string; where: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState<string | null>(null), read = (t: string) => { const h = t.trim().replace(/^#/, ""); return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toLowerCase()}` : /^[0-9a-f]{3}$/i.test(h) ? `#${[...h.toLowerCase()].map(c => c + c).join("")}` : ""; }, wrong = text !== null && !!text.trim() && !read(text);
  return <div className="colour-field"><input type="color" aria-label={`${label}, ${where}`} title="Escolher a cor" value={value} onChange={e => { setText(null); onChange(e.target.value); }} /><div><b>{label}</b><small>{wrong ? <span className="t-bad">Use um código como #1F6B45</span> : `RGB ${rgb(value)}`}</small></div>
    <input type="text" aria-label={`Código da cor: ${label}`} title="Cole aqui o código da cor" maxLength={9} spellCheck={false} value={text ?? value.toUpperCase()} aria-invalid={wrong} onFocus={e => e.target.select()} onChange={e => { setText(e.target.value); const hex = read(e.target.value); if (hex) onChange(hex); }} onBlur={() => setText(null)} /></div>;
}
/** Creating or changing a theme: four colours for each side and a piece for each place, seen on the spot. */
export function ThemeMaker({ id }: { id?: string | undefined }) {
  const { state, act, busy, go, setDirty } = useApp(), old = themesOf(state.settings).find(t => t.id === id), start = old?.body ?? themeInUse(state.settings)?.body ?? BASE;
  const [name, setName] = useState(old?.body.name ?? ""), [about, setAbout] = useState(old?.body.about ?? "");
  const [colours, setColours] = useState({ light: start.light, dark: start.dark }), [wear, setWear] = useState<Wear>(start.wear ?? {}), [slot, setSlot] = useState<Slot>("air"), [dark, setDark] = useState(isDark), [fault, setFault] = useState(""), [folded, setFolded] = useState(false);
  // While the person only touched one side, the other follows it.
  const [own, setOwn] = useState({ light: !!old, dark: !!old });
  const picture = useRef<HTMLInputElement>(null), side = dark ? "dark" : "light", other = dark ? "light" : "dark", now = colours[side], body = { name, about, ...colours, wear }, problems = weak(now);
  const put = (next: Colours) => { setDirty(true); setOwn({ ...own, [side]: true }); setColours({ ...colours, [side]: next, ...(own[other] ? {} : { [other]: opposite(next, !dark) }) } as typeof colours); };
  const save = async (use: boolean) => { let saved: SavedTheme | undefined; if (await act(async () => { saved = await api<SavedTheme>("themes", { id: old?.id ?? null, body }); if (use) await api("settings", { colours: saved.id }); }, use ? "Tema salvo e em uso." : "Tema salvo em Meus itens.")) { setDirty(false); go("loja/meus-itens"); } };
  return <><Head icon="palette" title={old ? "Editar tema" : "Criar tema"} sub="Escolha as cores e os enfeites. O Primorion cuida para tudo continuar legível." />
    <div className="maker"><div className="stack"><section className="card"><div className="row maker-side"><div><h2>Cores {dark ? "no escuro" : "no claro"}</h2><small className="muted">Todo tema tem os dois lados, porque quem usa pode trocar o modo. Escolha as cores de um, e o outro acompanha.</small></div></div>
      <div className="row from-picture"><button className="secondary" onClick={() => picture.current?.click()}><Icon name="icons" />Tirar as cores de uma imagem</button><small>A imagem não sai do seu computador.</small>
        <input ref={picture} type="file" accept="image/*" hidden aria-label="Imagem para tirar as cores" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) pixels(file).then(p => { setColours(fromPixels(p)); setOwn({ light: true, dark: true }); setDirty(true); setFault(""); }, () => setFault("Não consegui ler esta imagem. Tente um PNG ou JPG.")); }} /></div>
      {fault && <p className="notice bad" role="alert">{fault}</p>}
      <div className="colour-fields">{(Object.entries(PARTS) as [keyof Colours, string][]).map(([key, label]) => <ColourField key={`${side}-${key}`} label={label} where={dark ? "no escuro" : "no claro"} value={now[key]} onChange={hex => put({ ...now, [key]: hex })} />)}</div>
      {problems.length > 0 ? <div className="notice warn row"><span>{problems.join(" ")}</span><button className="secondary" onClick={() => put(corrected(now))}>Corrigir para mim</button></div> : <p className="have t-ok"><Icon name="check" />Dá para ler bem: contraste {contrast(now.ink, now.bg).toFixed(1).replace(".", ",")} de 21.</p>}
      {!own[other] && <small className="muted">O lado {dark ? "claro" : "escuro"} acompanha este até você mexer nele.</small>}</section>
      <section className="card"><div className="row maker-side"><div><h2>Enfeites</h2><small className="muted">Escolha um lugar e veja na prévia. Nenhum é obrigatório.</small></div>{Object.keys(wear).length > 0 && <button className="link" onClick={() => { setWear({}); setDirty(true); }}>Tirar todos</button>}</div>
        {seasonNow(state) && <p className="notice info">O tema de {seasonNow(state)!.name} está por cima agora. Os seus enfeites aparecem quando ele acabar, ou onde você esconder os dele em <a href="#/configuracoes/animacoes">Animações</a>.</p>}
        <div className="wear-slots" role="tablist" aria-label="Lugares do tema">{SLOTS.map(at => <button key={at} type="button" role="tab" aria-selected={slot === at} onClick={() => { setSlot(at); if (at === "mini") setFolded(true); else if (at === "side" || at === "garland") setFolded(false); }}><b>{WARDROBE[at].name}</b><small>{wear[at] ? WARDROBE[at].pieces[wear[at]!.piece]!.name : at === "mini" && miniOf(wear) ? "O da paisagem" : "Nada"}</small></button>)}</div>
        <WearRow key={slot} slot={slot} worn={wear[slot]} given={slot === "mini" ? miniOf({ ...wear.side ? { side: wear.side } : {} }) : undefined} brand={now.brand} put={worn => { setDirty(true); setWear(old => { const { [slot]: _, ...rest } = old; return worn ? { ...rest, [slot]: worn } : rest; }); }} /></section></div>
      <section className="card maker-see"><div className="row maker-side"><h2>Prévia {dark ? "no escuro" : "no claro"}</h2><Folded on={folded} set={setFolded} /></div><Sample body={body} dark={dark} large folded={folded} />
        <div className="side-picks" role="group" aria-label="Qual lado você está mudando">{([[false, "No claro"], [true, "No escuro"]] as const).map(([d, label]) => <button key={label} type="button" aria-label={label} aria-pressed={dark === d} onClick={() => setDark(d)}><Sample body={body} dark={d} /><span><b>{label}</b><small>{dark === d ? "Você está mudando este" : own[d ? "dark" : "light"] ? "Clique para mudar" : "Acompanha o outro"}</small></span></button>)}</div>
        <Input label="Nome do tema" value={name} onChange={v => { setName(v); setDirty(true); }} max={60} placeholder="Ex.: Tarde de chuva" /><Input label="Uma frase sobre ele" hint="Opcional. Aparece para quem receber o tema." value={about} onChange={v => { setAbout(v); setDirty(true); }} max={200} />
        <footer className="row end"><button className="ghost" onClick={() => { setDirty(false); go("loja/meus-itens"); }}>Cancelar</button><Lacks of={[!name.trim() && "Nome do tema"]} /><button className="secondary" disabled={busy || !name.trim()} onClick={() => void save(false)}>Salvar</button><button className="primary" disabled={busy || !name.trim()} onClick={() => void save(true)}>Salvar e usar</button></footer></section></div></>;
}
