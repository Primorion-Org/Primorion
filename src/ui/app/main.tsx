import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./app.css";
import "./nova/desk.ts";
import { api, loadState, type State } from "./api.ts";
import { Agents, Mcps, Skills } from "./catalog.tsx";
import { Incidents } from "./operations.tsx";
import { Help } from "./nova/help.tsx";
import { Runs } from "./runs.tsx";
import { AppContext, Dialog, Doubts, sure } from "./ui.tsx";
import { docsAsk, leaveDocs } from "./nova/docs-guard.ts";
import { Workflows } from "./workflows.tsx";
import { Frame, screenOf, TITLES } from "./nova/frame.tsx";
import { isLater, Arrived, Releases } from "./nova/releases.tsx";
import { SettingsPage } from "./nova/settings.tsx";
import { Home } from "./nova/home.tsx";
import { Setup } from "./nova/setup.tsx";
import { isAway, watchAway } from "./nova/away.ts";
import { keepStill } from "./nova/still.ts";
import { keepMenu } from "./nova/menu.ts";
import { SeasonNotice, seasonNow } from "./nova/dress.tsx";
import { ownBar, TitleBar } from "./nova/titlebar.tsx";
import { onTrial, TrialBar, useTrial } from "./nova/trial.tsx";
import { McpConnect } from "./nova/mcp-connect.tsx";
import { Store } from "./nova/store.tsx";
import { Alone, ALONE, FileDoor } from "./nova/installer.tsx";
import { ask, inWindow } from "./nova/titlebar.tsx";
import { Activities } from "./nova/activities.tsx";
import { Tray, TRAY } from "./nova/tray.tsx";
import { paintColours } from "./nova/themes.tsx";
import { useSounds } from "./nova/sounds.tsx";
import { seasonOf } from "../../catalog/seasons.ts";
import { STORE } from "../../catalog/store.ts";
import { Reactivate } from "./nova/ias-reativar.tsx";
import { StudioFlows } from "./nova/studio.tsx";
import { knowImages } from "./nova/images.ts";
import { Panel, Projects } from "./nova/screens.tsx";
import { bringParts } from "./nova/ahead.ts";

declare const UI_VERSION: string;
/** Every screen, one in each line: whoever changes a screen changes only its line. */
const PAGES: Record<string, (id?: string) => ReactElement> = {
  "": id => <Home id={id} />,
  painel: () => <Panel />,
  projetos: id => <Projects id={id} />,
  execucoes: id => <Runs id={id} />,
  erros: id => <Incidents id={id} />,
  workflows: id => <Workflows id={id} />,
  fluxos: () => <StudioFlows />,
  agentes: id => <Agents id={id} />,
  skills: id => <Skills id={id} />,
  mcps: id => <><Mcps id={id?.startsWith("conectar-") ? undefined : id} />{id?.startsWith("conectar-") && <McpConnect id={id.slice(9)} onClose={() => { location.hash = "#/mcps"; }} />}</>,
  loja: id => <Store id={id} />,
  configuracoes: id => <SettingsPage id={id} />,
  diagnostico: id => <SettingsPage id="diagnostico" start={id} />,
  ajuda: () => <Help />,
  novidades: id => <Releases id={id} />,
};
/** The answer that only brings another hour is not drawn again, unless a minute passed or an AI is working: the screens count the time from it. */
const newer = (next: State) => (old: State | null): State => old === next ? next : old && next.now - old.now < 60_000 && next.now >= old.now && !next.runs.some(r => r.working) && JSON.stringify({ ...next, now: 0 }) === JSON.stringify({ ...old, now: 0 }) ? old : next;
/** Asks again every 5 seconds, or every 20 while the person is in another program, and at once when the person comes back. */
function keepFresh(refresh: () => Promise<void>): () => void {
  let turn = 0;
  const timer = setInterval(() => { if (!document.hidden && (!isAway() || ++turn % 4 === 0)) void refresh(); }, 5000), end = watchAway(() => void refresh());
  return () => { clearInterval(timer); end(); };
}
/** What index.html draws while this loads. It goes on, the same, until the first answer, and then fades. */
const first = document.querySelector<HTMLElement>("#root .opening"), OPENING = { html: first?.innerHTML ?? "", scene: first?.dataset.enfeite ?? "off", season: first?.dataset.epoca ?? "", move: first?.dataset.mover ?? "on" };
const Opening = ({ leaving }: { leaving?: boolean }) => <div className={`opening ${leaving ? "leaving" : ""}`} data-enfeite={OPENING.scene} data-epoca={OPENING.season} data-mover={OPENING.move} {...(leaving ? { "aria-hidden": true } : { role: "status" })} dangerouslySetInnerHTML={{ __html: OPENING.html }} />;
/** “system” follows the computer, also when it changes with the Primorion open. */
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const paint = (theme: string | undefined) => { document.documentElement.dataset.theme = theme === "dark" || theme === "light" ? theme : systemDark.matches ? "dark" : "light"; };
paint(document.documentElement.dataset.theme);
const readRoute = () => location.hash.replace(/^#\/?/, "");

/** A window for one thing, the installer or the one beside the clock: the look in use, without the rest of the program. */
function One({ title, wakes, go, children }: { title: string; wakes: string; go: (path: string) => void; children: ReactNode }) {
  const [state, setState] = useState<State | null>(null), [pending, setPending] = useState(0), refresh = useCallback(async () => { try { setState(newer(await loadState())); } catch { /* The next answer brings it. */ } }, []);
  useEffect(() => { void refresh(); const end = keepFresh(refresh); addEventListener(wakes, refresh); if (title) document.title = title; return () => { end(); removeEventListener(wakes, refresh); }; }, []);
  useEffect(() => keepStill(state?.settings.motion), [state?.settings.motion]);
  useEffect(() => { if (!state) return; const season = seasonNow(state)?.id; if (season) document.documentElement.dataset.season = season; else delete document.documentElement.dataset.season; paint(state.settings.theme); paintColours(state.settings, document.documentElement.dataset.theme === "dark", !!season); }, [state]);
  // The window of the program is the one that grows, so the page still fits in it. In the browser, the browser does it.
  const size = state?.settings.size ?? "", sized = useRef("100");
  useEffect(() => { if (!size || size === sized.current || !inWindow()) return; sized.current = size; ask(`tamanho/${size}`); }, [size]);
  const act = async (work: () => Promise<unknown>) => { setPending(n => n + 1); try { await work(); return true; } catch { return false; } finally { await refresh(); setPending(n => n - 1); } };
  return state && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go, setDirty: () => {} }}>{children}</AppContext.Provider>;
}

function Shell() {
  const [state, setState] = useState<State | null>(null);
  const [offline, setOffline] = useState("");
  const [route, setRoute] = useState(readRoute);
  const [stopping, setStopping] = useState(false);
  const [pending, setPending] = useState(0), heldAt = useRef<HTMLElement | null>(null);
  const [toast, setToast] = useState<Readonly<{ bad: boolean; text: string; /** An address that went to the browser: it can be copied, if the browser does not come. */ link?: string }> | null>(null);
  const dirty = useRef<boolean | string>(false);
  const accepted = useRef(route);
  const refresh = useCallback(async () => {
    try { setState(newer(await loadState())); setOffline(""); } catch (e) { setOffline((e as Error).message); }
  }, []);
  useEffect(() => {
    void refresh();
    const end = keepFresh(refresh);
    const onHash = () => {
      const next = readRoute();
      if (next === accepted.current) return;
      if (dirty.current) {
        // The address goes back while the person decides, and the way that was asked is followed after the yes.
        const to = location.hash, go = () => { dirty.current = false; location.hash = to; }; history.replaceState(null, "", `#/${accepted.current}`);
        // The documents ask by themselves: there it is possible to save, or to keep a draft.
        if (docsAsk()) leaveDocs(go); else void sure({ title: "Sair sem salvar?", text: typeof dirty.current === "string" ? dirty.current : "Há alterações que ainda não foram salvas. Se sair agora, elas se perdem.", yes: "Sair sem salvar", no: "Continuar aqui" }).then(ok => { if (ok) go(); });
        return;
      }
      dirty.current = false;
      accepted.current = next;
      setRoute(next);
    };
    const onLeave = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    // In the window of the program, a link goes out by the same way as everything that the page asks to it, and the person is told.
    const onLink = (e: MouseEvent) => {
      const link = inWindow() && (e.target as Element).closest?.<HTMLAnchorElement>("a[target=_blank]");
      if (!link) return;
      e.preventDefault(); window.open(link.href); setToast({ bad: false, text: `Abrindo ${link.hostname} no seu navegador.`, link: link.href });
    };
    addEventListener("click", onLink);
    addEventListener("hashchange", onHash);
    addEventListener("beforeunload", onLeave);
    return () => { end(); removeEventListener("click", onLink); removeEventListener("hashchange", onHash); removeEventListener("beforeunload", onLeave); };
  }, []);
  useEffect(() => { if (toast && !toast.bad) { const t = setTimeout(() => setToast(null), toast.link ? 9000 : 4500); return () => clearTimeout(t); } }, [toast]);
  useSounds(state, refresh); useEffect(() => knowImages(state?.settings.projectImages), [state?.settings.projectImages]);
  // “inicio/c-…” is the Início with a conversation open.
  // The old address of the conversations opens there too, with the list in sight.
  const placeOf = (at: string) => { const [first = "", second] = at.split("/"); return { page: ["inicio", "conversas"].includes(first) ? "" : first, id: first === "conversas" && !second ? "conversas" : second }; };
  // The menu answers to the click at once, and the screen, which takes longer, comes in the next step.
  const late = useDeferredValue(route), { page, id } = placeOf(route), there = placeOf(late);
  const screen = screenOf(there.page, there.id); useLayoutEffect(() => { document.querySelector("main")?.scrollTo(0, 0); }, [screen]);
  // While something is saved, the buttons are off for an instant. They only fade if it takes long: without this, the whole screen blinked at each click.
  useLayoutEffect(() => { const { dataset } = document.documentElement; if (pending) dataset.saving = ""; else delete dataset.saving; }, [pending]);
  useEffect(() => { if (state) return bringParts(); }, [!!state]);
  // After an update, once: functions are presented in a box, and a correction only says that it is in place.
  // Each version presents itself once, in the program or in the browser: the server keeps which one was already seen. Not to who is only starting.
  // Until 0.35.1 each window kept this by itself.
  const [wasHere] = useState(() => { try { return localStorage.getItem("harness-versao-vista") ?? ""; } catch { return ""; } });
  const [closed, setClosed] = useState(false), last = state?.settings.seen ?? "", newcomer = !!state && !last && !state.projects.length && !state.runs.length;
  const fresh = !!state && state.version === UI_VERSION && last !== UI_VERSION && !closed && !newcomer, back = fresh && !!(last || wasHere) && !isLater(UI_VERSION, last || wasHere);
  const seen = () => { setClosed(true); void api("settings", { seen: UI_VERSION }).then(refresh, () => {}); };
  useEffect(() => { if (newcomer || back || (fresh && page === "novidades")) seen(); }, [newcomer, back, fresh, page]);
  const inLoja = page === "loja" && id ? { "criar-tema": "Criar tema", "meus-itens": "Meus itens", temas: "Temas", agentes: "Agentes", skills: "Skills", fluxos: "Fluxos", mcps: "MCPs" }[id] ?? (id.startsWith("editar-") ? "Editar tema" : STORE.find(i => i.id === id)?.title ?? "") : "";
  const title = page === "comecar" ? "Bem-vindo" : id === "meus-itens" ? inLoja : inLoja ? `${inLoja} · Loja` : id === "diagnostico" ? TITLES.diagnostico : TITLES[page] ?? "Início";
  useEffect(() => { document.title = `${title} · Primorion`; }, [title]);
  // While a theme is being tried, only what is painted follows it.
  const trial = useTrial(), painted = onTrial(state, trial);
  useEffect(() => keepStill(state ? state.settings.motion : { auto: "system", still: "off" }[OPENING.move]), [state?.settings.motion]);
  const season = seasonNow(painted)?.id;
  useEffect(() => { const { dataset } = document.documentElement; if (season) dataset.season = season; else delete dataset.season; }, [season]);
  useEffect(() => {
    if (!state) return;
    const apply = () => { paint(state.settings.theme); paintColours(painted!.settings, document.documentElement.dataset.theme === "dark", !!season); };
    apply(); document.documentElement.dataset.density = state.settings.density; document.documentElement.dataset.width = state.settings.width ?? "part"; keepMenu(state.settings.menu);
    systemDark.addEventListener("change", apply);
    return () => systemDark.removeEventListener("change", apply);
  }, [state?.settings.theme, state?.settings.density, state?.settings.width, state?.settings.menu, state?.settings.colours, state?.settings.themes, season, trial]);
  const act = async (work: () => Promise<unknown>, done?: string) => {
    // While it is saved the buttons are off, and one that is off drops the keyboard. It goes back to where the person was.
    const at = document.activeElement as HTMLElement | null; if (at && at !== document.body) heldAt.current = at;
    setPending(n => n + 1);
    setToast(null);
    try { await work(); if (done) setToast({ bad: false, text: done }); return true; }
    catch (e) { setToast({ bad: true, text: (e as Error).message }); return false; }
    finally { await refresh(); setPending(n => n - 1);}
  };
  useEffect(() => { if (pending) return; const at = heldAt.current; heldAt.current = null; if (at?.isConnected && document.activeElement === document.body) at.focus({ preventScroll: true }); }, [pending]);
  // The first opening shows itself once, and only to whoever has nothing here yet.
  const [veil, setVeil] = useState(true), loaded = !!state;
  useEffect(() => { if (!loaded) return; if (!readRoute() && ["", "ia"].includes(state!.settings.setup ?? "") && !state!.projects.length && !state!.runs.length) location.hash = state!.settings.setup ? "#/comecar/ia" : "#/comecar"; const t = setTimeout(() => setVeil(false), 320); return () => clearTimeout(t); }, [loaded]);
  // The screen of before is not drawn again only because the address changed: the light in the menu would wait for it.
  const content = useMemo(() => <>{state ? <AppContext.Provider value={{ state, refresh, act, busy: pending > 0 || !!offline, go: path => { location.hash = `#/${path}`; }, setDirty: d => { dirty.current = d; } }}>{(PAGES[there.page] ?? PAGES[""]!)(there.id || undefined)}</AppContext.Provider> : !offline && <p className="muted">Carregando…</p>}</>, [state, late, pending, offline]);
  // Until the first answer, what index.html already drew stays as it is.
  const working = !state || state.settings.paused ? 0 : state.runs.filter(r => r.working).length, framed = ownBar(state), bar = (framed || state && page !== "comecar") && <TitleBar state={page === "comecar" ? null : painted} page={page} id={id} framed={framed} working={working} onStop={working ? () => setStopping(true) : undefined} />;
  if (!state && !offline) return <>{bar}<Opening /></>;
  const notices = <>{state && state.version !== UI_VERSION && <p className="notice bad" role="alert"><b>Esta tela é da versão {UI_VERSION}, mas o Primorion aberto é {state.version ? `da ${state.version}` : "mais antigo"}.</b> Ela pode mostrar informação errada. Feche o Primorion por completo, abra de novo e recarregue a página.</p>}{state?.settings.paused && <p className="notice warn row" role="status"><span><b>Tudo está parado.</b> Nenhuma IA e nenhum teste rodam até você religar. Os pedidos abertos continuam salvos.</span><button className="primary" disabled={pending > 0 || !!offline} onClick={() => void act(() => api("resume-all", {}), "Pronto para trabalhar. Retome os pedidos quando quiser.")}>Voltar a trabalhar</button></p>}{offline && <p className="notice bad" role="alert">{offline}{state && " Os dados abaixo podem estar desatualizados."}</p>}</>;
  const over = <><Doubts />{bar}{veil && !offline && <Opening leaving />}{pending > 0 && <div className="top-bar" aria-hidden="true"><i /></div>}</>;
  const lost = <>{offline && <p className="notice bad" role="alert">{offline}</p>}</>;
  return <>{over}{page === "comecar" && state ? <AppContext.Provider value={{ state, refresh, act, busy: pending > 0 || !!offline, go: path => { location.hash = `#/${path}`; }, setDirty: () => {} }}>{lost}<Setup start={id === "ia" ? 3 : 0} /></AppContext.Provider> : <Frame page={page} id={id} there={there} state={painted} offline={!!offline} notices={notices} remind={state && !offline && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go: path => { location.hash = `#/${path}`; }, setDirty: () => {} }}><Reactivate small /></AppContext.Provider>}>{content}</Frame>}
    {stopping && state && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go: () => {}, setDirty: () => {} }}><Dialog title="Parar os agentes agora?" onClose={() => setStopping(false)}><div className="stack"><p>As IAs e os testes em andamento são interrompidos agora. A etapa que não terminou é desfeita, e as anteriores ficam salvas. Nada novo começa até você clicar em “Voltar a trabalhar”.</p>
      <footer className="row end"><button className="ghost" onClick={() => setStopping(false)}>Voltar</button><button className="danger" onClick={() => { setStopping(false); void act(() => api("stop-all", {}), "Tudo parado."); }}>Parar os agentes</button></footer></div></Dialog></AppContext.Provider>}
    {state && !offline && !veil && !fresh && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go: path => { location.hash = `#/${path}`; }, setDirty: () => {} }}><Activities page={page} id={id} /></AppContext.Provider>}
    {state && !offline && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go: path => { location.hash = `#/${path}`; }, setDirty: () => {} }}><FileDoor /></AppContext.Provider>}
    {state && !offline && <TrialBar state={state} />}
    {state && !offline && !trial && !fresh && !veil && page !== "comecar" && <AppContext.Provider value={{ state, refresh, act, busy: pending > 0, go: path => { location.hash = `#/${path}`; }, setDirty: () => {} }}><SeasonNotice key={seasonOf(new Date(state.now))?.id ?? ""} /></AppContext.Provider>}
    {fresh && !back && !veil && !offline && !["novidades", "comecar"].includes(page) && <Arrived from={last || wasHere} version={UI_VERSION} onClose={seen} onMore={() => { seen(); location.hash = "#/novidades"; }} />}
    {toast && <div className={`toast ${toast.bad ? "bad" : ""}`} role={toast.bad ? "alert" : "status"} popover="manual" ref={el => { el?.showPopover(); }}><span>{toast.text}</span>{toast.link && <button className="toast-copy" onClick={() => { const link = toast.link!; void navigator.clipboard.writeText(link).then(() => setToast({ bad: false, text: "Endereço copiado." }), () => setToast({ bad: true, text: `Não consegui copiar. O endereço é ${link}` })); }}>Copiar o endereço</button>}<button className="icon" aria-label="Dispensar" onClick={() => setToast(null)}>✕</button></div>}
  </>;
}
createRoot(document.getElementById("root")!).render(ALONE ? <One title="Instalador do Primorion" wakes="primorion-arquivo" go={path => ask(`abrir/${path}`)}><Alone /></One> : TRAY ? <One title="" wakes="primorion-bandeja" go={path => ask(`bandeja/ir/${path}`)}><Tray /></One> : <Shell />);
