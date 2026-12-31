/**
 * Rules learned from errors. One is born when a person approves the proposal of an incident, and goes with every
 * execution created afterwards, frozen with it. It outlives its project, and counts how often the error came back.
 */
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CatalogError, choice, record } from "../catalog/registry.ts";
import { transaction } from "../persistence/database.ts";
import { redactSecrets } from "../telemetry/secrets.ts";

export const RULE_SCOPES = ["projeto", "todos"] as const;
export type RuleScope = typeof RULE_SCOPES[number];
export type Rule = Readonly<{
  id: string; name: string; text: string; scope: RuleScope; projectId: string | null; projectName: string; projectRemoved: boolean; on: boolean; incidentId: string;
  /** Times that the error came back in an execution that already carried the rule. */
  returned: number; lastReturnAt: number | null; createdAt: number; log: readonly Readonly<{ at: number; message: string }>[];
}>;
/** What goes with an execution. */
export type FrozenRule = Readonly<{ id: string; name: string; text: string }>;
/** Letters of all the rules that one execution may carry: each stage sends them again. */
export const MAX_RULES = 8_000;
/** The same error in another project has the same end. */
const kindOf = (signature: string) => signature.slice(signature.indexOf(":") + 1);

export class Rules {
  private readonly db: DatabaseSync;
  private readonly clock: () => number;
  constructor(db: DatabaseSync, clock: () => number) { this.db = db; this.clock = clock; }

  list(): Rule[] {
    const logs = Map.groupBy(this.db.prepare("SELECT rule_id, at, message FROM rule_log ORDER BY sequence DESC").all(), r => String(r.rule_id));
    const gone = new Set(String(this.db.prepare("SELECT value FROM settings WHERE key='gone'").get()?.value ?? "").split(","));
    return this.db.prepare("SELECT * FROM rules ORDER BY created_at, rowid").all().map(r => ({
      id: String(r.id), name: String(r.name), text: String(r.text), scope: r.scope as RuleScope, projectId: r.project_id as string | null, projectName: String(r.project_name), projectRemoved: gone.has(`project/${r.project_id}`),
      on: r.active === 1, incidentId: String(r.incident_id), returned: Number(r.returned), lastReturnAt: r.last_return_at === null ? null : Number(r.last_return_at), createdAt: Number(r.created_at),
      log: (logs.get(String(r.id)) ?? []).map(l => ({ at: Number(l.at), message: String(l.message) })),
    }));
  }
  get(id: string): Rule { return this.list().find(r => r.id === id) ?? (() => { throw new CatalogError("not-found", "Regra não encontrada."); })(); }
  /** What an execution of this project carries. */
  of(projectId: string): FrozenRule[] { return this.list().filter(r => r.on && (r.scope === "todos" || r.projectId === projectId)).map(({ id, name, text }) => ({ id, name, text })); }

  private note(id: string, message: string): void { this.db.prepare("INSERT INTO rule_log (rule_id, at, message) VALUES (?,?,?)").run(id, this.clock(), message); }
  private fit(): void {
    const on = this.list().filter(r => r.on), size = (rules: readonly Rule[]) => rules.reduce((n, r) => n + r.name.length + r.text.length, 0);
    const everywhere = size(on.filter(r => r.scope === "todos")), own = [...Map.groupBy(on.filter(r => r.scope === "projeto"), r => r.projectId).values()].map(size);
    if (everywhere + Math.max(0, ...own) > MAX_RULES) throw new CatalogError("conflict", `As regras ligadas passam de ${MAX_RULES.toLocaleString("pt-BR")} letras, e cada etapa as leria de novo. Desligue uma ou escreva mais curto.`);
  }

  /** Approving again the same incident changes its rule, and keeps the count. */
  approve(from: Readonly<{ incidentId: string; signature: string; projectId: string | null; name: string; text: string }>, scope: RuleScope): void {
    if (scope === "projeto" && !from.projectId) throw new CatalogError("invalid", "Este erro não é de um projeto. A regra precisa valer para todos.");
    transaction(this.db, () => {
      const now = this.clock(), known = this.db.prepare("SELECT id FROM rules WHERE incident_id=?").get(from.incidentId), id = known ? String(known.id) : `r-${randomUUID().slice(0, 8)}`;
      const project = from.projectId ? String(this.db.prepare("SELECT name FROM projects WHERE id=?").get(from.projectId)?.name ?? "") : "";
      if (known) this.db.prepare("UPDATE rules SET name=?, text=?, scope=?, active=1, updated_at=? WHERE id=?").run(from.name, redactSecrets(from.text), scope, now, id);
      else this.db.prepare("INSERT INTO rules (id, incident_id, signature, project_id, project_name, name, text, scope, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)")
        .run(id, from.incidentId, from.signature, from.projectId, project, from.name, redactSecrets(from.text), scope, now, now);
      this.fit();
      this.note(id, `Aprovada e ligada, para ${scope === "todos" ? "todos os projetos" : `o projeto “${project}”`}.`);
    });
  }
  change(id: string, input: unknown): Rule {
    const v = record(input, "Regra"), now = this.get(id);
    if (v.on !== undefined && typeof v.on !== "boolean") throw new CatalogError("invalid", "Informe se a regra fica ligada.");
    const on = typeof v.on === "boolean" ? v.on : now.on, scope = v.scope === undefined ? now.scope : choice(v.scope, RULE_SCOPES, "Onde a regra vale");
    if (scope === "projeto" && !now.projectId) throw new CatalogError("invalid", "Este erro não é de um projeto. A regra precisa valer para todos.");
    return transaction(this.db, () => {
      this.db.prepare("UPDATE rules SET active=?, scope=?, updated_at=? WHERE id=?").run(on ? 1 : 0, scope, this.clock(), id);
      this.fit();
      if (on !== now.on) this.note(id, on ? "Ligada." : "Desligada.");
      if (scope !== now.scope) this.note(id, scope === "todos" ? "Passou a valer para todos os projetos." : `Passou a valer só para “${now.projectName}”.`);
      return this.get(id);
    });
  }
  /** Counts only where the rule was really present: an execution that started before it proves nothing. */
  happened(signature: string, runId: string | null): void {
    if (!runId) return;
    const row = this.db.prepare("SELECT snapshot FROM runs WHERE id=?").get(runId);
    const carried = new Set(((row ? JSON.parse(String(row.snapshot)).rules ?? [] : []) as FrozenRule[]).map(r => r.id));
    if (carried.size) for (const r of this.db.prepare("SELECT id, signature FROM rules").all()) if (carried.has(String(r.id)) && kindOf(String(r.signature)) === kindOf(signature)) {
      this.db.prepare("UPDATE rules SET returned=returned+1, last_return_at=? WHERE id=?").run(this.clock(), r.id!);
      this.note(String(r.id), `O erro voltou em ${runId}, mesmo com a regra.`);
    }
  }
}
