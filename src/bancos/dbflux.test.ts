import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { CLIENT, dataFile, DbfluxError, lockProblem, register, unregister, type Target } from "./dbflux.ts";

const ID = "11111111-2222-4333-8444-555555555555", OTHER = "99999999-2222-4333-8444-555555555555";
const pg: Target = { kind: "postgres", name: "Loja", host: "db.exemplo.test", port: 5432, database: "loja", user: "leitor", file: "", secure: true };
const lite: Target = { kind: "sqlite", name: "Arquivo", host: "", port: 0, database: "", user: "", file: "/dados/loja.db", secure: true };
/** An empty `dbflux.db` with the format of the 0.13.1. */
function fresh() {
  const folder = mkdtempSync(path.join(tmpdir(), "primorion-dbflux-")), file = path.join(folder, "dbflux.db"), db = new DatabaseSync(file);
  db.exec(readFileSync(new URL("./dbflux-0.13.1.sql", import.meta.url), "utf8")); db.close();
  const sql = (text: string, ...values: (string | number)[]) => { const d = new DatabaseSync(file); d.exec("PRAGMA foreign_keys = ON"); try { return d.prepare(text).all(...values) as any[]; } finally { d.close(); } };
  return { folder, file, sql, end: () => rmSync(folder, { recursive: true, force: true }) };
}
let tick = Date.UTC(2026, 11, 28); const clock = () => tick += 1000;

test("where the DBFlux keeps its file, as its own code decides", () => {
  assert.equal(dataFile({ APPDATA: "C:\\Users\\ana\\AppData\\Roaming" }, "win32"), "C:\\Users\\ana\\AppData\\Roaming\\dbflux\\dbflux.db");
  assert.equal(dataFile({ HOME: "/home/ana" }, "linux"), "/home/ana/.local/share/dbflux/dbflux.db");
  assert.equal(dataFile({ HOME: "/home/ana", XDG_DATA_HOME: "/dados" }, "linux"), "/dados/dbflux/dbflux.db");
});

test("the connection is born read-only, with the Primorion alone on it and only the role that reads; a copy is made first", () => {
  const { file, folder, sql, end } = fresh();
  try {
    const copy = register(file, ID, pg, clock);
    assert.ok(existsSync(copy) && path.dirname(copy) === folder);
    const before = new DatabaseSync(copy, { readOnly: true }); assert.equal((before.prepare("SELECT count(*) n FROM cfg_connection_profiles").get() as any).n, 0, "the copy is of before"); before.close();
    const [profile] = sql("SELECT * FROM cfg_connection_profiles");
    assert.deepEqual([profile.id, profile.name, profile.driver_id, profile.kind, profile.access_kind, profile.read_only, profile.save_password], [ID, "Loja", "postgres", "Postgres", "direct", 1, 1]);
    const [config] = sql("SELECT * FROM cfg_connection_driver_configs");
    assert.deepEqual([config.config_key, config.host, config.port, config.user, config.database_name, config.ssl_mode, config.password_secret_ref, config.uri], ["Postgres", "db.exemplo.test", 5432, "leitor", "loja", "require", null, null]);
    assert.deepEqual(sql("SELECT client_id, active FROM cfg_trusted_clients").map(r => ({ ...r })), [{ client_id: CLIENT, active: 1 }]);
    assert.deepEqual(sql("SELECT actor_id FROM cfg_connection_profile_governance_bindings").map(r => r.actor_id), [CLIENT]);
    assert.deepEqual(sql("SELECT role_id FROM cfg_connection_profile_gov_binding_roles").map(r => r.role_id), ["builtin/read-only"]);
    assert.deepEqual(sql("SELECT governance_key k, governance_value v FROM cfg_connection_profile_governance").map(r => [r.k, r.v]), [["enabled", "true"]]);
    assert.equal(lockProblem(file, ID, pg), null);
    // Nowhere in the file is there a place where a password was put.
    assert.equal(sql("SELECT count(*) n FROM cfg_connection_profile_value_refs")[0].n, 0);
    register(file, OTHER, lite, clock);
    assert.deepEqual(sql("SELECT save_password, read_only FROM cfg_connection_profiles WHERE id = ?", OTHER).map(r => [r.save_password, r.read_only]), [[0, 1]]);
    assert.equal(sql("SELECT count(*) n FROM cfg_trusted_clients")[0].n, 1, "one name for the Primorion, whatever the number of connections");
    assert.throws(() => register(file, "22222222-2222-4333-8444-555555555555", pg, clock), /Já existe no DBFlux uma conexão chamada “Loja”/);
  } finally { end(); }
});

test("an unknown format is never written, and it is said", () => {
  const { file, sql, end } = fresh();
  try {
    sql("INSERT INTO sys_migrations (name) VALUES ('061_something_new')");
    assert.throws(() => register(file, ID, pg, clock), (e: unknown) => e instanceof DbfluxError && /formato que este Primorion ainda não conhece/.test(e.message) && /061_something_new/.test(e.message));
    assert.equal(sql("SELECT count(*) n FROM cfg_connection_profiles")[0].n, 0); assert.equal(sql("SELECT count(*) n FROM cfg_trusted_clients")[0].n, 0);
    assert.equal(readdirSync(path.dirname(file)).filter(f => f.includes("antes-do-primorion")).length, 0, "not even a copy");
    assert.match(lockProblem(file, ID, pg)!, /formato/);
    assert.throws(() => unregister(file, ID, clock), DbfluxError);
  } finally { end(); }
  const other = fresh();
  try { other.sql("DROP TABLE sys_migrations"); assert.throws(() => register(other.file, ID, pg, clock), /não parece ser do DBFlux/); } finally { other.end(); }
  assert.throws(() => register(path.join(tmpdir(), "nao-existe", "dbflux.db"), ID, pg, clock), /Não achei os dados do DBFlux/);
});

test("a write that fails in the middle leaves nothing", () => {
  const { file, sql, end } = fresh();
  try {
    sql("CREATE TRIGGER quebra BEFORE INSERT ON cfg_connection_profile_gov_binding_roles BEGIN SELECT RAISE(ABORT, 'no'); END");
    assert.throws(() => register(file, ID, pg, clock), /Nada foi mudado/);
    for (const t of ["cfg_connection_profiles", "cfg_connection_driver_configs", "cfg_trusted_clients", "cfg_connection_profile_governance", "cfg_connection_profile_governance_bindings"]) assert.equal(sql(`SELECT count(*) n FROM ${t}`)[0].n, 0, t);
  } finally { end(); }
});

test("every way of loosening the second lock is seen", () => {
  const loosen: [string, string, RegExp][] = [
    ["read-only off", `UPDATE cfg_connection_profiles SET read_only = 0 WHERE id = '${ID}'`, /somente leitura/],
    ["another role", `UPDATE cfg_connection_profile_gov_binding_roles SET role_id = 'builtin/admin'`, /mais do que ler/],
    ["one more role", `INSERT INTO cfg_connection_profile_gov_binding_roles (id, binding_id, role_id) VALUES ('x', '${ID}-primorion', 'builtin/write')`, /mais do que ler/],
    ["a policy", `INSERT INTO cfg_connection_profile_gov_binding_policies (id, binding_id, policy_id) VALUES ('x', '${ID}-primorion', 'minha')`, /mais do que ler/],
    ["another program on it", `INSERT INTO cfg_connection_profile_governance_bindings (id, profile_id, actor_id) VALUES ('x', '${ID}', 'claude-code')`, /outro programa/],
    ["no binding", `DELETE FROM cfg_connection_profile_governance_bindings`, /Primorion saiu/],
    ["MCP off", `UPDATE cfg_connection_profile_governance SET governance_value = 'false'`, /permissão de IA/],
    ["client off", `UPDATE cfg_trusted_clients SET active = 0`, /não reconhece mais o Primorion/],
    ["client gone", `DELETE FROM cfg_trusted_clients`, /não reconhece mais o Primorion/],
    ["another host", `UPDATE cfg_connection_driver_configs SET host = 'producao.exemplo.test'`, /não aponta mais/],
    ["another database", `UPDATE cfg_connection_driver_configs SET database_name = 'financeiro'`, /não aponta mais/],
    ["another user", `UPDATE cfg_connection_driver_configs SET user = 'postgres'`, /não aponta mais/],
    ["another port", `UPDATE cfg_connection_driver_configs SET port = 5433`, /não aponta mais/],
    ["by address", `UPDATE cfg_connection_driver_configs SET use_uri = 1, uri = 'postgres://x'`, /não aponta mais/],
    ["encryption off", `UPDATE cfg_connection_driver_configs SET ssl_mode = 'disable'`, /não aponta mais/],
    ["a tunnel", `UPDATE cfg_connection_driver_configs SET ssh_tunnel_host = 'salto'`, /não aponta mais/],
    ["another driver", `UPDATE cfg_connection_profiles SET driver_id = 'rpc:algo' WHERE id = '${ID}'`, /tipo ou o caminho/],
    ["a command on connecting", `INSERT INTO cfg_connection_profile_hooks (id, profile_id, phase, hook_kind, command) VALUES ('x', '${ID}', 'pre_connect', 'command', 'calc.exe')`, /comando ou um valor de fora/],
    ["a value from elsewhere", `INSERT INTO cfg_connection_profile_value_refs (id, profile_id, ref_key, ref_kind, ref_value) VALUES ('x', '${ID}', 'host', 'env', 'X')`, /comando ou um valor de fora/],
    ["removed", `DELETE FROM cfg_connection_profiles WHERE id = '${ID}'`, /não existe mais/],
  ];
  for (const [what, change, says] of loosen) {
    const { file, sql, end } = fresh();
    try { register(file, ID, pg, clock); assert.equal(lockProblem(file, ID, pg), null); sql(change); assert.match(lockProblem(file, ID, pg) ?? "nada", says, what); register(file, ID, pg, clock); assert.equal(lockProblem(file, ID, pg), null, `${what}: written again as it was`); } finally { end(); }
  }
  assert.match(lockProblem(path.join(tmpdir(), "nao-existe", "dbflux.db"), ID, pg)!, /Não consegui/);
});

test("disconnecting takes the connection and the permission, and the name of the Primorion with the last one; what is of the person stays", () => {
  const { file, sql, end } = fresh();
  try {
    sql("INSERT INTO cfg_trusted_clients (id, client_id, name, active) VALUES ('c', 'claude-code', 'Claude Code', 1)");
    sql("INSERT INTO cfg_connection_profiles (id, name, driver_id, kind, access_kind) VALUES ('minha', 'Minha', 'sqlite', 'SQLite', 'direct')");
    register(file, ID, pg, clock); register(file, OTHER, lite, clock);
    unregister(file, ID, clock);
    assert.deepEqual(sql("SELECT id FROM cfg_connection_profiles ORDER BY id").map(r => r.id), [OTHER, "minha"].sort());
    for (const t of ["cfg_connection_driver_configs", "cfg_connection_profile_governance", "cfg_connection_profile_governance_bindings"]) assert.equal(sql(`SELECT count(*) n FROM ${t} WHERE profile_id = ?`, ID)[0].n, 0, t);
    assert.equal(sql("SELECT count(*) n FROM cfg_connection_profile_gov_binding_roles")[0].n, 1);
    assert.equal(sql("SELECT count(*) n FROM cfg_trusted_clients WHERE client_id = ?", CLIENT)[0].n, 1);
    unregister(file, OTHER, clock);
    assert.deepEqual(sql("SELECT client_id FROM cfg_trusted_clients").map(r => r.client_id), ["claude-code"]);
    assert.deepEqual(sql("SELECT id FROM cfg_connection_profiles").map(r => r.id), ["minha"]);
    for (let i = 0; i < 6; i++) register(file, ID, pg, clock);
    assert.equal(readdirSync(path.dirname(file)).filter(f => f.includes("antes-do-primorion")).length, 5, "only the last five copies are kept");
  } finally { end(); }
});
