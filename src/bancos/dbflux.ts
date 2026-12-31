/**
 * What the Primorion writes in the DBFlux, and what it checks there before every question of an AI.
 *
 * The DBFlux 0.13.1 has no command to create a connection or a permission: both live in its `dbflux.db` (SQLite, WAL), which its own
 * manual tells to edit when there is no window. So this file writes there, with care: a copy first, one transaction, and only when the
 * format is one that was read line by line (`FORMATS`). An unknown format is never written.
 *
 * The password is never here. It goes to the safe of the system (`cofre.ts`), in the entry that the DBFlux reads by the id of the profile.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { KINDS, type Kind } from "./regras.ts";

/** The name under which the Primorion speaks to the DBFlux. Its own, so that nothing given to another program reaches it. */
export const CLIENT = "primorion";
export const ROLE = "builtin/read-only";
/** The formats of `dbflux.db` that were read: how many migrations, the last one, and the mark of all the names. */
export const FORMATS: readonly Readonly<{ dbflux: string; count: number; last: string; mark: string }>[] = [
  { dbflux: "0.13.1", count: 63, last: "060_cfg_proxy_ca_certificate", mark: "22e406930181ef0190177e0fcc4f071bc9a0d489d31f4d075880602df7fdc78e" },
];
export class DbfluxError extends Error {}

export type Places = Readonly<{ exe: string | null; db: string; /** Arguments that come before `mcp`. Only the tests use it, to run a DBFlux of pretend with the Node.js. */ pre?: readonly string[] }>;
/** Where the DBFlux keeps its file: the same rule of its code (`dirs::data_dir()` + `dbflux/dbflux.db`). */
export function dataFile(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string {
  if (platform === "win32") return path.win32.join(env.APPDATA ?? path.win32.join(env.USERPROFILE ?? homedir(), "AppData", "Roaming"), "dbflux", "dbflux.db");
  if (platform === "darwin") return path.join(env.HOME ?? homedir(), "Library", "Application Support", "dbflux", "dbflux.db");
  return path.join(env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(env.HOME ?? homedir(), ".local", "share"), "dbflux", "dbflux.db");
}
/** The program. `PRIMORION_DBFLUX` is for the tests and for an unusual installation. */
export function locate(env: NodeJS.ProcessEnv = process.env, platform = process.platform): Places {
  const candidates = platform === "win32"
    ? [env.PRIMORION_DBFLUX, env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, "Programs", "DBFlux", "dbflux.exe"), env.ProgramFiles && path.win32.join(env.ProgramFiles, "DBFlux", "dbflux.exe"), env["ProgramFiles(x86)"] && path.win32.join(env["ProgramFiles(x86)"]!, "DBFlux", "dbflux.exe")]
    : [env.PRIMORION_DBFLUX, "/usr/local/bin/dbflux", "/usr/bin/dbflux", path.join(env.HOME ?? homedir(), ".local", "bin", "dbflux"), "/Applications/DBFlux.app/Contents/MacOS/dbflux"];
  return { exe: candidates.find((c): c is string => !!c && path.isAbsolute(c) && existsSync(c)) ?? null, db: dataFile(env, platform), ...(env.PRIMORION_DBFLUX_ANTES ? { pre: [env.PRIMORION_DBFLUX_ANTES] } : {}) };
}

/** What the person typed, without the password. It is also what must still be there before each question. */
export type Target = Readonly<{ kind: Kind; name: string; host: string; port: number; database: string; user: string; file: string; /** `false`: the server offers no encrypted connection, and the person was told. */ secure: boolean }>;
/** Encrypted or not, and never "whichever works": that would fall back to an open connection without telling. The names are the ones each driver of the DBFlux reads. */
const sslOf = (target: Target) => target.kind === "postgres" ? (target.secure ? "require" : "disable") : target.secure ? "REQUIRED" : "DISABLED";
type Db = DatabaseSync;
const all = <T>(db: Db, sql: string, ...values: (string | number)[]) => db.prepare(sql).all(...values) as T[];

/** `null`: a format that was read. Otherwise, why not. */
export function formatProblem(db: Db): string | null {
  let names: string[];
  try { names = all<{ name: string }>(db, "SELECT name FROM sys_migrations ORDER BY name").map(r => r.name); } catch { return "Este arquivo não parece ser do DBFlux."; }
  const mark = createHash("sha256").update(names.join("\n")).digest("hex");
  if (FORMATS.some(f => f.count === names.length && f.last === names.at(-1) && f.mark === mark)) return null;
  return `O DBFlux deste computador guarda os dados em um formato que este Primorion ainda não conhece (${names.length} mudanças, a última “${String(names.at(-1)).slice(0, 60)}”). Para não estragar nada, o Primorion não grava nele. Conhecido: DBFlux ${FORMATS.map(f => f.dbflux).join(", ")}.`;
}

const open = (file: string, readOnly: boolean): Db => {
  const db = new DatabaseSync(file, { readOnly });
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  return db;
};

/**
 * The second lock, read from the file at every call: the connection still exists, is still read-only, still points to the same place,
 * and the Primorion still has on it the role that only reads, and nothing more. Returns why not, or `null`.
 * Anything that this does not understand counts as loosened.
 */
export function lockProblem(file: string, id: string, target: Target): string | null {
  let db: Db;
  try { db = open(file, true); } catch { return "Não consegui abrir os dados do DBFlux para conferir a trava."; }
  try {
    const format = formatProblem(db); if (format) return format;
    const clients = all<{ active: number }>(db, "SELECT active FROM cfg_trusted_clients WHERE client_id = ?", CLIENT);
    if (clients.length !== 1 || clients[0]!.active !== 1) return "O DBFlux não reconhece mais o Primorion (o cadastro dele foi tirado ou desligado).";
    const [profile] = all<Record<string, unknown>>(db, "SELECT * FROM cfg_connection_profiles WHERE id = ?", id);
    if (!profile) return "Esta conexão não existe mais no DBFlux.";
    if (profile.read_only !== 1) return "Alguém tirou o “somente leitura” desta conexão no DBFlux.";
    const kind = KINDS[target.kind];
    if (profile.kind !== kind.dbflux || profile.driver_id !== kind.driver || profile.access_kind !== "direct" || profile.access_provider || profile.auth_profile_id || profile.proxy_profile_id || profile.ssh_tunnel_profile_id || profile.custom_environment_id || profile.environment_rule_override) return "O tipo ou o caminho desta conexão foi mudado no DBFlux.";
    const configs = all<Record<string, unknown>>(db, "SELECT * FROM cfg_connection_driver_configs WHERE profile_id = ?", id);
    const same = (a: unknown, b: string | number) => (a ?? (typeof b === "number" ? 0 : "")) === b;
    const c = configs[0];
    if (configs.length !== 1 || !c || c.config_key !== kind.dbflux || c.use_uri !== 0 || c.uri || c.ssh_tunnel_host || c.ssh_config_host || c.external_kind || c.external_values_json || c.sqlite_connection_id || c.ssl_cert || c.ssl_key
      || (kind.file ? !same(c.sqlite_path, target.file) || c.host || c.user : !same(c.host, target.host) || !same(c.port, target.port) || !same(c.user, target.user) || !same(c.database_name, target.database) || c.ssl_mode !== sslOf(target) || c.sqlite_path)) return "O endereço desta conexão foi mudado no DBFlux: ela não aponta mais para o banco que você ligou.";
    const governance = all<{ governance_key: string; governance_value: string | null }>(db, "SELECT governance_key, governance_value FROM cfg_connection_profile_governance WHERE profile_id = ?", id);
    if (governance.length !== 1 || governance[0]!.governance_key !== "enabled" || governance[0]!.governance_value !== "true") return "A permissão de IA desta conexão foi mudada no DBFlux.";
    const bindings = all<{ id: string; actor_id: string }>(db, "SELECT id, actor_id FROM cfg_connection_profile_governance_bindings WHERE profile_id = ?", id);
    if (bindings.length !== 1 || bindings[0]!.actor_id !== CLIENT) return "As permissões desta conexão foram mudadas no DBFlux: há outro programa nela, ou o Primorion saiu.";
    const roles = all<{ role_id: string }>(db, "SELECT role_id FROM cfg_connection_profile_gov_binding_roles WHERE binding_id = ?", bindings[0]!.id);
    const policies = all<{ policy_id: string }>(db, "SELECT policy_id FROM cfg_connection_profile_gov_binding_policies WHERE binding_id = ?", bindings[0]!.id);
    if (roles.length !== 1 || roles[0]!.role_id !== ROLE || policies.length) return "Alguém deu ao Primorion, no DBFlux, mais do que ler esta conexão.";
    // What makes the DBFlux run a program or take a value from elsewhere when it connects.
    for (const tableName of ["cfg_connection_profile_hooks", "cfg_hook_bindings", "cfg_connection_profile_value_refs", "cfg_connection_profile_access_params"])
      if (all(db, `SELECT 1 FROM ${tableName} WHERE profile_id = ? LIMIT 1`, id).length) return "Esta conexão ganhou, no DBFlux, um comando ou um valor de fora que o Primorion não pôs.";
    return null;
  } catch { return "Não consegui conferir a trava desta conexão no DBFlux."; } finally { db.close(); }
}

const COPIES = 5, COPY = /^dbflux\.db\.antes-do-primorion-[\dTZ-]+$/;
/** A whole copy, good even with the DBFlux open, beside the file. Only the last five of ours are kept. It has no password: the DBFlux keeps none there. */
function copyFirst(db: Db, file: string, clock: () => number): string {
  const folder = path.dirname(file), copy = path.join(folder, `dbflux.db.antes-do-primorion-${new Date(clock()).toISOString().replace(/[:.]/g, "-")}`);
  if (existsSync(copy)) rmSync(copy);
  db.prepare("VACUUM INTO ?").run(copy);
  const old = readdirSync(folder).filter(f => COPY.test(f)).sort().slice(0, -COPIES);
  for (const f of old) try { rmSync(path.join(folder, f)); } catch { /* it stays */ }
  return copy;
}
/** One change, whole or not at all: the format is checked, the copy is made, and then one transaction. */
function change<T>(file: string, clock: () => number, work: (db: Db) => T): Readonly<{ value: T; copy: string }> {
  if (!existsSync(file)) throw new DbfluxError("Não achei os dados do DBFlux neste computador.");
  let db: Db;
  try { db = open(file, false); } catch { throw new DbfluxError("Não consegui abrir os dados do DBFlux."); }
  try {
    const format = formatProblem(db); if (format) throw new DbfluxError(format);
    let copy: string;
    try { copy = copyFirst(db, file, clock); } catch { throw new DbfluxError("Não consegui fazer a cópia de segurança dos dados do DBFlux. Nada foi mudado."); }
    try { db.exec("BEGIN IMMEDIATE"); } catch { throw new DbfluxError("O DBFlux está gravando agora. Tente de novo em instantes. Nada foi mudado."); }
    try { const value = work(db); db.exec("COMMIT"); return { value, copy }; }
    catch (error) { try { db.exec("ROLLBACK"); } catch { /* nothing was kept */ } throw error instanceof DbfluxError ? error : new DbfluxError("Não consegui gravar no DBFlux. Nada foi mudado."); }
  } finally { db.close(); }
}

const rows = (db: Db, id: string, target: Target) => {
  const kind = KINDS[target.kind], binding = `${id}-primorion`;
  db.prepare("DELETE FROM cfg_connection_profiles WHERE id = ?").run(id);
  const known = all<{ active: number }>(db, "SELECT active FROM cfg_trusted_clients WHERE client_id = ?", CLIENT);
  if (known.length > 1 || known[0]?.active === 0) db.prepare("DELETE FROM cfg_trusted_clients WHERE client_id = ?").run(CLIENT);
  if (known.length !== 1 || known[0]!.active !== 1) db.prepare("INSERT INTO cfg_trusted_clients (id, client_id, name, active) VALUES (?, ?, 'Primorion', 1)").run(`${CLIENT}-${randomUUID().slice(0, 8)}`, CLIENT);
  db.prepare("INSERT INTO cfg_connection_profiles (id, name, driver_id, kind, access_kind, save_password, read_only) VALUES (?, ?, ?, ?, 'direct', ?, 1)").run(id, target.name, kind.driver, kind.dbflux, kind.file ? 0 : 1);
  if (kind.file) db.prepare("INSERT INTO cfg_connection_driver_configs (id, profile_id, config_key, sqlite_path) VALUES (?, ?, ?, ?)").run(`${id}-config`, id, kind.dbflux, target.file);
  else db.prepare("INSERT INTO cfg_connection_driver_configs (id, profile_id, config_key, host, port, user, database_name, ssl_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(`${id}-config`, id, kind.dbflux, target.host, target.port, target.user, target.database, sslOf(target));
  db.prepare("INSERT INTO cfg_connection_profile_governance (id, profile_id, governance_key, governance_value) VALUES (?, ?, 'enabled', 'true')").run(`${id}-mcp`, id);
  db.prepare("INSERT INTO cfg_connection_profile_governance_bindings (id, profile_id, actor_id) VALUES (?, ?, ?)").run(binding, id, CLIENT);
  db.prepare("INSERT INTO cfg_connection_profile_gov_binding_roles (id, binding_id, role_id) VALUES (?, ?, ?)").run(`${binding}-papel`, binding, ROLE);
};

/** Writes (or writes again, as it was) the connection, read-only, with the Primorion as the only program on it. Returns the copy made before. */
export function register(file: string, id: string, target: Target, clock: () => number): string {
  return change(file, clock, db => {
    const taken = all<{ id: string }>(db, "SELECT id FROM cfg_connection_profiles WHERE name = ? AND id <> ?", target.name, id);
    if (taken.length) throw new DbfluxError(`Já existe no DBFlux uma conexão chamada “${target.name}”. Escolha outro nome.`);
    rows(db, id, target);
  }).copy;
}
/** Takes the connection and its permission. With no other connection of the Primorion left, its name leaves the DBFlux too. */
export function unregister(file: string, id: string, clock: () => number): string {
  return change(file, clock, db => {
    db.prepare("DELETE FROM cfg_connection_profiles WHERE id = ?").run(id);
    // Rows that an older DBFlux would leave behind without the cascade.
    for (const t of ["cfg_connection_driver_configs", "cfg_connection_profile_governance", "cfg_connection_profile_governance_bindings"]) db.prepare(`DELETE FROM ${t} WHERE profile_id = ?`).run(id);
    if (!all(db, "SELECT 1 FROM cfg_connection_profile_governance_bindings WHERE actor_id = ? LIMIT 1", CLIENT).length) db.prepare("DELETE FROM cfg_trusted_clients WHERE client_id = ?").run(CLIENT);
  }).copy;
}
/** The folder of the file, made if the DBFlux never ran. */
export const ensureFolder = (file: string) => mkdirSync(path.dirname(file), { recursive: true });
