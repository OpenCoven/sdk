import { snapshotAutomationJson } from './automations-canonical-json.js';
import { finiteEnvelope, instant, pin } from './automations-finite.js';
import { finiteObservation, type CovenFiniteRegistrationStatus } from './automations-finite-status.js';
import { integer, object } from './automations-read-validation.js';
import { receiptId } from './automations-receipts.js';

export const FINITE_INSPECT = 'coven.automations.psyche.finite.inspect.v1';

export interface CovenFiniteRegistrationSelection {
  readonly automationId: string;
  /** Current definition revision returned by get() or list(). */
  readonly expectedRevision: number;
  /** Omit for the referenced agreement. A supplied revision selects that exact chain member. */
  readonly agreementRevision?: number;
}

export interface CovenFiniteRegistrationInspectionRequest extends CovenFiniteRegistrationSelection {
  readonly action: typeof FINITE_INSPECT;
}

/** A retained agreement at one observation time. Its evidence policy gives no current result or execution authority. */
export interface CovenFiniteRegistrationInspection extends Omit<CovenFiniteRegistrationStatus, 'operation'> {
  readonly definitionRevision: number;
  readonly acceptedDefinitionRevision: number;
  readonly previous: string | null;
  readonly startsAt: string;
  readonly criteria: string;
  readonly scope: string;
  readonly triggers: string;
  readonly checker: string;
  readonly freshnessSeconds: number;
  readonly response: 'Observe' | 'Propose' | 'RequestAuthorization';
}

export function inspectionRequest(input: unknown, wire = false): CovenFiniteRegistrationInspectionRequest | undefined {
  const owned = snapshotAutomationJson(input);
  if (!object(owned) || (wire && owned.action !== FINITE_INSPECT)) return;
  const { automationId, expectedRevision, agreementRevision } = owned;
  const selected = Object.hasOwn(owned, 'agreementRevision');
  if (Object.keys(owned).length !== (wire ? 3 : 2) + Number(selected) ||
    !receiptId(automationId) || automationId.length > 96 || !integer(expectedRevision, 1)) return;
  if (!selected) return { action: FINITE_INSPECT, automationId, expectedRevision };
  if (integer(agreementRevision, 1, 32)) return { action: FINITE_INSPECT, automationId, expectedRevision, agreementRevision };
}

export function finiteInspection(
  status: number, value: Record<string, unknown>, request: CovenFiniteRegistrationInspectionRequest,
): CovenFiniteRegistrationInspection | 'authority_required' | undefined {
  const record = finiteEnvelope(status, value);
  if (record === 'authority_required' || record === undefined) return record;
  if (Object.keys(record).length !== 20 || Buffer.byteLength(JSON.stringify(record)) > 4_096 ||
    record.automationId !== request.automationId || record.definitionRevision !== request.expectedRevision ||
    !integer(record.acceptedDefinitionRevision, 1, request.expectedRevision) || !integer(record.revision, 1, 32) ||
    (request.agreementRevision !== undefined && record.revision !== request.agreementRevision) ||
    !pin(record.fingerprint) || !instant(record.startsAt) || !integer(record.freshnessSeconds, 1, 4_294_967_295) ||
    !pin(record.criteria) || !pin(record.scope) || !pin(record.triggers) || !pin(record.checker) ||
    (record.response !== 'Observe' && record.response !== 'Propose' && record.response !== 'RequestAuthorization')) return;
  const { previous } = record;
  if ((record.revision === 1) !== (previous === null) ||
    (previous !== null && (!pin(previous) || previous === record.fingerprint))) return;
  const observation = finiteObservation(record, Date.parse(record.startsAt));
  if (!observation || (record.response === 'Observe' && observation.repairs.limit !== 0)) return;
  // Only the two active states require the accepted definition to remain current.
  if ((observation.status === 'registered' || observation.status === 'check_budget_exhausted') &&
    record.acceptedDefinitionRevision !== record.definitionRevision) return;
  return Object.freeze<CovenFiniteRegistrationInspection>({
    automationId: record.automationId, definitionRevision: record.definitionRevision,
    acceptedDefinitionRevision: record.acceptedDefinitionRevision, revision: record.revision, fingerprint: record.fingerprint,
    previous, startsAt: record.startsAt, ...observation, criteria: record.criteria, scope: record.scope,
    triggers: record.triggers, checker: record.checker, freshnessSeconds: record.freshnessSeconds, response: record.response,
  });
}
