import { createHash } from 'node:crypto';

import { canonicalAutomationJson, snapshotAutomationJson } from './automations-canonical-json.js';
import { automationJsonDigest } from './automations-integrity.js';
import { integer, object } from './automations-read-validation.js';

export const FINITE_LOOKUP = 'coven.automations.psyche.finite.lookup.v1';
// A pending reply carries the bounded 16 KiB chain, its projection and the Threads request.
export const FINITE_LOOKUP_MAX_BYTES = 65_536;

export interface CovenFiniteRegistrationLookupRequest {
  readonly action: typeof FINITE_LOOKUP;
  readonly operation: string;
}

/** Retain these values from the original preparation. Only the operation goes on the wire. */
export interface CovenFiniteRegistrationExpectation {
  readonly ticket: {
    readonly operation: string;
    readonly approvalId: string;
    readonly decisionId: string;
    readonly actionDigest: string;
  };
  readonly fingerprint: string;
}

/** Historical owner-local observation. No present authority or active budget is inferred. */
export type CovenFiniteRegistrationHistory = {
  readonly operation: string;
  readonly historical: true;
} & (
  | { readonly status: 'pending'; readonly expiresAt: string; readonly fingerprint: string }
  | { readonly status: 'registered'; readonly at: string; readonly fingerprint: string }
  | { readonly status: 'withdrawn' }
);

export function finiteOperation(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 &&
    value !== '00000000-0000-0000-0000-000000000000' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value);
}

export function pin(value: unknown): value is string {
  return typeof value === 'string' && value.length === 71 && /^sha256:[0-9a-f]{64}$/u.test(value);
}

export function ticket(value: unknown): value is CovenFiniteRegistrationExpectation['ticket'] {
  return object(value) && Object.keys(value).length === 4 &&
    finiteOperation(value.operation) && pin(value.actionDigest) &&
    value.approvalId === 'approval:' + value.operation &&
    typeof value.decisionId === 'string' && value.decisionId.length === 70 &&
    value.decisionId.startsWith('decision:request:' + value.operation + ':') &&
    /^[0-9a-f]{16}$/u.test(value.decisionId.slice(-16));
}

export function finiteExpectation(input: unknown): CovenFiniteRegistrationExpectation | undefined {
  const owned = snapshotAutomationJson(input);
  if (!object(owned) || Object.keys(owned).length !== 2 || !ticket(owned.ticket) || !pin(owned.fingerprint)) return;
  return { ticket: owned.ticket, fingerprint: owned.fingerprint };
}

export function instant(value: unknown): value is string {
  return typeof value === 'string' && value.length === 24 && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

function matchesPendingBinding(input: unknown, expected: CovenFiniteRegistrationExpectation): boolean {
  const binding = snapshotAutomationJson(input);
  if (!object(binding) || binding.profile !== 'coven.psyche.finite-registration.v1' || binding.use !== 'single_use' ||
    !object(binding.candidate) || binding.candidate.operation !== expected.ticket.operation ||
    !integer(binding.candidate.expectedRevision, 1) ||
    !object(binding.projection) || binding.projection.pin !== expected.fingerprint ||
    !object(binding.readback) || binding.readback.profile !== 'psyche.finite-readback.v1' ||
    binding.readback.status !== 'historical' || binding.readback.fingerprint !== expected.fingerprint) return false;
  const chain = binding.candidate.chain;
  if (!Array.isArray(chain) || !integer(chain.length, 1, 32) ||
    !chain.every((link: unknown) => object(link) && typeof link.intent === 'string' && pin(link.fingerprint))) return false;
  const last: unknown = chain.at(-1);
  return object(last) && last.fingerprint === expected.fingerprint &&
    'sha256:' + automationJsonDigest(binding) === expected.ticket.actionDigest;
}

function matchesRequest(input: unknown, expected: CovenFiniteRegistrationExpectation, expiresAt: string): boolean {
  const event = snapshotAutomationJson(input);
  if (!object(event) || Object.keys(event).length !== 18 || !instant(event.occurred_at) ||
    !pin(event.request_digest) || !pin(event.decision_digest) || !object(event.integrity)) return false;
  const signature = event.integrity.signature_b64;
  if (event.integrity.alg !== 'ed25519' || typeof event.integrity.key_id !== 'string' || !event.integrity.key_id ||
    typeof signature !== 'string' || signature.length !== 88 || Buffer.from(signature, 'base64').length !== 64 ||
    Buffer.from(signature, 'base64').toString('base64') !== signature) return false;
  // Check the Threads domain-separated document digest. No trust root is supplied for signature verification.
  const digest = createHash('sha256').update('opencoven:automation-approval-event:v1\0')
    .update(canonicalAutomationJson(event, true)).digest('hex');
  if (event.integrity.signed_digest !== digest) return false;
  const lifetime = Date.parse(expiresAt) - Date.parse(event.occurred_at);
  return lifetime > 0 && lifetime <= 300_000 &&
    event.schema_version === 'opencoven.automation-approval-event/v1' && event.actor === 'threads_authority' &&
    event.event === 'request' && event.from_state === 'required' && event.to_state === 'requested' &&
    event.sequence === 1 && event.approval_digest === null && event.consumption === null &&
    event.execution_phase === 'not_applicable' && event.dispatch_disposition === 'not_applicable' &&
    event.previous_event_digest === null && event.occurrence_disposition === null &&
    event.approval_id === expected.ticket.approvalId && event.event_id === 'event:' + expected.ticket.approvalId + ':1' &&
    expected.ticket.decisionId.endsWith(':' + event.request_digest.slice(7, 23));
}

export function finiteEnvelope(
  status: number, value: Record<string, unknown>,
): Record<string, unknown> | 'authority_required' | undefined {
  // The producer deliberately conflates missing records with unavailable authority.
  if (status === 403 && value.ok === false && value.accepted === false && value.status === 'rejected' &&
    !Object.hasOwn(value, 'result') && !Object.hasOwn(value, 'event') && typeof value.reason === 'string' &&
    object(value.error) && value.error.code === 'AUTHORITY_REQUIRED' && value.error.httpStatus === 403 &&
    value.error.retryable === false) return 'authority_required';
  if (status !== 200 || Object.keys(value).length !== 5 || value.ok !== true ||
    value.accepted !== true || value.status !== 'completed' || !object(value.result)) return;
  return value.result;
}

export function finiteRecord(
  status: number, value: Record<string, unknown>, expected: CovenFiniteRegistrationExpectation['ticket'],
): Record<string, unknown> | 'authority_required' | undefined {
  const record = finiteEnvelope(status, value);
  if (record === 'authority_required' || record === undefined) return record;
  if (!ticket(record.ticket) || record.ticket.operation !== expected.operation ||
    record.ticket.actionDigest !== expected.actionDigest || record.ticket.decisionId !== expected.decisionId) return;
  return record;
}

export function finiteHistory(
  status: number, value: Record<string, unknown>, expected: CovenFiniteRegistrationExpectation,
): CovenFiniteRegistrationHistory | 'authority_required' | undefined {
  const record = finiteRecord(status, value, expected.ticket);
  if (record === 'authority_required' || record === undefined) return record;
  const operation = expected.ticket.operation;
  const count = Object.keys(record).length;
  if (record.status === 'withdrawn' && count === 2) {
    // Withdrawal carries no fingerprint. Do not invent one from the expected agreement.
    return Object.freeze({ historical: true, operation, status: 'withdrawn' });
  }
  if (record.status === 'registered' && count === 4 && instant(record.at) && record.fingerprint === expected.fingerprint) {
    return Object.freeze({ historical: true, operation, status: 'registered', at: record.at, fingerprint: record.fingerprint });
  }
  if (record.status === 'pending' && count === 5 && instant(record.expiresAt) &&
    matchesRequest(record.event, expected, record.expiresAt) && matchesPendingBinding(record.binding, expected)) {
    return Object.freeze({ historical: true, operation, status: 'pending', expiresAt: record.expiresAt, fingerprint: expected.fingerprint });
  }
  return undefined;
}
