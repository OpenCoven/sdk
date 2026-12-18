import { snapshotAutomationJson } from './automations-canonical-json.js';
import { finiteRecord, instant, pin, ticket, type CovenFiniteRegistrationExpectation } from './automations-finite.js';
import { integer, object } from './automations-read-validation.js';
import { receiptId } from './automations-receipts.js';

export const FINITE_STATUS = 'coven.automations.psyche.finite.status.v1';

export interface CovenFiniteRegistrationStatusRequest {
  readonly action: typeof FINITE_STATUS;
  readonly ticket: CovenFiniteRegistrationExpectation['ticket'];
  readonly expectedPrincipalId: string;
  readonly expectedFingerprint: string;
}

/** Bind the reply to the reviewed projection. Only the request fields cross the wire. */
export interface CovenFiniteRegistrationStatusExpectation extends Omit<CovenFiniteRegistrationStatusRequest, 'action'> {
  readonly expectedAutomationId: string;
  readonly expectedRevision: number;
  readonly expectedStartMs: number;
  readonly expectedExpiryMs: number;
  readonly expectedCheckLimit: number;
  readonly expectedRepairLimit: number;
}

export interface CovenFiniteRegistrationBudget {
  readonly limit: number;
  readonly spent: number;
  readonly remaining: number;
}

/** One observation of the registration. No dispatch or outcome verdict follows from any state. */
export interface CovenFiniteRegistrationStatus {
  readonly operation: string;
  readonly automationId: string;
  readonly revision: number;
  readonly fingerprint: string;
  readonly status: 'registered' | 'check_budget_exhausted' | 'paused' | 'blocked' | 'not_started' |
    'expired' | 'superseded' | 'revoked';
  /** Original confirmation time. */
  readonly at: string;
  readonly observedAt: string;
  readonly expiresAt: string;
  readonly checks: CovenFiniteRegistrationBudget;
  readonly repairs: CovenFiniteRegistrationBudget;
  /** Already charged, with no retained settlement. Entry and cancellation are unresolved. */
  readonly checksWithoutSettlement: number;
}

function binding(owned: Record<string, unknown>): Omit<CovenFiniteRegistrationStatusRequest, 'action'> | undefined {
  const { ticket: original, expectedPrincipalId, expectedFingerprint } = owned;
  if (!ticket(original) || !pin(expectedFingerprint) ||
    typeof expectedPrincipalId !== 'string' || expectedPrincipalId.length !== 60 ||
    !/^principal:coven-local-owner:[0-9a-f]{32}$/u.test(expectedPrincipalId)) return;
  return { ticket: Object.freeze({ ...original }), expectedPrincipalId, expectedFingerprint };
}

export function statusRequest(input: unknown): CovenFiniteRegistrationStatusRequest | undefined {
  const owned = snapshotAutomationJson(input);
  if (!object(owned) || owned.action !== FINITE_STATUS || Object.keys(owned).length !== 4) return;
  const fields = binding(owned);
  if (fields !== undefined) return { action: FINITE_STATUS, ...fields };
}

export function statusExpectation(input: unknown): CovenFiniteRegistrationStatusExpectation | undefined {
  const owned = snapshotAutomationJson(input);
  if (!object(owned) || Object.keys(owned).length !== 9) return;
  const fields = binding(owned);
  const { expectedAutomationId, expectedRevision, expectedStartMs, expectedExpiryMs, expectedCheckLimit, expectedRepairLimit } = owned;
  if (!fields || !receiptId(expectedAutomationId) || expectedAutomationId.length > 96 ||
    !integer(expectedRevision, 1, 32) || !integer(expectedStartMs, -8_640_000_000_000_000, 8_640_000_000_000_000) ||
    !integer(expectedExpiryMs, expectedStartMs + 1, 8_640_000_000_000_000) ||
    !integer(expectedCheckLimit, 1, 4_294_967_295) || !integer(expectedRepairLimit, 0, 4_294_967_295)) return;
  return { ...fields, expectedAutomationId, expectedRevision, expectedStartMs, expectedExpiryMs, expectedCheckLimit, expectedRepairLimit };
}

function budget(input: unknown, minimum: number, expected?: number): CovenFiniteRegistrationBudget | undefined {
  if (!object(input) || Object.keys(input).length !== 3 || !integer(input.limit, minimum, 4_294_967_295) ||
    (expected !== undefined && input.limit !== expected) ||
    !integer(input.spent, 0, input.limit) || input.remaining !== input.limit - input.spent) return;
  return Object.freeze({ limit: input.limit, spent: input.spent, remaining: input.remaining });
}

function consistentState(
  state: unknown, observed: number, start: number, expiry: number, checks: CovenFiniteRegistrationBudget,
): state is CovenFiniteRegistrationStatus['status'] {
  // Validate precedence at the producer's observation time, never at the SDK's local clock.
  if (state === 'revoked' || state === 'superseded') return true;
  if (observed >= expiry) return state === 'expired';
  if (observed < start) return state === 'not_started';
  return state === 'paused' || state === 'blocked' || state === (checks.remaining === 0 ? 'check_budget_exhausted' : 'registered');
}

export function finiteObservation(record: Record<string, unknown>, start: number, expected?: CovenFiniteRegistrationStatusExpectation) {
  if (!instant(record.at) || !instant(record.observedAt) || !instant(record.expiresAt)) return;
  const expiry = Date.parse(record.expiresAt);
  if ((expected !== undefined && expiry !== expected.expectedExpiryMs) ||
    Date.parse(record.at) < start || Date.parse(record.at) >= expiry) return;
  const checks = budget(record.checks, 1, expected?.expectedCheckLimit);
  const repairs = budget(record.repairs, 0, expected?.expectedRepairLimit);
  if (!checks || !repairs || !integer(record.checksWithoutSettlement, 0, checks.spent) ||
    !consistentState(record.status, Date.parse(record.observedAt), start, expiry, checks)) return;
  return {
    status: record.status, at: record.at, observedAt: record.observedAt, expiresAt: record.expiresAt,
    checks, repairs, checksWithoutSettlement: record.checksWithoutSettlement,
  };
}

export function finiteStatus(
  status: number, value: Record<string, unknown>, expected: CovenFiniteRegistrationStatusExpectation,
): CovenFiniteRegistrationStatus | 'authority_required' | undefined {
  const record = finiteRecord(status, value, expected.ticket);
  if (record === 'authority_required' || record === undefined) return record;
  if (Object.keys(record).length !== 11 || record.automationId !== expected.expectedAutomationId ||
    record.revision !== expected.expectedRevision || record.fingerprint !== expected.expectedFingerprint) return;
  const observation = finiteObservation(record, expected.expectedStartMs, expected);
  if (!observation) return;
  return Object.freeze({
    operation: expected.ticket.operation, automationId: record.automationId, revision: record.revision,
    fingerprint: record.fingerprint, ...observation,
  });
}
