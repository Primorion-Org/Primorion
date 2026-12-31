import assert from "node:assert/strict";
import { test } from "node:test";
import { projectFixture, type FixtureGrant, type ProjectionRequest, type Target } from "./policy.ts";

const target: Target = {
  instanceId: "agent-1", definitionId: "developer", definitionRevision: "1", role: "developer",
  grantRef: "grant-1", projectRef: "atlas", runId: "run-1", stageId: "stage-1",
  snapshotId: "snapshot-1", bindingId: "binding-1", destinationRef: "mock-a",
  scopeRef: "scope-1", action: "write",
};
const packet = {
  scopeRef: "scope-1", planRef: "plan-1", checkpointRef: "checkpoint-1",
  contextRefs: ["required", "extra"], evidenceRefs: ["evidence-1"],
  verifiedActionRefs: ["done"], pendingActionRefs: ["next"], uncertainActionRefs: [],
};
const request: ProjectionRequest = {
  target, packet, exclusion: "confirmed", reconciliation: "confirmed", optionalContextRefs: ["extra"],
};
const grant: FixtureGrant = {
  target, state: "active", validFromMs: 10, expiresAtMs: 20,
  allow: { ...packet, contextRefs: ["required", "unrequested"] },
};

test("minimal projection copies lists, omits optional context and never adds available data", () => {
  const result = projectFixture(request, [grant], 10);
  assert.ok(result.allowed);
  assert.deepEqual(result.continuation, { ...packet, contextRefs: ["required"] });
  assert.notEqual(result.continuation.evidenceRefs, packet.evidenceRefs);
});

test("all target coordinates must match, even the grant reference", () => {
  for (const field of Object.keys(target)) {
    const other = { ...target, [field]: field === "action" ? "read" : "different" };
    assert.equal(projectFixture(request, [{ ...grant, target: other }], 11).allowed, false, field);
  }
});

test("invalid matching scopes or actions cannot authorize themselves", () => {
  for (const scopeRef of ["", "../atlas", " ", "C:\\fixture", "scope/other"]) {
    const invalid = { ...target, scopeRef };
    const data = { ...packet, scopeRef };
    assert.equal(projectFixture({ ...request, target: invalid, packet: data },
      [{ ...grant, target: invalid, allow: data }], 11).allowed, false);
  }
  const invalid = { ...target, action: "unknown" } as unknown as Target;
  assert.equal(projectFixture({ ...request, target: invalid }, [{ ...grant, target: invalid }], 11).allowed, false);
});

test("reference alone, missing or ambiguous lookup and unknown state deny", () => {
  for (const matches of [[], [grant, grant], [{ grantRef: target.grantRef }], [{ ...grant, state: "unknown" }]]) {
    assert.deepEqual(projectFixture(request, matches as FixtureGrant[], 12), { allowed: false, reason: "grant" });
  }
});

test("fresh grant and clock are evaluated on every call, with exclusive expiration", () => {
  for (const now of [9, 20, 21, NaN, Infinity, 10.5]) {
    assert.equal(projectFixture(request, [grant], now).allowed, false);
  }
  assert.ok(projectFixture(request, [grant], 19).allowed);
  assert.equal(projectFixture(request, [{ ...grant, state: "revoked" }], 19).allowed, false);
  const expanded = projectFixture(request, [{ ...grant, allow: packet }], 19);
  assert.ok(expanded.allowed);
  assert.deepEqual(expanded.continuation.contextRefs, packet.contextRefs);
  assert.equal(projectFixture(request, [{ ...grant, allow: { ...packet, contextRefs: [] } }], 19).allowed, false);
});

test("no partial packet on missing mandatory data or mismatched scope", () => {
  for (const changes of [{ planRef: null }, { checkpointRef: null }, { evidenceRefs: [] },
    { verifiedActionRefs: [] }, { pendingActionRefs: [] }, { scopeRef: "other" }]) {
    const result = projectFixture(request, [{ ...grant, allow: { ...grant.allow, ...changes } }], 11);
    assert.ok(!result.allowed);
    assert.ok(!("continuation" in result));
  }
  assert.equal(projectFixture({ ...request, optionalContextRefs: [] }, [grant], 11).allowed, false);
});

test("unresolved effects or missing exclusion block even with an explicit allowlist", () => {
  for (const change of [{ exclusion: "unknown" }, { reconciliation: "unknown" }] as const) {
    assert.equal(projectFixture({ ...request, ...change }, [grant], 11).allowed, false);
  }
  for (const change of [{ uncertainActionRefs: ["unsettled"] }, { evidenceRefs: [] },
    { pendingActionRefs: ["done"] }, { evidenceRefs: new Array<string>(1) },
    { contextRefs: ["required", "required", "extra"] }, { scopeRef: "other" }]) {
    const data = { ...packet, ...change };
    assert.equal(projectFixture({ ...request, packet: data }, [{ ...grant, allow: data }], 11).allowed, false);
  }
});
