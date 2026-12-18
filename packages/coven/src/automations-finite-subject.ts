import { snapshotAutomationJson } from './automations-canonical-json.js';
import { finiteEnvelope, pin } from './automations-finite.js';
import { digest } from './automations-psyche-outcome.js';
import { integer, object } from './automations-read-validation.js';
import { receiptId } from './automations-receipts.js';

export const FINITE_SUBJECT = 'coven.automations.psyche.finite.subject.v1';
const PROFILE = 'psyche.finite-subject.v1';
const AUDIENCE = 'psyche.automation.v1';

export interface CovenFiniteSubjectSelection {
  readonly automationId: string;
  readonly expectedRevision: number;
  readonly expectedReference: string;
}

export interface CovenFiniteSubjectRequest extends CovenFiniteSubjectSelection {
  readonly action: typeof FINITE_SUBJECT;
}

/** Private producer record for a trusted author. The checker must be verified independently. */
export interface CovenFiniteSubjectRecord {
  readonly profile: typeof PROFILE;
  readonly status: 'observed';
  readonly reference: string;
  readonly principal: string;
  readonly familiar: string;
  readonly checker: string;
  readonly subject: {
    readonly generation: number;
    readonly bundle: string;
    readonly restrictions: string;
    readonly dispatch: {
      readonly principal: string;
      readonly proof: string;
      readonly audience: typeof AUDIENCE;
      readonly automation: string;
      readonly revision: number;
      readonly definition: string;
      readonly root: string;
      readonly identity: string;
      readonly declaration: string;
      readonly policy: 'familiar-freshness:v1';
      readonly ceiling: 300;
    };
  };
}

/** The unsigned marker is outside the original producer object and its domain-separated commitments. */
export interface CovenFiniteSubjectObservation {
  readonly unsigned: true;
  readonly observation: CovenFiniteSubjectRecord;
}

export function subjectRequest(value: unknown, wire = false): CovenFiniteSubjectRequest | undefined {
  const owned = snapshotAutomationJson(value);
  if (!object(owned) || Object.keys(owned).length !== (wire ? 4 : 3) || (wire && owned.action !== FINITE_SUBJECT)) return;
  const { automationId, expectedRevision, expectedReference } = owned;
  if (!receiptId(automationId) || automationId.length > 96 || !integer(expectedRevision, 1) ||
    typeof expectedReference !== 'string' || !/^registration:v1:[0-9a-f]{64}$/u.test(expectedReference)) return;
  return { action: FINITE_SUBJECT, automationId, expectedRevision, expectedReference };
}

function identity(root: unknown, revision: unknown): boolean {
  if (typeof root !== 'string' || !/^familiar:[0-9a-f]{32}$/u.test(root) || typeof revision !== 'string') return false;
  const prefix = 'familiar-revision:' + root.slice('familiar:'.length) + ':';
  if (!revision.startsWith(prefix)) return false;
  const position = revision.slice(prefix.length);
  return /^(?:0|[1-9][0-9]{0,18})$/u.test(position) && (position.length < 19 || position <= '9223372036854775807');
}

function matches(record: unknown, request: CovenFiniteSubjectRequest): record is CovenFiniteSubjectRecord {
  if (!object(record) || Object.keys(record).length !== 7 || Buffer.byteLength(JSON.stringify(record)) > 8_192 ||
    record.profile !== PROFILE || record.status !== 'observed' || record.reference !== request.expectedReference ||
    !pin(record.principal) || !pin(record.familiar) || !pin(record.checker)) return false;
  const subject = record.subject;
  if (!object(subject) || Object.keys(subject).length !== 4 || !integer(subject.generation, 1) ||
    !pin(subject.bundle) || !pin(subject.restrictions)) return false;
  const d = subject.dispatch;
  if (!object(d) || Object.keys(d).length !== 11 || d.automation !== request.automationId ||
    d.revision !== request.expectedRevision || d.audience !== AUDIENCE || d.policy !== 'familiar-freshness:v1' ||
    d.ceiling !== 300 || !pin(d.definition) || !pin(d.declaration) || !identity(d.root, d.identity) ||
    typeof d.principal !== 'string' || !/^principal:coven-local-owner:[0-9a-f]{32}$/u.test(d.principal) ||
    typeof d.proof !== 'string' || !/^owner-grant:[0-9a-f]{64}$/u.test(d.proof)) return false;
  const principal = { principalId: d.principal, authorizationProofRef: d.proof, authenticationState: 'authenticated' };
  return digest([AUDIENCE, principal]) === record.principal && digest([PROFILE, subject]) === record.familiar;
}

export function finiteSubject(
  status: number, value: Record<string, unknown>, request: CovenFiniteSubjectRequest,
): CovenFiniteSubjectObservation | 'authority_required' | undefined {
  const record = finiteEnvelope(status, value);
  if (record === 'authority_required' || record === undefined) return record;
  if (!matches(record, request)) return;
  Object.freeze(record.subject.dispatch);
  Object.freeze(record.subject);
  return Object.freeze({ unsigned: true, observation: Object.freeze(record) });
}
