/** Interactive local preview. Router transitions and effects are synthetic only. */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router, type Binding } from "../../experiments/stack-poc/provider-router.ts";

const root = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const bindings: Binding[] = [
  { id: "A", provider: "mock-a", account: "a", group: "a", model: "fixture-a", capabilities: ["write"], priority: 1, destination: "synthetic" },
  { id: "B", provider: "mock-b", account: "b", group: "b", model: "fixture-b", capabilities: ["write"], priority: 2, destination: "synthetic" },
];
const safeId = /^[a-z0-9_-]{1,40}$/;
const MAX_BODY = 4096;
const MAX_PROJECTS = 100;
const MAX_RUNS = 500;
const MAX_EVENTS = 200;
type Project = { id: string; name: string; description: string; createdAt: string };
type CatalogRun = { id: string; projectId: string; title: string; state: "pending" | "ready" };

class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function directory(parent: string, name: string) {
  const expected = path.join(parent, name);
  mkdirSync(expected, { recursive: true });
  const actual = realpathSync(expected);
  if (path.relative(expected, actual) !== "") throw new Error("Unexpected preview directory location");
  return actual;
}

function secureHeaders(res: ServerResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}

async function body(req: IncomingMessage, keys: string[]) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) {
    throw new ApiError(415, "Envie application/json.");
  }
  if (Number(req.headers["content-length"]) > MAX_BODY) {
    req.resume();
    throw new ApiError(413, "Corpo da requisição excede o limite.");
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_BODY) {
      req.resume();
      throw new ApiError(413, "Corpo da requisição excede o limite.");
    }
    parts.push(bytes);
  }
  let value: unknown;
  try { value = JSON.parse(Buffer.concat(parts).toString("utf8")); }
  catch { throw new ApiError(400, "JSON inválido."); }
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) {
    throw new ApiError(400, "Campos não permitidos nesta operação.");
  }
  return value as Record<string, unknown>;
}

function field(value: unknown, name: string, max: number, optional = false) {
  if (value === undefined && optional) return "";
  if (typeof value !== "string" || value.length > max || (!optional && !value.trim()) || /\x00/.test(value)) {
    throw new ApiError(400, `${name} inválido (limite de ${max} caracteres).`);
  }
  return value.trim();
}

function authorized(req: IncomingMessage, token: string) {
  const supplied = Buffer.from(req.headers.authorization ?? "");
  const expected = Buffer.from("Bearer " + token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function staticAsset(res: ServerResponse, asset: "index.html" | "app.js" | "app.css", token: string) {
  const expected = path.join(root, "src", "ui", "dist", asset);
  let bytes: Buffer;
  try {
    if (path.relative(expected, realpathSync(expected)) !== "") throw new Error("Unexpected asset location");
    bytes = readFileSync(expected);
  } catch { return json(res, 503, { error: "Build da interface local indisponível." }); }
  const types = { "index.html": "text/html", "app.js": "text/javascript", "app.css": "text/css" };
  if (asset === "index.html") {
    const html = bytes.toString("utf8");
    const placeholder = "__HARNESS_TOKEN__";
    if (html.split(placeholder).length !== 2) return json(res, 503, { error: "Template de sessão local inválido." });
    bytes = Buffer.from(html.replace(placeholder, token));
  }
  res.writeHead(200, { "Content-Type": types[asset] + "; charset=utf-8" });
  res.end(bytes);
}

/** Test directories must use the same isolated runtime root; no request can select a path. */
export async function startPreviewServer(options: { port?: number; runtimeName?: string } = {}) {
  const port = options.port ?? 4317;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid preview port");
  const runtimeName = options.runtimeName ?? "preview";
  if (!/^preview(?:-test-[a-z0-9-]{1,64})?$/.test(runtimeName)) throw new Error("Invalid preview runtime name");
  const runtime = directory(directory(root, ".runtime"), runtimeName);
  // An OS-backed SQLite lock prevents two preview servers driving the same state.
  // This lock is released by SQLite on process termination, including a crash.
  const lock = new DatabaseSync(path.join(runtime, "owner.sqlite"));
  let router: Router | undefined;
  let catalog: DatabaseSync | undefined;
  try {
    lock.exec("PRAGMA busy_timeout=0; BEGIN EXCLUSIVE");
    const dbPath = path.join(runtime, "preview.sqlite");
    router = new Router(dbPath);
    catalog = new DatabaseSync(dbPath);
    catalog.exec(`PRAGMA busy_timeout=10000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS preview_meta (id INTEGER PRIMARY KEY CHECK(id=1), schema INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS preview_projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, createdAt TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS preview_runs (id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES preview_projects(id), title TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','ready')));
      PRAGMA foreign_keys=ON;`);
    const initialized = catalog.prepare("SELECT schema FROM preview_meta WHERE id=1").get();
    if (!initialized) {
      router.configure(bindings, 1);
      for (const binding of bindings) router.observe(binding.id, "available");
      catalog.exec("BEGIN IMMEDIATE");
      try {
        catalog.prepare("INSERT INTO preview_projects VALUES (?, ?, ?, ?)").run("demo", "Projeto de demonstração", "Catálogo exclusivamente sintético. Nenhum repositório associado.", new Date().toISOString());
        catalog.exec("INSERT INTO preview_meta VALUES (1,1); COMMIT");
      } catch (error) { catalog.exec("ROLLBACK"); throw error; }
    } else if (initialized.schema !== 1) throw new Error("Unsupported preview schema");

    const db = catalog;
    const fixture = router;
    const listCatalogRuns = () => db.prepare("SELECT id,projectId,title,state FROM preview_runs ORDER BY rowid DESC").all() as CatalogRun[];
    // Reconcile a crash between metadata and Router transactions. A pending row
    // is marked ready only if its actual synthetic run exists. No auto-execution.
    // If creation was interrupted before the Router write, startup fails closed
    // rather than fabricating a run or invisibly resetting persisted state.
    for (const item of listCatalogRuns()) {
      fixture.get(item.id);
      if (item.state === "pending") db.prepare("UPDATE preview_runs SET state='ready' WHERE id=?").run(item.id);
    }
    const token = randomBytes(32).toString("hex");
    function runView(item: CatalogRun) {
      const run = fixture.get(item.id);
      return {
        id: run.id,
        options: { projectId: item.projectId, title: item.title, agent: run.options.agent, maxAttempts: run.options.maxAttempts },
        status: run.status,
        attempts: run.attempts.map(({ binding, provider, model, lease, status, failure }) => ({ binding, provider, model, lease, status, ...(failure ? { failure } : {}) })),
        effects: run.effects,
        events: run.events,
        usageUnits: run.usageUnits,
      };
    }

    function advance(id: string) {
      const run = fixture.get(id);
      const attempt = run.attempts.at(-1);
      if (run.events.length >= MAX_EVENTS) throw new ApiError(409, "Limite de eventos da prévia atingido.");
      if (run.status === "queued") fixture.dispatch(id);
      else if (run.status === "running" && attempt?.binding === "A") {
        if (!run.effects.some(e => e.action === "prepare")) fixture.effect(id, attempt.lease, "prepare", "verified");
        fixture.fail(id, attempt.lease, "limit");
      } else if (run.status === "recovering" && attempt) {
        if (attempt.live) fixture.stopMock(id, attempt.lease);
        fixture.reconcile(id);
      } else if (run.status === "running" && attempt?.binding === "B") {
        if (!run.effects.some(e => e.action === "prepare")) fixture.effect(id, attempt.lease, "prepare", "verified");
        if (!run.effects.some(e => e.action === "implement")) fixture.effect(id, attempt.lease, "implement", "verified");
        fixture.complete(id, attempt.lease);
      } else throw new ApiError(409, "O estado atual não permite avanço.");
    }

    const server = createServer(async (req, res) => {
      secureHeaders(res);
      try {
        const address = server.address();
        const host = address && typeof address !== "string" ? `127.0.0.1:${address.port}` : "";
        if (!host || req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`) || req.headers["sec-fetch-site"] === "cross-site") {
          throw new ApiError(403, "Origem local não permitida.");
        }
        const target = req.url ?? ""; // Never resolve request paths against disk.
        // Links opened from other applications can append tracking parameters.
        // Ignore query strings only for the exact static-asset allowlist.
        const staticTarget = target.split("?", 1)[0];
        if (["/", "/index.html", "/app.js", "/app.css"].includes(staticTarget)) {
          if (req.method !== "GET") throw new ApiError(405, "Método não permitido.");
          return staticAsset(res, staticTarget === "/app.js" ? "app.js" : staticTarget === "/app.css" ? "app.css" : "index.html", token);
        }
        if (!target.startsWith("/api/")) throw new ApiError(404, "Rota não encontrada.");
        if (!authorized(req, token)) throw new ApiError(401, "Sessão local não autorizada.");
        if (target === "/api/health" && req.method === "GET") return json(res, 200, { status: "ok", mode: "synthetic" });
        if (target === "/api/projects") {
          if (req.method === "GET") return json(res, 200, { projects: db.prepare("SELECT id,name,description,createdAt FROM preview_projects ORDER BY rowid").all() });
          if (req.method === "POST") {
            const input = await body(req, ["name", "description"]);
            const name = field(input.name, "Nome", 120);
            const description = field(input.description, "Descrição", 1500, true);
            if (Number(db.prepare("SELECT COUNT(*) AS count FROM preview_projects").get()!.count) >= MAX_PROJECTS) throw new ApiError(409, "Limite de projetos da prévia atingido.");
            const project: Project = { id: randomUUID(), name, description, createdAt: new Date().toISOString() };
            db.prepare("INSERT INTO preview_projects VALUES (?, ?, ?, ?)").run(project.id, project.name, project.description, project.createdAt);
            return json(res, 201, project);
          }
          throw new ApiError(405, "Método não permitido.");
        }
        if (target === "/api/runs") {
          if (req.method === "GET") return json(res, 200, { runs: listCatalogRuns().map(runView) });
          if (req.method === "POST") {
            const input = await body(req, ["projectId", "title"]);
            const projectId = field(input.projectId, "Projeto", 40);
            const title = field(input.title, "Título", 160);
            if (!safeId.test(projectId)) throw new ApiError(400, "Identificador de projeto inválido.");
            if (!db.prepare("SELECT id FROM preview_projects WHERE id=?").get(projectId)) throw new ApiError(404, "Projeto não encontrado.");
            if (Number(db.prepare("SELECT COUNT(*) AS count FROM preview_runs").get()!.count) >= MAX_RUNS) throw new ApiError(409, "Limite de atividades da prévia atingido.");
            const item: CatalogRun = { id: randomUUID(), projectId, title, state: "pending" };
            db.prepare("INSERT INTO preview_runs VALUES (?, ?, ?, ?)").run(item.id, projectId, title, item.state);
            try {
              fixture.create(item.id, { agent: "developer@1", workspace: item.id, allowed: ["A", "B"], auto: true, capability: "write", destination: "synthetic", maxAttempts: 2 });
            } catch (error) {
              // Remove an unsuccessful registration only if no Router run exists.
              try { fixture.get(item.id); } catch (lookupError) {
                if (lookupError instanceof Error && lookupError.message === "Unknown fixture run") db.prepare("DELETE FROM preview_runs WHERE id=? AND state='pending'").run(item.id);
              }
              throw error;
            }
            db.prepare("UPDATE preview_runs SET state='ready' WHERE id=?").run(item.id);
            return json(res, 201, runView(item));
          }
          throw new ApiError(405, "Método não permitido.");
        }
        const match = target.match(/^\/api\/runs\/([a-z0-9_-]{1,40})\/advance$/);
        if (match) {
          if (req.method !== "POST") throw new ApiError(405, "Método não permitido.");
          await body(req, []);
          const item = db.prepare("SELECT id,projectId,title,state FROM preview_runs WHERE id=? AND state='ready'").get(match[1]) as CatalogRun | undefined;
          if (!item || !safeId.test(item.id)) throw new ApiError(404, "Atividade não encontrada.");
          advance(item.id);
          return json(res, 200, runView(item));
        }
        throw new ApiError(404, "Rota não encontrada.");
      } catch (error) {
        if (res.headersSent || res.destroyed) return;
        if (error instanceof ApiError) return json(res, error.status, { error: error.message });
        return json(res, 500, { error: "Falha no estado local da prévia. Nenhum resultado foi presumido." });
      }
    });
    server.requestTimeout = 10000;
    server.headersTimeout = 10000;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => { server.removeListener("error", reject); resolve(); });
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Preview did not bind a loopback port");
    let closing: Promise<void> | undefined;
    return {
      url: `http://127.0.0.1:${address.port}`,
      token,
      close() {
        return closing ??= new Promise<void>((resolve, reject) => {
          server.close(error => {
            if (error) return reject(error);
            try { db.close(); fixture.close(); lock.close(); resolve(); }
            catch (error) { reject(error); }
          });
        });
      },
    };
  } catch (error) {
    catalog?.close(); router?.close(); lock.close();
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Never print the ephemeral bearer token; only the local URL.
  startPreviewServer({ port: process.argv[2] === undefined ? 4317 : Number(process.argv[2]) }).then(preview => {
    console.log(`Prévia sintética local: ${preview.url}`);
    const stop = () => { void preview.close().catch(() => { process.exitCode = 1; }); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }).catch(() => {
    console.error("Não foi possível iniciar a prévia local. Verifique porta, runtime exclusivo e integridade do estado sintético.");
    process.exitCode = 1;
  });
}
