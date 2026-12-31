/**
 * Local operations server: JSON API plus the built interface, on loopback.
 * Simulation touches nothing. Real runs start Claude Code on a separate branch,
 * only with the evidence, project consent and decisions required by RunService.
 */
import { redactSecrets } from "../telemetry/secrets.ts";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Catalog, CatalogError, choice, record, text, type Kind } from "../catalog/registry.ts";
import { ProjectPathError, readProjectContext, resolveProjectRoot } from "../context/project-reader.ts";
import { projectParts, slugify } from "../catalog/parts.ts";
import { exportItem, installItem, MAX_ITEM, readItem, type ItemKind } from "../catalog/items.ts";
import { ModuleAdvisor, RequestAdvisor } from "../core/runs/module-advisor.ts";
import { RealExecutor } from "../core/runs/real-executor.ts";
import { RunService, type Run, type Stage } from "../core/runs/run-service.ts";
import { Chats } from "../chat/chats.ts";
import { Attachments } from "../chat/anexos.ts";
import { closedFolders, programs } from "../chat/talker.ts";
import { knownFacts } from "../chat/rapida.ts";
import { Copies } from "../chat/copia.ts";
import { sweepLeftovers } from "../execution/leftovers.ts";
import { Awake } from "../chat/acordado.ts";
import { AiError, KeyedAis, TalkSettings } from "../chat/keyed.ts";
import { usageOf } from "../chat/usage.ts";
import { Ollama } from "../chat/ollama.ts";
import type { KeyedAi } from "../chat/providers.ts";
import { AiKeys } from "../integrations/keys.ts";
import { Quota } from "../integrations/quota.ts";
import { ProjectImages, projectRoutes } from "./routes/projects.ts";
import { aiRoutes } from "./routes/ais.ts";
import { bancoRoutes } from "./routes/bancos.ts";
import { Bancos } from "../bancos/bancos.ts";
import { bankGate } from "../bancos/conversa.ts";
import { systemVault } from "../bancos/cofre.ts";
import { isInstalling, ofChat, ofInstall, ofProof, ofRun, ofTalk, Sounds, type Going, type Order } from "./sounds.ts";
import { SOUND_IDS } from "../catalog/sounds.ts";
import { activeWorkflow } from "../workflows/definition.ts";
import { SCENARIOS } from "../core/runs/simulation.ts";
import { detectTests, TEST_PRESETS } from "../catalog/test-commands.ts";
import { AIS } from "../catalog/ais.ts";
import { chooseFolder, openIn, type OpenIn } from "../integrations/desktop.ts";
import { createFolder, lookInside, places } from "../integrations/folders.ts";
import { workspaceFile } from "../integrations/workspace.ts";
import { Documents } from "../integrations/documents.ts";
import { createBackup, MAX_BACKUP, restoreBackup } from "../catalog/backup.ts";
import { motionOf, sceneOf, scenesOf, seasonOf } from "../catalog/seasons.ts";
import { Environment, Interrupted, INSTALL_KINDS, type Testable, VERIFIABLE, type Verifiable } from "../diagnostics/environment.ts";
import { isPlainFolder } from "../integrations/git/folder.ts";
import { mcpHere, mcpOffer } from "../catalog/mcps.ts";
import { McpConnections, McpError } from "../integrations/mcp/connections.ts";
import { McpVault, systemSeal, type Seal } from "../integrations/mcp/secrets.ts";
import { discoverMcps } from "../integrations/mcp/discover.ts";
import { GitError, initializeRepository, inspectRepository } from "../integrations/git/workspace.ts";
import { Incidents } from "../learning/incidents.ts";
import { gitSource, Updates, type Source, type UpdateChoice } from "../integrations/updates/updates.ts";
import { openDatabase, transaction } from "../persistence/database.ts";
import { KeyError, McpKeys } from "../mcp-proprio/keys.ts";
import { mcpRoutes } from "./routes/mcp.ts";
import { bringFormerData, operationalDatabasePath } from "../persistence/locations.ts";

const MAX_BODY = 4 * 1024 * 1024, /* 10 MB, as text of base 64. */ MAX_ATTACHED = 14 * 1024 * 1024;
/** What another AI sends in one call. The largest that the tools promise to take is 20 answers of 2,000 letters, at 3 bytes each. */
const MAX_CALL = 256 * 1024;
const ASSETS: Record<string, readonly [string, string]> = {
  "/": ["index.html", "text/html"], "/index.html": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"], "/app.css": ["app.css", "text/css"],
};
/** The pieces of the interface that a screen loads only when it opens. */
const PART = /^parte-[\w-]+\.js$/;
const PACKAGE = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string; teste?: number }, VERSION = PACKAGE.version;
/** Which code this program was made of. Nothing for who runs the folder of the code. */
const MADE = (() => { try { const m = JSON.parse(readFileSync(new URL("../../montagem.json", import.meta.url), "utf8")) as { commit?: string; at?: string; clean?: boolean }; return `${String(m.commit ?? "").slice(0, 7) || "sem commit"}${m.clean === false ? ", com mudanças" : ""}, ${new Date(m.at ?? 0).toLocaleString("pt-BR")}`; } catch { return ""; } })();
/** The number only changes when a version is published. Until then a build says that it is a test, and which one. */
const BUILD = VERSION + (PACKAGE.teste ? `-teste.${PACKAGE.teste}` : "");
/** Kept from the first load, so a new build on disk only takes effect on restart, together with its server. */
const assets = new Map<string, Buffer>();
/** What the run waits from the person, and in which of its steps it is. */
function standing(run: Pick<Run, "state" | "node">, snapshot: Run["snapshot"], asking: boolean, stages: readonly Stage[], toApply: boolean, working: boolean) {
  const steps = activeWorkflow(snapshot.workflow).nodes.filter(n => ["agent", "gate", "review", "approval"].includes(n.kind)), here = steps.findIndex(n => n.id === run.node);
  // Stopped in “Pausar”, which is not a step of the work: what the person sees is the last one that worked.
  const last = stages.findLast(s => steps.some(n => n.id === s.nodeId))?.nodeId, at = here < 0 && run.state === "BLOCKED" ? steps.findIndex(n => n.id === last) : here;
  const waits = toApply ? "apply" as const : run.state === "PENDING" ? "start" as const : run.state === "BLOCKED" ? (asking ? "questions" as const : "attention" as const) : run.state !== "AWAITING_APPROVAL" ? (working || ["COMPLETED", "CANCELLED"].includes(run.state) ? null : "resume" as const)
    : steps[at]?.kind === "gate" ? "checks" as const : snapshot.agents.find(a => a.id === stages.findLast(s => s.kind === "agent")?.agentId)?.design ? "design" as const : "result" as const;
  return { waits, step: at < 0 ? null : [at + 1, steps.length] as const, ...(at >= 0 && here < 0 ? { nodeName: steps[at]!.name } : {}) };
}
const assetsDir = fileURLToPath(new URL("../ui/dist/app/", import.meta.url));

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function json(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}

/** The mark is made of the whole answer, except the hour, so nothing that changed can be left out. Who already has it receives only the hour. */
function stateAnswer(res: ServerResponse, state: Readonly<{ now: number }>, has: string | string[] | undefined): void {
  const mark = createHash("sha256").update(JSON.stringify({ ...state, now: 0 })).digest("base64url"), headers = { "X-Primorion-Marca": mark, "X-Primorion-Agora": String(state.now) };
  if (has === mark) { res.writeHead(304, headers); return void res.end(); }
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...headers }); res.end(JSON.stringify(state));
}

async function readBody(req: IncomingMessage, limit = MAX_BODY, tooMuch = "Conteúdo acima do limite."): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new HttpError(415, "Envie application/json.");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    // The rest is read and dropped, so the browser receives the reason instead of a closed connection.
    if (size > limit) parts.length = 0; else parts.push(Buffer.from(chunk));
  }
  if (size > limit) throw new HttpError(413, tooMuch);
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new HttpError(400, "JSON inválido."); }
}

/** The half of the key that confirms an update. Without it, no update is accepted. */
const ownerKey = () => { try { return readFileSync(new URL("../../programa/chave-publica.pem", import.meta.url), "utf8"); } catch { return null; } };

/** The Diagnóstico names the program, and the rest names the AI. */
const aiOf = (tool: Verifiable) => tool === "claude" ? "claude-code" as const : tool;

export type ServerOptions = Readonly<{ /** For the tests: the databases, with a safe and a DBFlux of pretend. */ bancos?: Bancos; port?: number; databasePath?: string; clock?: () => number; real?: RealExecutor; open?: typeof openIn; choose?: typeof chooseFolder; environment?: Partial<ConstructorParameters<typeof Environment>[0]>; updates?: Readonly<{ source: Source; key: string | null }>; /** Opens the installer after the server has ended. Given only by the desktop program. */ onUpdate?: (file: string) => void; /** The version that waits for the person, or none. */ onNews?: (version: string) => void; /** Told each time that the agents are stopped or let work again, by any window. */ onPaused?: (paused: boolean) => void; /** Told after a change. Given only by the desktop program, which then offers its own choices on the screen. */ onSettings?: (settings: Record<string, string>) => void; /** Only for the tests that change the state on its way to the page: it always goes whole. */ wholeState?: boolean; /** Only for the tests: the seal of the keys, the services and the Ollama imitated on this computer. */ ais?: Readonly<{ seal?: Seal; list?: readonly KeyedAi[]; ollama?: string; memory?: () => Readonly<{ total: number; free: number }> }>; /** The seal of the secrets, the list and the connection of the MCPs. Given only by the tests. */ mcps?: Readonly<{ seal?: ConstructorParameters<typeof McpVault>[1] }> & Partial<Pick<ConstructorParameters<typeof McpConnections>[0], "offers" | "test">>; /** Plays a sound, also with the window hidden. Given only by the desktop program: without it, a page plays. */ onSound?: (order: Order) => void; /** What is being ended, in words. */ onEnding?: (step: string) => void; /** The page brings its key with it, for whoever asks. Given only by the tests of the screens. */ keyInPage?: boolean }>;

export async function startServer(options: ServerOptions = {}) {
  const clock = options.clock ?? Date.now;
  const databasePath = options.databasePath ?? operationalDatabasePath();
  // One server per database: two of them would each treat the other's work as interrupted. Before anything else, because opening may change the format of the file.
  if (path.isAbsolute(databasePath)) mkdirSync(path.dirname(databasePath), { recursive: true });
  const lock = new DatabaseSync(`${databasePath}.owner`);
  try { lock.exec("PRAGMA busy_timeout=0; BEGIN EXCLUSIVE"); } catch { lock.close(); throw new Error("O Primorion já está aberto com este banco."); }
  const db = (() => { try { return openDatabase(databasePath); } catch (error) { lock.close(); throw error; } })();
  try {
    const real = options.real ?? new RealExecutor();
    const catalog = new Catalog(db, clock);
    catalog.seed();
    const incidents = new Incidents(db, clock);
    const runs = new RunService(db, catalog, incidents, clock, real);
    runs.recover();
    const documents = new Documents(() => path.join(databasePath === ":memory:" ? path.join(tmpdir(), `primorion-${process.pid}`) : path.dirname(databasePath), "documentos"), clock);
    // The AIs that only converse. What the person set and the count of the quota stay beside the database, and the keys in the safe of Windows.
    const beside = databasePath === ":memory:" ? path.join(tmpdir(), `primorion-${process.pid}`) : path.dirname(databasePath), talking = new TalkSettings(path.join(beside, "ias-conversa.json"));
    const keyed = new KeyedAis({ keys: new AiKeys(path.join(beside, "chaves-ia"), options.ais?.seal ?? systemSeal()), settings: talking, quota: new Quota(path.join(beside, "cota-ias.json"), clock), clock, paused: () => catalog.isPaused(), ...(options.ais?.list ? { list: options.ais.list } : {}) });
    const ollama = new Ollama({ settings: talking, paused: () => catalog.isPaused(), ...(options.ais?.ollama ? { base: options.ais.ollama } : {}), ...(options.ais?.memory ? { memory: options.ais.memory } : {}) }), talk = aiRoutes({ keyed, ollama, catalog, clock, usage: () => usageOf(db, [...programs(catalog, real), ...keyed.talkers(), ...ollama.talkers()], clock()) });
    const advisor = new ModuleAdvisor(catalog, real), helper = new RequestAdvisor(catalog, real), copies = new Copies(catalog, real, clock), chats = new Chats(db, catalog, runs, () => [...programs(catalog, real, copies), ...keyed.talkers(), ...ollama.talkers()], clock);
    const attachments = new Attachments(databasePath === ":memory:" ? path.join(tmpdir(), `primorion-anexos-${process.pid}`) : path.join(path.dirname(databasePath), "anexos"), clock); chats.files = attachments;
    chats.recover(closedFolders(real));
    copies.sweep();
    // What a fall left in the temporary folder, with the text of a request inside. Only in the real program: a test never cleans the computer.
    if (databasePath !== ":memory:" && !options.real) void sweepLeftovers();
    const awake = new Awake(() => real.programs(), () => catalog.isPaused());
    chats.facts = () => knownFacts({ catalog, runs, real, talkers: () => chats.list().ais, waits: run => standing(run, run.snapshot, run.state === "BLOCKED" && !!runs.questions(run.id).length, runs.stages(run.id), runs.waiting(run), runs.isWorking(run.id)).waits });
    // The databases that the person connected. The password of each goes to the safe that the DBFlux reads, and never stays here.
    const bancos = options.bancos ?? new Bancos({ folder: beside, vault: systemVault(), clock }), banks = bancoRoutes(bancos, () => catalog.isPaused(), () => programs(catalog, real, copies).filter(t => t.bridges).map(t => ({ id: t.id, name: t.name })));
    const gate = bankGate(bancos, { room: closedFolders(real), stamp: () => BUILD, talkers: () => programs(catalog, real, copies) });
    chats.bank = gate.hook; bancos.gate ??= gate;
    /** The other AIs of the person. Their keys open one route only, and the key of the page does not open that one. */
    const own = mcpRoutes({ catalog, runs, incidents, keys: new McpKeys(db, clock), clock, dataFolder: path.dirname(databasePath), workspaces: real.workspaces.at, ready: () => real.availability() });
    const images = new ProjectImages(path.join(beside, "imagens-de-projeto"), catalog), folders = projectRoutes({ catalog, images, clock });
    const token = randomBytes(32).toString("hex");
    const expected = Buffer.from(`Bearer ${token}`);
    /**
     * The page does not bring the key: any program of this computer, or another person using it, could ask for the page. Who opens
     * the Primorion receives an address with an entrance, that serves once and becomes the key. One given to the desktop program
     * waits as long as needed; from the moment it leaves for a browser, in a command that others may read, it has two minutes.
     * This does not stop a program that runs as the person and looks inside the browser or the memory of the Primorion.
     */
    const entrances = new Map<string, number>();
    const newEntrance = () => { const code = randomBytes(16).toString("hex"); if (entrances.size >= 50) entrances.delete(entrances.keys().next().value!); entrances.set(code, Infinity); return code; };
    const left = (code: string) => { if (entrances.has(code)) entrances.set(code, clock() + 120_000); };
    const enter = (code: unknown) => { const until = typeof code === "string" ? entrances.get(code) : undefined; entrances.delete(String(code)); if (until === undefined || until < clock()) throw new HttpError(401, CLOSED); return { token }; };
    const CLOSED = options.onSettings ? "Por segurança, esta página só abre pelo Primorion. Clique com o botão direito no ícone dele, perto do relógio, e escolha “Abrir no navegador”." : "Por segurança, esta página só abre pelo endereço que o terminal mostra. Aperte Enter no terminal do Primorion para receber outro.";

    real.isOff = engine => catalog.isOff(engine);
    real.isApproved = engine => catalog.isApproved(engine);
    real.accounts.keepIn(databasePath === ":memory:" ? null : path.join(path.dirname(databasePath), "contas-ias.json"), clock);
    real.isPaused = () => catalog.isPaused();
    const availability = () => ({ ...real.availability(), claude: real.claudeAvailability(), codex: real.codexAvailability(), gemini: real.geminiAvailability(), opencode: real.opencodeAvailability(), ais: AIS.map(({ id }) => ({ id, ready: real.availabilityOf(id).ready, reason: real.availabilityOf(id).reason, approved: catalog.isApproved(id), signedOut: real.accounts.since(id) !== null })) });
    const connections = new McpConnections({ vault: new McpVault(path.join(path.dirname(databasePath), "conexoes-mcp"), options.mcps?.seal ?? systemSeal()), clock, paused: () => catalog.isPaused(), ...(options.mcps?.offers ? { offers: options.mcps.offers } : {}), ...(options.mcps?.test ? { test: options.mcps.test } : {}) });
    // Connected in a version where connecting was not installing: they are here too.
    for (const m of connections.list()) if (m.saved && m.launch) try { catalog.installMcp(m); } catch { /* it stays only connected */ }
    /** What was filled in, the key too, goes away with it. */
    /** The MCPs of the person that are not of the catalogue: these are opened as they are written. */
    const ownMcps = () => { const known = connections.list(); return catalog.list("mcp").filter(m => !known.some(o => mcpHere(o, [m]))).map(m => ({ id: m.id, name: m.body.name, transport: m.body.transport, target: m.body.target })); };
    const leaveMcp = async (id: string) => { const it = catalog.list("mcp").find(m => m.id === id); catalog.uninstall("mcp", id); const offer = it && connections.list().find(m => mcpHere(m, [it])); if (offer) await connections.disconnect(offer.id); else connections.forgetOwn(id); return {}; };
    const seen = path.join(path.dirname(databasePath), "linux-visto.json");
    const unfinished = path.join(path.dirname(databasePath), "instalacoes.json");
    const environment = new Environment({ clock, programs: () => real.programs(), paused: () => catalog.isPaused(), busy: () => runs.list().some(r => runs.isWorking(r.id)),
      accounts: { since: tool => real.accounts.since(aiOf(tool)), enter: tool => real.accounts.enter(aiOf(tool)), leave: tool => real.accounts.leave(aiOf(tool)) },
      ...(databasePath === ":memory:" ? {} : { memory: { load: () => { try { return readFileSync(seen, "utf8"); } catch { return null; } }, save: (text: string) => { try { writeFileSync(seen, text); } catch { /* it is read again next time */ } } }, pending: { load: () => { try { return readFileSync(unfinished, "utf8"); } catch { return null; } }, save: (text: string) => { try { writeFileSync(unfinished, text); } catch { /* it is only not remembered after a restart */ } } } }), ...options.environment });
    /** The only two ways into and out of “Parar os agentes”. The switch goes first, so nothing new starts while the rest is ending. */
    let ending: Promise<unknown> = Promise.resolve();
    const pause = async () => {
      catalog.setPaused(true);
      options.onPaused?.(true);
      const stopped = runs.stopAll();
      await (ending = Promise.all([environment.stop(), advisor.shutdown(), helper.shutdown(), chats.stopAll(), awake.stop(), connections.stop(), keyed.stop(), ollama.stopPull()]));
      return { stopped };
    };
    let told = "";
    const updates = new Updates({
      installed: VERSION, folder: path.join(path.dirname(databasePath), "atualizacao"), clock, paused: () => catalog.isPaused(),
      choice: () => catalog.settings().updates as UpdateChoice, source: options.updates?.source ?? gitSource(),
      key: options.updates ? options.updates.key : ownerKey(),
      changed: now => { const news = ["newer", "downloading", "ready"].includes(now.state) && now.latest ? now.latest : ""; if (news !== told) options.onNews?.(told = news); },
    });
    // By itself only in the installed program: whoever runs the code updates it with Git.
    if (options.onUpdate) updates.start();
    const look = () => { environment.check().catch(error => { if (!(error instanceof Interrupted)) console.error("Falha ao conferir o computador:", error instanceof Error ? error.message : "desconhecida"); }); };
    const goOn = async () => { await ending; catalog.setPaused(false); options.onPaused?.(false); look(); return catalog.settings(); };
    if (!catalog.isPaused()) look();
    // What makes a sound when it ends or asks for the person. Everything here is in memory while nothing is going on.
    const silentOr = <T>(what: () => T | null) => () => { try { return catalog.isPaused() ? null : what(); } catch { return null; /* it was removed */ } };
    const standingOf = (run: Run) => { const { snapshot } = run; return standing(run, snapshot, run.state === "BLOCKED" && !!runs.questions(run.id).length, runs.stages(run.id), runs.waiting(run), false).waits; };
    const goingOn = (): Going[] => {
      const now = environment.installing();
      return [
        ...runs.workingNow().map((id): Going => runs.going(id)?.talking ? { id: `fala-${id}`, end: silentOr(() => ofTalk(runs.messages(id).at(-1))) } : { id, end: silentOr(() => { const run = runs.get(id); return ofRun(run, standingOf(run)); }) }),
        ...chats.answeringNow().map((id): Going => ({ id, end: silentOr(() => ofChat(chats.before(id).messages.at(-1))) })),
        ...now && isInstalling(now) ? [{ id: `instalar-${now.at}`, asks: !!now.needs, end: silentOr(() => { const after = environment.installing(); return after?.at === now.at ? ofInstall(after) : null; }) }] : [],
        ...environment.looking().proofs.filter(p => p.running).map((p): Going => ({ id: `ativar-${p.tool}-${p.at}`, end: silentOr(() => ofProof(environment.looking().proofs.find(q => q.tool === p.tool && q.at === p.at))) })),
      ];
    };
    const sounds = new Sounds({ clock, settings: () => catalog.settings(), play: options.onSound, going: goingOn });
    const diagnosis = () => ({ ...environment.report(db, databasePath, availability()), made: MADE });
    const bootstrap = () => {
      const stages = runs.stages(), real = availability();
      const byRun = Map.groupBy(stages, s => s.runId);
      // What belongs to a project that the person removed leaves the screens with it.
      const gone = catalog.removedProjects(), here = <T extends Readonly<{ projectId: string | null }>>(all: readonly T[]) => all.filter(x => !gone.has(x.projectId ?? ""));
      return {
        version: BUILD, program: !!options.onSettings, update: updates.status(), sound: sounds.pending(), real, problems: environment.problems(real), incoming: incoming?.id ?? 0, installing: environment.installing(), interrupted: environment.interrupted(), looking: environment.looking(), now: clock(), scenarios: SCENARIOS, settings: catalog.settings(), projects: catalog.projects(), modules: here(catalog.modules()),
        agents: catalog.list("agent"), skills: catalog.list("skill"), mcps: catalog.list("mcp"), workflows: catalog.list("workflow"), drafts: catalog.drafts(),
        history: runs.history(), incidents: here(incidents.list()), rules: incidents.rules.list(), events: runs.events({ latest: 12 }),
        runs: here(runs.list()).map(({ snapshot, ...run }) => ({
          ...run, deliver: snapshot.deliver ?? null, moduleId: snapshot.module?.id ?? null, working: runs.isWorking(run.id), going: runs.going(run.id), workflowName: snapshot.workflow.name, workflowVersion: snapshot.workflowVersion,
          nodeName: snapshot.workflow.nodes.find(n => n.id === run.node)?.name ?? null,
          agentId: snapshot.workflow.nodes.find(n => n.id === run.node)?.agentId ?? null,
          ...standing(run, snapshot, run.state === "BLOCKED" && !!runs.questions(run.id).length, byRun.get(run.id) ?? [], runs.waiting({ snapshot, ...run }), runs.isWorking(run.id)),
          tests: byRun.get(run.id)?.findLast(s => s.tests)?.tests ?? null,
        })),
      };
    };
    /** A file of an item that the person opened with two clicks. The interface takes it once and shows what is inside; nothing is installed here. */
    let incoming: Readonly<{ id: number; content: string; error: string }> | null = null, arrivals = 0;
    const receive = (file: string) => {
      const at = { id: ++arrivals, content: "", error: "" };
      try {
        const it = statSync(file);
        incoming = !it.isFile() || it.size > MAX_ITEM ? { ...at, error: "Este arquivo é grande demais ou não é um item do Primorion." } : { ...at, content: readFileSync(file, "utf8") };
      } catch { incoming = { ...at, error: "Não consegui abrir o arquivo. Ele pode ter sido movido ou apagado." }; }
    };
    const open = (projectId: string) => runs.list().some(run => run.projectId === projectId && !["COMPLETED", "CANCELLED"].includes(run.state));
    /** `signal` aborts when the page gives up waiting. */
    type Handler = (params: string[], input: () => Promise<unknown>, signal: AbortSignal) => unknown;
    const kinds: Record<string, Kind> = { agents: "agent", skills: "skill", mcps: "mcp", workflows: "workflow" };
    const kindOf = (segment: string) => kinds[segment] ?? (() => { throw new HttpError(404, "Rota não encontrada."); })();
    const runDetail = (id: string) => { const d = runs.detail(id); return { ...d, fingerprint: runs.fingerprint(d.run) }; };
    const routes: readonly (readonly [string, RegExp, Handler])[] = [
      ["GET", /^\/api\/state$/, bootstrap],
      ["GET", /^\/api\/diagnostics$/, diagnosis],
      ["POST", /^\/api\/diagnostics\/report$/, async (_, input) => ({ text: `Relatório do Primorion ${BUILD}${MADE && ` (${MADE})`}, ${new Date(clock()).toLocaleString("pt-BR")}\n${await environment.copy(choice(record(await input(), "Relatório").tool, VERIFIABLE, "Ferramenta"))}` })],
      ["POST", /^\/api\/diagnostics\/(check|updates|test|verify|unqueue|install|cancel|forget|resume|seen)$/, async ([action], input) => {
        const { tool, linux, kind, only, show, on } = record(await input(), "Diagnóstico");
        if (action === "check") await environment.check(linux === true, only === undefined ? null : choice(only, ["windows", "linux"] as const, "Lugar"));
        else if (action === "unqueue") environment.unqueue(choice(tool, VERIFIABLE, "Ferramenta"));
        else if (action === "cancel") environment.cancel();
        else if (action === "forget") environment.forget(text(tool, "Ferramenta", 40));
        else if (action === "resume") environment.resume(on === true);
        else if (action === "seen") environment.seen();
        else if (action === "updates") await environment.lookForUpdates().catch(e => { throw e instanceof Interrupted ? e : new HttpError(502, e.message); });
        else if (action === "test") await environment.test(choice(tool, [...VERIFIABLE, "docker"] satisfies Testable[], "Ferramenta"));
        else if (action === "install") {
          const chosen = choice(kind, INSTALL_KINDS, "Pedido"), named = text(tool, "Ferramenta", 40);
          try { environment.install(named, chosen, show === true); } catch (e) { throw e instanceof Interrupted ? e : new HttpError(409, (e as Error).message); }
        }
        else {
          if (runs.list().some(r => runs.isWorking(r.id))) throw new HttpError(409, "Há um agente trabalhando. Espere ele terminar para verificar.");
          environment.verify(choice(tool, VERIFIABLE, "Ferramenta"));
        }
        return diagnosis();
      }],
      ["GET", /^\/api\/legal$/, () => { const part = (file: string) => { try { return readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"); } catch { return ""; } }; return { privacy: part("docs/privacidade.md"), license: part("LICENSE"), others: part("programa/licencas/LICENCAS-DE-TERCEIROS.txt") }; }],
      ["GET", /^\/api\/changelog$/, () => ({ markdown: readFileSync(new URL("../../docs/CHANGELOG.md", import.meta.url), "utf8") })],
      ["POST", /^\/api\/updates$/, async (_, input) => {
        const action = choice(record(await input(), "Atualização").action, ["check", "download", "install", "later"] as const, "Ação");
        if (action === "check") await updates.check();
        else if (action === "download") void updates.download();
        else if (action === "later") updates.postpone();
        else {
          if (!options.onUpdate) throw new HttpError(409, "Aqui o Primorion roda pela pasta do código. Atualize com git pull e npm run preparar.");
          if (runs.list().some(r => runs.isWorking(r.id))) throw new HttpError(409, "Há um agente trabalhando. Espere a etapa terminar, ou pare tudo, e atualize depois.");
          const file = updates.readyFile();
          if (file) options.onUpdate(file);
        }
        return updates.status();
      }],
      ["GET", /^\/api\/backup$/, () => ({ ...createBackup(catalog, VERSION, clock()), chats: chats.backup(), images: images.backup() })],
      ["POST", /^\/api\/backup$/, async (_, input) => { const file = await input(), done = restoreBackup(db, catalog, file); images.restore((file as { images?: unknown }).images); const talks = chats.restore((file as { chats?: unknown }).chats); return { ...done, added: done.added + talks.added, same: done.same + talks.same, skipped: [...done.skipped, ...talks.skipped] }; }],
      ["POST", /^\/api\/stop-all$/, pause],
      ["POST", /^\/api\/resume-all$/, goOn],
      ["POST", /^\/api\/preferences$/, async (_, input) => catalog.setPreference(await input())],
      ["POST", /^\/api\/settings$/, async (_, input) => { const saved = catalog.saveSettings(await input()); options.onSettings?.(saved); return saved; }],
      ["POST", /^\/api\/sounds\/hear$/, async (_, input) => ({ played: sounds.hear(choice(record(await input(), "Som").sound, SOUND_IDS, "Som")) })],
      ["POST", /^\/api\/sounds\/take$/, async (_, input) => ({ play: sounds.take(Number(record(await input(), "Som").id)) })],
      ["POST", /^\/api\/sounds\/away$/, () => { sounds.inFront(false); return {}; }],
      ["POST", /^\/api\/folders\/choose$/, async (_, input) => {
        const start = text(record(await input(), "Pasta").path, "Pasta", 500, true);
        const chosen = await (options.choose ?? chooseFolder)(start);
        if (chosen === undefined) throw new HttpError(409, "Não consegui abrir a janela do computador. Escolha pela lista ao lado.");
        return { path: chosen };
      }],
      ["POST", /^\/api\/folders$/, async (_, input) => {
        const v = record(await input(), "Pasta");
        return lookInside(text(v.path, "Pasta", 500));
      }],
      ["GET", /^\/api\/folders\/places$/, () => places()],
      ["POST", /^\/api\/folders\/create$/, async (_, input) => {
        const v = record(await input(), "Pasta");
        return { path: createFolder(text(v.path, "Pasta", 500), text(v.name, "Nome", 120)) };
      }],
      ["POST", /^\/api\/projects$/, async (_, input) => {
        const v = record(await input(), "Projeto"), folder = typeof v.rootPath === "string" && v.rootPath.trim() ? resolveProjectRoot(v.rootPath.trim()) : null, old = folder && v.fresh !== true ? catalog.removedAt(folder) : null;
        if (old) throw new CatalogError("conflict", `Esta pasta era do projeto “${old.name}”, que você removeu. Traga de volta com o histórico, ou comece um novo.`, [], { removed: { id: old.id, name: old.name, runs: runs.list().filter(r => r.projectId === old.id).length } });
        const saved = catalog.saveProject(null, v), twin = catalog.projects().find(p => p.id !== saved.id && slugify(p.name) === slugify(saved.name));
        return twin ? { ...saved, warning: `Já existe outro projeto chamado “${twin.name}”${twin.rootPath ? `, em ${twin.rootPath}` : ""}. Mude o nome de um deles para não confundir.` } : saved;
      }],
      ["POST", /^\/api\/projects\/([\w-]+)\/restore$/, ([id]) => transaction(db, () => catalog.bringBack(id!))],
      ["POST", /^\/api\/projects\/([\w-]+)\/parts\/([\w-]+)\/remove$/, async ([id, part], input) => catalog.removePart(id!, part!, record(await input(), "Pasta").sure === true)],
      ["POST", /^\/api\/projects\/([\w-]+)\/request-advice$/, async ([id], input, signal) => helper.advise(id!, await input(), signal)],
      ["POST", /^\/api\/projects\/([\w-]+)$/, async ([id], input) => catalog.saveProject(id!, await input())],
      ["POST", /^\/api\/projects\/([\w-]+)\/archive$/, async ([id], input) => {
        const v = record(await input(), "Projeto");
        if (typeof v.archived !== "boolean") throw new HttpError(400, "Informe a situação do projeto.");
        return catalog.archiveProject(id!, v.archived);
      }],
      ["POST", /^\/api\/projects\/([\w-]+)\/remove$/, async ([id], input) => { const mine = runs.list().filter(run => run.projectId === id), { sure } = record(await input(), "Projeto"); catalog.removeProject(id!, open(id!), sure === true ? [] : mine.filter(run => runs.waiting(run)).map(run => run.id)); return { removed: true }; }],
      ["GET", /^\/api\/projects\/([\w-]+)\/repository$/, async ([id]) => {
        const project = catalog.project(id!);
        const { rootPath } = project;
        const parts = await Promise.all(projectParts(project).slice(1).map(async p => ({
          id: p.id, folder: isPlainFolder(p.path), ...existsSync(p.path) ? await inspectRepository(p.path).catch(() => ({ status: "unavailable" as const, branch: null, dirty: false })) : { status: "unavailable" as const, branch: null, dirty: false },
        })));
        return rootPath ? { ...await inspectRepository(rootPath), folder: isPlainFolder(rootPath), parts } : { status: "not-a-repository", branch: null, dirty: false };
      }],
      ["GET", /^\/api\/projects\/([\w-]+)\/tests$/, ([id]) => ({ presets: TEST_PRESETS, found: projectParts(catalog.project(id!)).map(p => ({ partId: p.id, presets: detectTests(p.path) })) })],
      ["POST", /^\/api\/projects\/([\w-]+)\/open$/, async ([id], input) => {
        const v = record(await input(), "Abrir");
        const chosen = choice(v.in, ["editor", "workspace", "terminal", "folder"] satisfies (OpenIn | "workspace")[], "Programa"), target = chosen === "workspace" ? "editor" : chosen;
        const project = catalog.project(id!), parts = projectParts(project), part = v.partId === undefined ? parts[0] : parts.find(p => p.id === v.partId);
        if (!part) throw new HttpError(404, "Este projeto não tem essa pasta.");
        const root = resolveProjectRoot(part.path);
        const file = chosen === "workspace" ? workspaceFile(path.join(path.dirname(databasePath), "workspaces"), project, parts.map(p => ({ name: p.name, path: resolveProjectRoot(p.path) }))) : undefined;
        if (!await (options.open ?? openIn)(target, root, file)) throw new HttpError(409, target === "editor" ? "Não encontrei o VS Code neste computador. Instale em https://code.visualstudio.com/ e tente de novo." : "Não consegui abrir. O programa não foi encontrado neste computador.");
        return {};
      }],
      ["POST", /^\/api\/projects\/([\w-]+)\/repository$/, async ([id]) => {
        const project = catalog.project(id!);
        if (!project.rootPath || !project.allowAgents) throw new HttpError(409, "Permita agentes neste projeto antes de preparar o repositório.");
        const left = await initializeRepository(project.rootPath);
        return { ...await inspectRepository(project.rootPath), folder: false, left };
      }],
      ["POST", /^\/api\/projects\/([\w-]+)\/modules$/, async ([id], input) => catalog.createModule(id!, await input())],
      ["POST", /^\/api\/projects\/([\w-]+)\/modules\/advice$/, async ([id], input, signal) => advisor.advise(id!, await input(), signal)],
      ["POST", /^\/api\/modules\/([\w-]+)\/remove$/, ([id]) => { const module = catalog.modules().find(m => m.id === id); return { folders: catalog.removeModule(id!, !!module && open(module.projectId)) }; }],
      ["GET", /^\/api\/projects\/([\w-]+)\/documents$/, ([id]) => documents.list(id!, projectParts(catalog.project(id!)))],
      ["POST", /^\/api\/projects\/([\w-]+)\/documents\/(open|save|undo|create|rename|erase|restore)$/, async ([id, action], input) => { const v = record(await input(), "Documento"); return documents[action as "open" | "save" | "undo" | "create" | "rename" | "erase" | "restore"](id!, projectParts(catalog.project(id!)), v); }],
      ["GET", /^\/api\/projects\/([\w-]+)\/context$/, ([id]) => readProjectContext(catalog.project(id!).rootPath, clock())],
      ["POST", /^\/api\/mcps\/([\w-]+)\/remove$/, ([id]) => leaveMcp(id!)],
      ["GET", /^\/api\/mcps\/found$/, () => discoverMcps(catalog.projects().filter(p => !p.archived).flatMap(p => projectParts(p).map(x => ({ name: p.name, path: x.path }))))],
      ["GET", /^\/api\/mcps\/ready$/, () => connections.list()],
      ["POST", /^\/api\/mcps\/connect\/([\w-]+)$/, async ([id], input) => { const { fields } = record(await input(), "MCP"), offer = mcpOffer(id!); if (offer?.launch) catalog.installMcp(offer); return connections.connect(id!, fields); }],
      ["POST", /^\/api\/mcps\/install\/([\w-]+)$/, ([id]) => catalog.installMcp(mcpOffer(id!) ?? (() => { throw new HttpError(404, "MCP não encontrado."); })())],
      ["POST", /^\/api\/mcps\/test\/([\w-]+)$/, ([id]) => connections.again(id!)],
      ["GET", /^\/api\/mcps\/own$/, () => connections.own(ownMcps())],
      ["POST", /^\/api\/mcps\/own\/([\w-]+)$/, ([id]) => connections.tryOwn(ownMcps().find(m => m.id === id) ?? (() => { throw new HttpError(404, "MCP não encontrado."); })())],
      ["POST", /^\/api\/mcps\/disconnect\/([\w-]+)$/, ([id]) => connections.disconnect(id!)],
      ["POST", /^\/api\/workflows\/drafts$/, async (_, input) => { const v = record(await input(), "Rascunho"); return catalog.saveDraft(v.id === null ? null : text(v.id, "Identificador", 64), v.base as number, v.body); }],
      ["POST", /^\/api\/workflows\/drafts\/([\w-]+)\/remove$/, ([id]) => { catalog.dropDraft(id!); return { ok: true }; }],
      ["POST", /^\/api\/workflows\/check$/, async (_, input) => ({ problems: catalog.checkWorkflow(await input()) })],
      ["GET", /^\/api\/(agents|skills|mcps|workflows)\/([\w-]+)\/history$/, ([kind, id]) => catalog.history(kindOf(kind!), id!)],
      ["POST", /^\/api\/(agents|skills|mcps|workflows)$/, async ([kind], input) => {
        const v = record(await input(), "Item");
        if (!Number.isInteger(v.expectedVersion)) throw new HttpError(400, "Versão editada não informada.");
        if (kind === "workflows") return catalog.publish(v.id === null ? null : text(v.id, "Identificador", 64), v.expectedVersion as number, v.body, v.draft === undefined || v.draft === null ? null : text(v.draft, "Rascunho", 64));
        return catalog.save(kindOf(kind!), v.id === null ? null : text(v.id, "Identificador", 64), v.expectedVersion as number, v.body);
      }],
      ["POST", /^\/api\/store\/([\w-]+)\/install$/, ([id]) => catalog.install(id!)],
      ["GET", /^\/api\/items\/(theme|agent|skill|workflow)\/([\w-]+)$/, ([kind, id]) => exportItem(catalog, kind as ItemKind, id!, VERSION)],
      ["POST", /^\/api\/items\/incoming$/, () => { const it = incoming; incoming = null; return { content: it?.content ?? "", error: it?.error ?? "" }; }],
      ["POST", /^\/api\/items\/read$/, async (_, input) => readItem(catalog, record(await input(), "Arquivo").content)],
      ["POST", /^\/api\/items\/install$/, async (_, input) => { const v = record(await input(), "Arquivo"); return transaction(db, () => installItem(catalog, v.content, v.how)); }],
      ["POST", /^\/api\/items\/theme\/([\w-]+)\/original$/, ([id]) => catalog.originalTheme(id!)],
      ["POST", /^\/api\/items\/(theme|agent|skill|workflow)\/([\w-]+)\/remove$/, async ([kind, id], input) => { if (kind === "theme") catalog.removeTheme(id!); else if (record(await input(), "Item").keepUsed === true) catalog.remove(kind as "agent", id!); else catalog.uninstall(kind as "agent", id!); return {}; }],
      ["POST", /^\/api\/themes$/, async (_, input) => { const v = record(await input(), "Tema"); return catalog.saveTheme(v.id === null || v.id === undefined ? null : text(v.id, "Tema", 64), v.body); }],
      ["POST", /^\/api\/runs$/, async (_, input) => {
        const v = record(await input(), "Pedido"), twin = v.again === true ? null : runs.twin(v);
        if (twin) throw new CatalogError("conflict", `Já existe um pedido aberto igual a este: ${twin.id}. Abra esse, ou mude o texto.`, [], { existing: twin.id });
        return runs.create(v);
      }],
      ["GET", /^\/api\/runs\/(R-\d+)$/, ([id]) => runDetail(id!)],
      ["GET", /^\/api\/runs\/(R-\d+)\/report$/, ([id]) => ({ markdown: runs.report(id!) })],
      ["GET", /^\/api\/runs\/(R-\d+)\/events\/(\d+)$/, ([id, after]) => ({ events: runs.events({ runId: id!, after: Number(after) }) })],
      ["POST", /^\/api\/runs\/(R-\d+)\/advance$/, async ([id], input) => {
        const asked = record(await input(), "Avanço").untilDecision;
        const untilDecision = typeof asked === "boolean" ? asked : undefined;
        runs.requireAdvance(id!);
        if (runs.get(id!).mode === "real") runs.advanceInBackground(id!, untilDecision); else await runs.advance(id!, untilDecision);
        return runDetail(id!);
      }],
      ["POST", /^\/api\/runs\/(R-\d+)\/control$/, async ([id], input) => { runs.control(id!, await input()); return runDetail(id!); }],
      ["POST", /^\/api\/runs\/(R-\d+)\/ai$/, async ([id], input) => { runs.chooseAi(id!, await input()); return runDetail(id!); }],
      ["POST", /^\/api\/runs\/(R-\d+)\/stop$/, ([id]) => { runs.stop(id!); return runDetail(id!); }],
      ["GET", /^\/api\/runs\/(R-\d+)\/landing$/, ([id]) => runs.landing(id!)],
      ["POST", /^\/api\/runs\/(R-\d+)\/request$/, async ([id], input) => { runs.request(id!, await input()); return runDetail(id!); }],
      ["POST", /^\/api\/runs\/(R-\d+)\/again$/, async ([id], input) => runs.again(id!, await input())],
      ["POST", /^\/api\/runs\/(R-\d+)\/finish$/, async ([id], input) => { await runs.approveAndBring(id!, await input()); return runDetail(id!); }],
      ["POST", /^\/api\/runs\/(R-\d+)\/clean$/, async ([id]) => { await runs.clean(id!); return runDetail(id!); }],
      ["POST", /^\/api\/rules\/([\w-]+)$/, async ([id], input) => incidents.rules.change(id!, await input())],
      ["GET", /^\/api\/runs\/(R-\d+)\/diff$/, ([id]) => runs.diff(id!)],
      ["POST", /^\/api\/runs\/(R-\d+)\/file$/, async ([id], input) => {
        const found = await runs.file(id!, text(record(await input(), "Arquivo").path, "Arquivo", 1000));
        if (!found) throw new HttpError(404, "Este arquivo não faz parte das alterações.");
        return found;
      }],
      ["POST", /^\/api\/runs\/(R-\d+)\/(comment|uncomment|edit)$/, async ([id, action], input) => {
        await runs[action as "comment" | "uncomment" | "edit"](id!, await input());
        return runDetail(id!);
      }],
      ["POST", /^\/api\/runs\/(R-\d+)\/ask$/, async ([id], input) => { runs.ask(id!, await input()); return runDetail(id!); }],
      ["POST", /^\/api\/runs\/(R-\d+)\/(send|answers|refresh)$/, async ([id, action], input) => {
        const available = real.availability();
        if (!available.ready) throw new HttpError(409, available.reason);
        if (action === "send") await runs.send(id!); else if (action === "refresh") { await runs.refresh(id!, await input()); if (runs.get(id!).state === "AWAITING_APPROVAL" && runs.get(id!).pace !== "fim") return runDetail(id!); } else await runs.answerQuestions(id!, await input());
        runs.advanceInBackground(id!);
        return runDetail(id!);
      }],
      ["POST", /^\/api\/runs\/(R-\d+)\/(decide|reconcile|resume|cancel|apply)$/, async ([id, action], input) => {
        await runs[action as "decide" | "reconcile" | "resume" | "cancel" | "apply"](id!, await input());
        return runDetail(id!);
      }],
      ["GET", /^\/api\/chats$/, () => chats.list()],
      ["POST", /^\/api\/anexos$/, async (_, input) => attachments.add(await input())],
      ["POST", /^\/api\/anexos\/([0-9a-f]{12})\/remove$/, ([id]) => { attachments.discard(id!); return { ok: true }; }],
      ["POST", /^\/api\/anexos\/([0-9a-f]{12})\/menor$/, async ([id], input) => attachments.lighten(id!, await input())],
      ["GET", /^\/api\/anexos\/(c-[\w-]+)\/([0-9a-f]{12})$/, ([chat, id]) => attachments.show(chat!, id!)],
      ["POST", /^\/api\/chats$/, async (_, input) => { const made = chats.create(await input()); awake.touch(made.answering?.ai ?? null); return made; }],
      ["GET", /^\/api\/chats\/(c-[\w-]+)$/, ([id]) => chats.detail(id!)],
      ["GET", /^\/api\/chats\/(c-[\w-]+)\/pulse$/, ([id]) => chats.pulse(id!)],
      ["GET", /^\/api\/chats\/(c-[\w-]+)\/before\/(\d+)$/, ([id, message]) => chats.before(id!, Number(message))],
      ["POST", /^\/api\/chats\/(c-[\w-]+)$/, async ([id], input) => chats.change(id!, await input())],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/messages$/, async ([id], input) => { const now = chats.say(id!, await input()); awake.touch(now.answering?.ai ?? null); return now; }],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/retry$/, async ([id], input) => chats.retry(id!, await input())],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/open$/, async ([id], input) => chats.open(id!, await input())],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/stop$/, ([id]) => chats.stop(id!)],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/remove$/, ([id]) => chats.remove(id!)],
      ["GET", /^\/api\/chats\/(c-[\w-]+)\/proposals\/(\d+)\/tests$/, ([id, message]) => ({ tests: chats.tests(id!, Number(message)) })],
      ["POST", /^\/api\/chats\/(c-[\w-]+)\/proposals\/(\d+)\/accept$/, async ([id, message], input) => chats.accept(id!, Number(message), await input())],
      ["POST", /^\/api\/incidents$/, async (_, input) => incidents.report(await input())],
      ["POST", /^\/api\/incidents\/(ERR-\d+)$/, async ([id], input) => incidents.act(id!, await input())],
    ];

    const server = createServer(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      try {
        const address = server.address();
        const host = address && typeof address === "object" ? `127.0.0.1:${address.port}` : "";
        if (!host || req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`) ||
            req.headers["sec-fetch-site"] === "cross-site" && req.url?.startsWith("/api/")) {
          throw new HttpError(403, `Abra pelo endereço http://${host}/.`);
        }
        const target = (req.url ?? "").split("?", 1)[0]!;
        const asset = ASSETS[target] ?? (PART.test(target.slice(1)) ? [target.slice(1), "text/javascript"] as const : undefined);
        if (asset) {
          if (req.method !== "GET") throw new HttpError(405, "Método não permitido.");
          let bytes: Buffer;
          try { bytes = assets.get(asset[0]) ?? readFileSync(path.join(assetsDir, asset[0])); assets.set(asset[0], bytes); if (asset[0] === "app.js") for (const f of readdirSync(assetsDir)) if (PART.test(f) && !assets.has(f)) assets.set(f, readFileSync(path.join(assetsDir, f))); } catch { throw new HttpError(503, "A tela ainda não foi montada. Feche o Primorion, rode npm run preparar e depois npm start."); }
          if (asset[0] === "index.html") bytes = Buffer.from(bytes.toString("utf8").replace("__HARNESS_TOKEN__", options.keyInPage ? token : "").replace("__HARNESS_THEME__", catalog.settings().theme ?? "system").replace("__HARNESS_ENFEITE__", sceneOf(catalog.settings(), "abertura", new Date(clock()))).replace("__HARNESS_EPOCA__", seasonOf(new Date(clock()))?.id ?? "").replace("__HARNESS_MOVER__", motionOf(catalog.settings())));
          res.writeHead(200, { "Content-Type": `${asset[1]}; charset=utf-8` });
          return void res.end(bytes);
        }
        const supplied = Buffer.from(req.headers.authorization ?? "");
        if (!target.startsWith("/api/")) throw new HttpError(404, "Rota não encontrada.");
        if (target === "/api/enter" && req.method === "POST") return json(res, 200, enter(record(await readBody(req, 1000), "Entrada").code));
        if (target === "/api/mcp/call") {
          if (req.method !== "POST") throw new HttpError(405, "Método não permitido.");
          let folder = ""; try { folder = decodeURIComponent(String(req.headers["x-primorion-pasta"] ?? "")).slice(0, 2000); } catch { /* it says nothing */ }
          const answer = await own.call(req.headers.authorization, await readBody(req, MAX_CALL, "O texto é grande demais. Mande só o necessário."), folder);
          sounds.look(); // Another AI may have begun something.
          return json(res, 200, answer);
        }
        if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new HttpError(401, CLOSED);
        const gone = new AbortController();
        res.once("close", () => { if (!res.writableEnded) gone.abort(); });
        for (const [method, pattern, handler] of [...folders.pages, ...routes, ...own.pages, ...talk.pages, ...banks.pages]) {
          const match = pattern.exec(target);
          if (!match || method !== req.method) continue;
          if (target === "/api/state" && req.headers["x-primorion-frente"]) sounds.inFront(true);
          // An answer of the AI that took long: the corner tells it, and so does the sound.
          const began = clock(), help = /\/(request-advice|modules\/advice)$/.test(target), after = (ok: boolean) => { if (help && !gone.signal.aborted && clock() - began > 5000) sounds.tell({ sound: ok ? "precisa" : "falhou", alone: true }); if (method === "POST") sounds.look(); };
          let answer: unknown;
          try { answer = await handler(match.slice(1), () => readBody(req, target === "/api/backup" ? MAX_BACKUP : target === "/api/anexos" ? MAX_ATTACHED : MAX_BODY), gone.signal); } catch (error) { after(false); throw error; }
          after(true);
          if (target === "/api/state" && !options.wholeState) return stateAnswer(res, answer as ReturnType<typeof bootstrap>, req.headers["x-primorion-tenho"]);
          return json(res, 200, answer);
        }
        throw new HttpError(404, "Rota não encontrada.");
      } catch (error) {
        if (res.headersSent) return void res.destroy();
        if (error instanceof HttpError || error instanceof McpError || error instanceof KeyError || error instanceof AiError) return json(res, error.status, { error: error.message });
        if (error instanceof GitError || error instanceof Interrupted) return json(res, 409, { error: error.message });
        if (error instanceof ProjectPathError) return json(res, 400, { error: error.message });
        if (error instanceof CatalogError) {
          return json(res, { invalid: 400, "not-found": 404, conflict: 409 }[error.code], { error: error.message, problems: error.problems, ...error.extra });
        }
        console.error("Falha interna:", error instanceof Error ? error.message : "desconhecida");
        return json(res, 500, { error: "Falha interna. Nenhum resultado foi presumido." });
      }
    });
    server.requestTimeout = 15_000;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(options.port ?? 4320, "127.0.0.1", () => { server.removeListener("error", reject); resolve(); });
    });
    const address = server.address() as { port: number };
    // Where the Primorion is now, for the program that speaks to the other AIs (src/mcp-proprio/stdio.ts). Never a key.
    const whereabouts = path.isAbsolute(databasePath) ? path.join(path.dirname(databasePath), "servidor.json") : null;
    if (whereabouts) try { writeFileSync(whereabouts, JSON.stringify({ url: `http://127.0.0.1:${address.port}`, pid: process.pid, at: clock() })); } catch { /* the other AIs are told to open the Primorion */ }
    return {
      url: `http://127.0.0.1:${address.port}`, token, /** An address that opens once. */ door: () => `http://127.0.0.1:${address.port}/?entrada=${newEntrance()}`, newEntrance, left, paused: () => catalog.isPaused(), settings: () => catalog.settings(), receive,
      setPaused: async (paused: boolean) => { if (paused !== catalog.isPaused()) await (paused ? pause() : goOn()); },
      /** What the program installs after it ends, when the person is the one closing it. */
      leaving: () => updates.leaving(),
      close: async () => {
        if (whereabouts) try { if ((JSON.parse(readFileSync(whereabouts, "utf8")) as { pid?: number }).pid === process.pid) rmSync(whereabouts, { force: true }); } catch { /* it was not there */ }
        const closed = new Promise<void>(resolve => { server.close(() => resolve()); });
        server.closeAllConnections();
        sounds.close();
        options.onEnding?.(runs.list().some(r => runs.isWorking(r.id)) ? "Parando os agentes e desfazendo a etapa em andamento" : "Encerrando o que está aberto");
        await updates.stop();
        await environment.close();
        await connections.stop();
        await keyed.stop();
        await ollama.stopPull();
        await advisor.shutdown();
        await helper.shutdown();
        await chats.shutdown();
        await awake.stop(true);
        await runs.shutdown(); // Ends running agents and records it before the database closes.
        options.onEnding?.("Salvando os seus dados");
        await closed;
        db.close();
        lock.close();
      },
    };
  } catch (error) {
    db.close();
    lock.close();
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  /**
   * `--programa`: opened by the desktop program, without a terminal. One JSON line says that it is ready or why not.
   * The end of the input means that the program is gone, so the server never stays behind alone.
   */
  const program = process.argv.includes("--programa"), port = process.argv.slice(2).find(a => /^\d+$/.test(a));
  // The program that listens may be gone, for instance closed by the installer. That must not stop the server from ending well.
  process.stdout.on("error", () => {});
  // One forgotten failure must not end the server, and with it every run and conversation. It goes to programa.log.
  process.on("unhandledRejection", reason => console.error("Falha sem dono:", redactSecrets(reason instanceof Error ? reason.stack ?? reason.message : String(reason))));
  const look = (s: Record<string, string>) => tell({ estado: "ajustes", tema: s.theme ?? "system", abrir: s.opening ?? "window", barra: s.titleBar ?? "primorion", cena: scenesOf(s), mover: motionOf(s) });
  const tell = (message: Record<string, string>) => { if (program) process.stdout.write(`${JSON.stringify(message)}\n`); };
  (async () => {
    if (bringFormerData() && !program) console.log(`\nSeus dados foram copiados para ${path.dirname(operationalDatabasePath())}.\nOs originais continuam na pasta data.`);
    return startServer({ port: port ? Number(port) : 4320, ...(program ? { onSettings: look, onUpdate: arquivo => tell({ estado: "atualizar", arquivo }), onNews: versao => tell({ estado: "versao-nova", versao }) } : {}), ...(program ? { onSound: o => tell({ estado: "som", qual: o.sound, volume: o.volume, quieto: o.quiet ? "sim" : "", agora: o.now ? "sim" : "" }) } : {}), onPaused: paused => tell({ estado: paused ? "parado" : "trabalhando" }), onEnding: passo => tell({ estado: "encerrando", passo }) });
  })().then(server => {
    let closing = false;
    const stop = () => {
      if (closing) return;
      closing = true;
      if (!program) console.log("Encerrando…");
      void server.close().finally(() => { process.stdin.destroy(); });
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    if (program) {
      process.stdin.on("end", stop).on("error", stop);
      createInterface({ input: process.stdin }).on("line", line => {
        if (line === "desligar") { const file = server.leaving(); if (file) tell({ estado: "atualizar-ao-sair", arquivo: file }); stop(); }
        else if (line.startsWith("arquivo ")) server.receive(line.slice(8));
        // One was used: it has little time from now on, and another takes its place.
        else if (line.startsWith("entrada ")) { server.left(line.slice(8)); tell({ estado: "entrada", codigo: server.newEntrance() }); }
        else if (line === "parar" || line === "religar") server.setPaused(line === "parar").catch(error => { console.error(error); });
      });
      look(server.settings());
      tell({ estado: "aberto", endereco: server.url, entradas: Array.from({ length: 6 }, server.newEntrance).join(" "), versao: VERSION });
      return tell({ estado: server.paused() ? "parado" : "trabalhando" });
    }
    console.log(`\nPrimorion ${VERSION} aberto. No navegador: ${server.door()}\nO endereço serve uma vez. Para receber outro, aperte Enter aqui. Para fechar, aperte Ctrl+C.\n`);
    if (process.stdin.isTTY) createInterface({ input: process.stdin }).on("line", () => { console.log(`No navegador: ${server.door()}\n`); });
    if (!existsSync(path.join(assetsDir, "app.js"))) console.log("A tela ainda não foi montada. Feche com Ctrl+C e rode: npm run preparar\n");
  }).catch(error => {
    const busy = (error as NodeJS.ErrnoException)?.code === "EADDRINUSE";
    const reason = busy ? "Outro programa já usa o endereço do Primorion neste computador. Pode ser uma versão aberta pelo terminal." : error instanceof Error ? error.message : "erro desconhecido";
    if (program) tell({ estado: "erro", motivo: reason }); else console.error("Não foi possível iniciar:", reason);
    process.exitCode = 1;
  });
}
