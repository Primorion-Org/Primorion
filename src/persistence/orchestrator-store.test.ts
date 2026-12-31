import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { captureExecutionSnapshot } from "../execution/providers/contract.ts";
import { InMemorySyntheticStore, type AttemptRecord, type AttemptState, type OrchestratorStore } from "../core/orchestrator/orchestrator.ts";
import { LeaseScheduler } from "../core/scheduler/leases.ts";
import { openDatabase, transaction } from "./database.ts";
import { operationalDatabasePath } from "./locations.ts";
import { SqliteGrants, SqliteOrchestratorStore } from "./orchestrator-store.ts";

const STATES: AttemptState[] = ["reserved", "dispatched", "awaiting-validation", "failed", "cancelled", "blocked", "stage-accepted"];
const attempt = (id: string, stageId = "s1", state: AttemptState = "reserved"): AttemptRecord => ({
  attempt: { id, runId: "r1", stageId, snapshotId: "snap", bindingId: "b", ordinal: 1, lease: { id: `l-${id}`, fencingToken: "1", expiresAtMs: 100 } },
  agentInstanceId: "a", authorizationRef: "g", state, outcome: null, blockedReason: null,
});
const event = { type: "x", state: null, reason: null, correlation: { runId: "r1", stageId: "s1", attemptId: "1", leaseId: "l" }, origin: { kind: "synthetic", sourceRef: "t", observedAtMs: 1 } } as const;
const snapshot = () => captureExecutionSnapshot({
  id: "snap", runId: "r1", stageId: "s1", projectRef: "p", agentInstanceId: "a", routingPolicyRevision: "1", eligibleBindings: [],
  definition: { id: "d", revision: "1", role: "r", instructionRefs: [], skillRefs: [], mcpRefs: [], scopeRef: "s", requiredCapabilities: [] },
});
function onDisk(run: (file: string) => void) {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-"));
  try { run(path.join(dir, "t.sqlite")); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("SQLite and the in-memory reference accept exactly the same transitions", () => {
  for (const from of STATES) for (const to of STATES) {
    const db = openDatabase(":memory:");
    const results = [new InMemorySyntheticStore(), new SqliteOrchestratorStore(db)].map((store: OrchestratorStore) => {
      store.reserveAttempt(attempt("1", "s1", from));
      return [store.transition("1", from, to, { blockedReason: "why" }), store.getAttempt("1")!.state, store.getAttempt("1")!.blockedReason];
    });
    assert.deepEqual(results[1], results[0], `${from} → ${to}`);
    db.close();
  }
});

test("one writer per stage, unique attempts, immutable snapshots and append-only events", () => {
  const db = openDatabase(":memory:");
  const store = new SqliteOrchestratorStore(db);
  store.putSnapshot(snapshot());
  assert.ok(Object.isFrozen(store.getSnapshot("snap")!.definition));
  assert.throws(() => store.putSnapshot(snapshot()), /immutable/);
  assert.equal(store.reserveAttempt(attempt("1")), "reserved");
  assert.equal(store.reserveAttempt(attempt("1")), "duplicate-attempt");
  assert.equal(store.reserveAttempt(attempt("2")), "stage-held");
  assert.equal(store.reserveAttempt(attempt("3", "s2")), "reserved");
  // The database refuses a second writer even if the code were bypassed.
  assert.throws(() => db.prepare("INSERT INTO attempts VALUES ('9','r1','s1','reserved','{}')").run(), /UNIQUE/);
  assert.equal(store.appendEvent(event).sequence, 1);
  assert.throws(() => store.appendEvent({ ...event, correlation: { ...event.correlation, leaseId: "" } }), /Uncorrelated/);
  assert.throws(() => db.exec("DELETE FROM attempt_events"), /append-only/);
  assert.equal(store.events("r1").length, 1);
  db.close();
});

test("two connections: second writer refused, state survives reopening, interrupted work is blocked and not replayed", () => onDisk(file => {
  const a = openDatabase(file);
  const b = openDatabase(file);
  assert.equal(new SqliteOrchestratorStore(a).reserveAttempt(attempt("1")), "reserved");
  assert.equal(new SqliteOrchestratorStore(b).reserveAttempt(attempt("2")), "stage-held");
  assert.equal(new SqliteOrchestratorStore(b).transition("1", "reserved", "dispatched"), true);
  assert.equal(new SqliteOrchestratorStore(a).transition("1", "reserved", "dispatched"), false);
  a.close(); b.close();
  const c = openDatabase(file);
  const store = new SqliteOrchestratorStore(c);
  assert.deepEqual(store.recoverInterrupted(5).map(r => [r.state, r.blockedReason]), [["blocked", "restart-effects-unknown"]]);
  assert.equal(store.recoverInterrupted(6).length, 0);
  assert.equal(store.reserveAttempt(attempt("2")), "stage-held");
  c.close();
}));

test("leases: shared capacity, fencing grows, expiry does not free, stale token fails", () => onDisk(file => {
  const a = openDatabase(file);
  const b = openDatabase(file);
  const one = new LeaseScheduler(a, 1);
  const two = new LeaseScheduler(b, 1);
  const req = (id: string, stageId: string, accountId: string, quotaGroup: string | null = null) => ({ runId: "r1", stageId, attemptId: id, accountId, quotaGroup, ttlMs: 10 });
  const first = one.acquire(req("1", "s1", "acc", "g"), 0);
  assert.ok(first.kind === "granted");
  assert.deepEqual(two.acquire(req("2", "s2", "acc"), 0), { kind: "refused", reason: "account-capacity" });
  assert.deepEqual(two.acquire(req("2", "s2", "other", "g"), 0), { kind: "refused", reason: "quota-capacity" });
  assert.deepEqual(two.acquire(req("2", "s1", "other"), 1000), { kind: "refused", reason: "stage-held" });
  const identity = { id: "1", runId: "r1", stageId: "s1", snapshotId: "x", bindingId: "x", ordinal: 1, lease: first.lease };
  assert.equal(two.verify(identity, 9), true);
  assert.equal(two.verify(identity, 10), false);
  assert.equal(two.release(first.lease.id, "reconciled", 11), true);
  assert.equal(two.release(first.lease.id, "again", 12), false);
  const next = two.acquire(req("3", "s1", "acc"), 12);
  assert.ok(next.kind === "granted" && Number(next.lease.fencingToken) === 2);
  assert.equal(one.verify(identity, 5), false);
  a.close(); b.close();
}));

test("revoking a run affects the next authorization read; failed transactions leave nothing behind", () => {
  const db = openDatabase(":memory:");
  const grants = new SqliteGrants(db);
  grants.issue({ ref: "g", state: "granted", runId: "r1", stageId: "s", snapshotId: "x", agentInstanceId: "a", bindingId: "b", scopeRef: "s", allowedContextRefs: [], allowedActionRefs: [], expiresAtMs: 9 });
  grants.revokeRun("r1");
  assert.equal(grants.current("g")!.state, "revoked");
  assert.throws(() => transaction(db, () => { transaction(db, () => db.exec("INSERT INTO settings VALUES ('a','b')")); throw new Error("x"); }), /x/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM settings").get()!.n, 0);
  db.close();
});

/** What version 6 added, taken back. */
const WITHOUT_9 = "DROP TABLE mcp_log; DROP TABLE mcp_keys;", WITHOUT_8 = `${WITHOUT_9} DROP TABLE chat_messages; DROP TABLE chats;`, WITHOUT_6 = `${WITHOUT_8} DROP TABLE drafts; DROP TABLE rule_log; DROP TABLE rules; ALTER TABLE runs DROP COLUMN source; ALTER TABLE runs DROP COLUMN stopped; ALTER TABLE modules DROP COLUMN criteria;`;
test("a version 1 database is upgraded without losing data", () => onDisk(file => {
  const db = openDatabase(file);
  // Rebuild the version 1 shape: drop what later versions added.
  db.exec(WITHOUT_6);
  db.exec("DROP TABLE comments; DROP TABLE messages; DROP TABLE modules");
  for (const column of ["pace", "max_tokens", "max_minutes"]) db.exec(`ALTER TABLE runs DROP COLUMN ${column}`);
  db.exec("DROP TABLE stage_outputs");
  for (const column of ["allow_agents", "checks", "main_kind", "parts"]) db.exec(`ALTER TABLE projects DROP COLUMN ${column}`);
  for (const column of ["mode", "budget_usd", "workspace", "branch", "base_commit", "candidate"]) db.exec(`ALTER TABLE runs DROP COLUMN ${column}`);
  db.exec("INSERT INTO projects VALUES ('p','P','',NULL,'w','[]',0,1,1); PRAGMA user_version=1");
  db.close();
  const upgraded = openDatabase(file);
  const row = upgraded.prepare("SELECT name, allow_agents, checks FROM projects").get()!;
  assert.deepEqual([row.name, row.allow_agents, row.checks], ["P", 0, "[]"]);
  const kept = new DatabaseSync(`${file}.formato-1`);
  assert.deepEqual([kept.prepare("PRAGMA user_version").get()!.user_version, kept.prepare("SELECT name FROM projects").get()!.name], [1, "P"], "the file as it was is kept beside it");
  kept.close();
  upgraded.exec(WITHOUT_6);
  upgraded.exec("DROP TABLE comments; DROP TABLE messages; DROP TABLE modules; ALTER TABLE projects DROP COLUMN main_kind; ALTER TABLE projects DROP COLUMN parts; ALTER TABLE runs DROP COLUMN pace; ALTER TABLE runs DROP COLUMN max_tokens; ALTER TABLE runs DROP COLUMN max_minutes; PRAGMA user_version=2");
  upgraded.close();
  const again = openDatabase(file);
  assert.deepEqual({ ...again.prepare("SELECT name, main_kind, parts FROM projects").get()! }, { name: "P", main_kind: "completo", parts: "[]" });
  again.close();
}));

/** A database in the format of version 4, with one setting. */
function older(file: string, value: string): void {
  const db = openDatabase(file);
  db.exec(`${WITHOUT_6} DROP TABLE comments; DROP TABLE messages; INSERT OR REPLACE INTO settings VALUES ('marca','${value}'); PRAGMA user_version=4`);
  db.close();
}
const mark = (file: string) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare("SELECT value FROM settings WHERE key='marca'").get()!.value; } finally { db.close(); } };
test("review by Codex 0.19.0, item 5: every upgrade keeps a copy of now, and an old copy is neither trusted nor replaced", () => onDisk(file => {
  older(file, "antiga");
  openDatabase(file).close();
  older(file, "atual"); // As after restoring an older file: the name of the copy is taken.
  openDatabase(file).close();
  assert.deepEqual([mark(`${file}.formato-4`), mark(`${file}.formato-4-2`)], ["antiga", "atual"]);
  writeFileSync(`${file}.formato-4-3`, "isto não é um banco");
  older(file, "terceira");
  openDatabase(file).close();
  assert.equal(readFileSync(`${file}.formato-4-3`, "utf8"), "isto não é um banco");
  assert.equal(mark(`${file}.formato-4-4`), "terceira");
}));
test("review by Codex 0.19.0, item 5: an upgrade that fails changes nothing and leaves no half copy", () => onDisk(file => {
  older(file, "x");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE messages (id INTEGER)"); // In the way of the upgrade.
  db.close();
  assert.throws(() => openDatabase(file), /messages/);
  assert.equal(existsSync(`${file}.formato-4`), false);
  const after = new DatabaseSync(file);
  assert.equal(after.prepare("PRAGMA user_version").get()!.user_version, 4);
  after.close();
}));

test("operational path is fixed at the checkout root; foreign or newer databases are refused", () => onDisk(file => {
  assert.match(operationalDatabasePath(), /[\\/]agent-harness\.sqlite$/);
  assert.throws(() => openDatabase("relative.sqlite"), /absolute/);
  const db = openDatabase(file);
  db.exec("PRAGMA user_version=99");
  db.close();
  assert.throws(() => openDatabase(file), /versão mais nova do Primorion.*formato 99/);
}));

test("format 5 becomes 6 with everything in it: approved rules arrive switched off, stopped runs say why, and the copy is kept", () => onDisk(file => {
  const db = openDatabase(file);
  db.exec(WITHOUT_6);
  db.exec(`INSERT INTO projects (id,name,description,workflow_id,team,created_at,updated_at) VALUES ('p-1','Loja','','w','[]',1,1);
    INSERT INTO modules VALUES ('m-1','p-1','Pedidos','x','[]',1);
    INSERT INTO incidents (id,signature,project_id,title,detail,severity,state,hypothesis,occurrences,proposal,created_at,updated_at) VALUES
      ('ERR-001','p-1:tests-testes','p-1','t','d','high','triage','',1,'{"name":"Zero","rule":"Testar zero","state":"approved","reason":"ok"}',1,2), ('ERR-002','manual:-:x',NULL,'t','d','low','triage','',1,'{"name":"N","rule":"R","state":"draft","reason":""}',1,2);`);
  const run = db.prepare("INSERT INTO runs (id,project_id,title,objective,criteria,scenario,require_approval,state,uncertain,blocked_reason,snapshot,counters,created_at) VALUES (?,'p-1','t','o','c','success',1,?,?,?,'{}','{}',1)");
  for (const row of [["R-001", "BLOCKED", 0, "A IA tem 2 perguntas antes de seguir."], ["R-002", "BLOCKED", 0, "Você interrompeu a etapa. O trabalho incompleto foi desfeito."], ["R-003", "BLOCKED", 1, "x"], ["R-004", "BLOCKED", 0, "Testes falharam"], ["R-005", "COMPLETED", 0, null]] as const) run.run(...row);
  db.exec("PRAGMA user_version=5");
  db.close();
  const now = openDatabase(file);
  assert.equal(now.prepare("SELECT count(*) AS n FROM drafts").get()!.n, 0);
  assert.deepEqual(now.prepare("SELECT stopped FROM runs ORDER BY id").all().map(r => r.stopped), ["pergunta", "interrompida", "incerta", "falha", null]);
  assert.deepEqual(now.prepare("SELECT incident_id, project_name, name, text, scope, active FROM rules").all().map(r => ({ ...r })), [{ incident_id: "ERR-001", project_name: "Loja", name: "Zero", text: "Testar zero", scope: "projeto", active: 0 }]);
  assert.equal(now.prepare("SELECT criteria FROM modules").get()!.criteria, "");
  now.close();
  const kept = new DatabaseSync(`${file}.formato-5`, { readOnly: true });
  assert.deepEqual([kept.prepare("PRAGMA user_version").get()!.user_version, kept.prepare("SELECT count(*) AS n FROM runs").get()!.n], [5, 5]);
  kept.close();
}));

test("a file of format 6, already in use without the drafts, gets them and keeps the rest", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-db-")), file = path.join(dir, "seis.sqlite"); let db = openDatabase(file);
  db.exec(`${WITHOUT_8} INSERT OR REPLACE INTO settings VALUES ('marca','fica'); DROP TABLE drafts; PRAGMA user_version=6`); db.close();
  db = openDatabase(file); assert.equal(db.prepare("SELECT value FROM settings WHERE key='marca'").get()!.value, "fica"); assert.equal(db.prepare("SELECT count(*) AS n FROM drafts").get()!.n, 0); assert.equal(Number(db.prepare("PRAGMA user_version").get()!.user_version), 9); db.close(); rmSync(dir, { recursive: true, force: true });
});

test("a file of format 7 gets the conversations and keeps the drafts, with a copy beside it", () => onDisk(file => {
  let db = openDatabase(file);
  db.exec(`${WITHOUT_8} INSERT INTO drafts (id, base, body, updated_at) VALUES ('rascunho-1', 0, '{}', 1); PRAGMA user_version=7`); db.close();
  db = openDatabase(file);
  assert.equal(db.prepare("SELECT count(*) AS n FROM drafts").get()!.n, 1);
  db.exec("INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c-1','x',1,1); INSERT INTO chat_messages (chat_id, author, state, body, at) VALUES ('c-1','ia','respondendo','',1)");
  assert.throws(() => db.exec("INSERT INTO chat_messages (chat_id, author, state, body, at) VALUES ('c-1','ia','respondendo','',1)"), /UNIQUE/, "one answer at a time, held by the file itself");
  db.exec("DELETE FROM chats"); assert.equal(db.prepare("SELECT count(*) AS n FROM chat_messages").get()!.n, 0);
  db.close(); assert.ok(existsSync(`${file}.formato-7`));
}));

test("a file of format 8 gets the connections of other AIs and keeps the conversations, with a copy beside it", () => onDisk(file => {
  let db = openDatabase(file);
  db.exec(`${WITHOUT_9} INSERT INTO chats (id, title, created_at, updated_at) VALUES ('c-1','fica',1,1); PRAGMA user_version=8`); db.close();
  db = openDatabase(file);
  assert.equal(db.prepare("SELECT title FROM chats").get()!.title, "fica");
  assert.equal(Number(db.prepare("PRAGMA user_version").get()!.user_version), 9);
  db.exec("INSERT INTO mcp_keys (id, name, client, hash, created_at) VALUES ('k1','Claude','claude-app','x',1); INSERT INTO mcp_log (key_id, tool, summary, outcome, at) VALUES ('k1','projetos','','ok',1)");
  assert.deepEqual({ ...db.prepare("SELECT active, may_start, per_hour FROM mcp_keys").get() }, { active: 1, may_start: 0, per_hour: 20 }, "starting is off until the person turns it on");
  assert.throws(() => db.exec("DELETE FROM mcp_log"), /append-only/); assert.throws(() => db.exec("UPDATE mcp_log SET tool='x'"), /append-only/);
  db.close(); assert.ok(existsSync(`${file}.formato-8`));
}));
