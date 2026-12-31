import type { ContinuationPacket, LogicalAgentIdentity } from "../execution/providers/contract.ts";

export type Target = LogicalAgentIdentity & Readonly<{
  grantRef: string;
  projectRef: string;
  runId: string;
  stageId: string;
  snapshotId: string;
  bindingId: string;
  destinationRef: string;
  scopeRef: string;
  action: "read" | "write" | "review";
}>;

export type FixtureGrant = Readonly<{
  target: Target;
  state: "active" | "revoked";
  validFromMs: number;
  expiresAtMs: number;
  allow: ContinuationPacket;
}>;

export type ProjectionRequest = Readonly<{
  target: Target;
  packet: ContinuationPacket;
  optionalContextRefs: readonly string[];
  exclusion: "confirmed" | "unknown";
  reconciliation: "confirmed" | "unknown";
}>;

type Decision =
  | { allowed: false; reason: "invalid" | "grant" | "unresolved" | "required-reference" }
  | { allowed: true; continuation: ContinuationPacket };

const fields = [
  "instanceId", "definitionId", "definitionRevision", "role", "grantRef", "projectRef",
  "runId", "stageId", "snapshotId", "bindingId", "destinationRef", "scopeRef", "action",
] as const satisfies readonly (keyof Target)[];

function id(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}

function refs(values: readonly string[]): boolean {
  if (!Array.isArray(values)) return false;
  const seen = new Set<string>();
  for (const value of values) {
    if (!id(value) || seen.has(value)) return false;
    seen.add(value);
  }
  return true;
}

function validPacket(packet: ContinuationPacket, scope: string): boolean {
  return packet?.scopeRef === scope &&
    (packet.planRef === null || id(packet.planRef)) &&
    (packet.checkpointRef === null || id(packet.checkpointRef)) &&
    refs(packet.contextRefs) && refs(packet.evidenceRefs) &&
    refs(packet.verifiedActionRefs) && refs(packet.pendingActionRefs) &&
    refs(packet.uncertainActionRefs) &&
    refs([...packet.verifiedActionRefs, ...packet.pendingActionRefs, ...packet.uncertainActionRefs]);
}

function subset(requested: readonly string[], allowed: readonly string[]): boolean {
  return requested.every(ref => allowed.includes(ref));
}

// Evaluate a fresh, authoritative lookup for ONE grant reference on every call.
export function projectFixture(
  request: ProjectionRequest, matches: readonly FixtureGrant[], nowMs: number,
): Decision {
  const target = request?.target;
  if (!target || !fields.every(key => id(target[key])) ||
      !["read", "write", "review"].includes(target.action) ||
      !Number.isSafeInteger(nowMs) || nowMs < 0) {
    return { allowed: false, reason: "invalid" };
  }
  const grant = Array.isArray(matches) && matches.length === 1 ? matches[0] : undefined;
  if (!grant || grant.state !== "active" || !fields.every(key => grant.target?.[key] === target[key]) ||
      !Number.isSafeInteger(grant.validFromMs) || grant.validFromMs < 0 ||
      !Number.isSafeInteger(grant.expiresAtMs) ||
      nowMs < grant.validFromMs || nowMs >= grant.expiresAtMs) {
    return { allowed: false, reason: "grant" };
  }

  const { packet, optionalContextRefs } = request;
  const { allow } = grant;
  if (!validPacket(packet, target.scopeRef) || !validPacket(allow, target.scopeRef) ||
      !refs(optionalContextRefs) || !subset(optionalContextRefs, packet.contextRefs)) {
    return { allowed: false, reason: "invalid" };
  }
  if (request.exclusion !== "confirmed" || request.reconciliation !== "confirmed" ||
      packet.uncertainActionRefs.length || (packet.verifiedActionRefs.length && !packet.evidenceRefs.length)) {
    return { allowed: false, reason: "unresolved" };
  }
  if ((packet.planRef !== null && packet.planRef !== allow.planRef) ||
      (packet.checkpointRef !== null && packet.checkpointRef !== allow.checkpointRef) ||
      !subset(packet.evidenceRefs, allow.evidenceRefs) ||
      !subset(packet.verifiedActionRefs, allow.verifiedActionRefs) ||
      !subset(packet.pendingActionRefs, allow.pendingActionRefs) ||
      !packet.contextRefs.every(ref => allow.contextRefs.includes(ref) || optionalContextRefs.includes(ref))) {
    return { allowed: false, reason: "required-reference" };
  }
  return {
    allowed: true,
    continuation: {
      scopeRef: target.scopeRef,
      planRef: packet.planRef,
      checkpointRef: packet.checkpointRef,
      contextRefs: packet.contextRefs.filter(ref => allow.contextRefs.includes(ref)),
      evidenceRefs: [...packet.evidenceRefs],
      verifiedActionRefs: [...packet.verifiedActionRefs],
      pendingActionRefs: [...packet.pendingActionRefs],
      uncertainActionRefs: [],
    },
  };
}
