import { createHash, verify } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';

import { canonicalAutomationJson, snapshotAutomationJson } from './automations-canonical-json.js';
import { exact, originalGrant, instant, opaqueId } from './automations-psyche-authority.js';
import { CHECK_PROFILE, checkDescriptor, checkOutcome, digest, pinDigest, reference } from './automations-psyche-outcome.js';
import { integer, object } from './automations-read-validation.js';
import { isReceiptReadProjection, receiptId } from './automations-receipts.js';

export const CHECK_LOOKUP = 'coven.automations.psyche.lookup.v1';
// A settled receipt repeats the original packet, including up to 4,096 UTF-8 bytes of escaped input.
export const CHECK_MAX_BYTES = 262_144;

export interface CovenPsycheCheckRequest {
  readonly action: typeof CHECK_LOOKUP;
  readonly profile: typeof CHECK_PROFILE;
  readonly adoptionKey: string;
}

/** Public verification pin provisioned independently from the lookup response. */
export interface CovenPsycheCheckPin {
  readonly producerInstance: string;
  readonly role: 'dispatch-authority';
  readonly keyId: string;
  readonly proofRef: string;
  readonly publicKeyDerHex: string;
  readonly validFrom: string;
  readonly validUntil: string | null;
  readonly revokedAt: string | null;
}

/** Original admission identifiers, complete canonical packet digest and separately trusted signer. */
export interface CovenPsycheCheckExpectation {
  readonly adoptionKey: string;
  readonly expectedAttemptId: string;
  readonly expectedPrincipalId: string;
  readonly expectedAutomationId: string;
  readonly expectedRevision: number;
  readonly expectedPacketDigest: string;
  readonly pin: CovenPsycheCheckPin;
}

/** Producer history only. An unsettled attempt is unresolved, and no agreement association is implied. */
export type CovenPsycheCheckHistory = {
  readonly historical: true;
  readonly automationId: string;
  readonly revision: number;
  readonly attemptId: string;
} & (
  | { readonly status: 'unsettled' }
  | { readonly status: 'settled'; readonly receiptId: string; readonly producedAt: string;
      readonly outcome: 'succeeded' | 'expectation_mismatch' }
);

export function checkKey(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(value);
}

function trustedPin(value: unknown): value is CovenPsycheCheckPin {
  return object(value) && Object.keys(value).length === 8 &&
    value.role === 'dispatch-authority' && opaqueId(value.producerInstance) && opaqueId(value.keyId) && opaqueId(value.proofRef) &&
    typeof value.publicKeyDerHex === 'string' && value.publicKeyDerHex.length === 88 &&
    /^302a300506032b6570032100[0-9a-f]{64}$/u.test(value.publicKeyDerHex) &&
    value.revokedAt === null && instant(value.validFrom) &&
    (value.validUntil === null || (instant(value.validUntil) && value.validUntil > value.validFrom));
}

export function checkExpectation(value: unknown): CovenPsycheCheckExpectation | undefined {
  const owned = snapshotAutomationJson(value);
  if (!object(owned) || Object.keys(owned).length !== 7) return;
  const { adoptionKey, expectedAttemptId, expectedPrincipalId, expectedAutomationId, expectedRevision, expectedPacketDigest, pin } = owned;
  if (!checkKey(adoptionKey) || !receiptId(expectedAttemptId) || !receiptId(expectedAutomationId) || expectedAutomationId.length > 96 ||
    typeof expectedPrincipalId !== 'string' || expectedPrincipalId.length !== 60 || !/^principal:coven-local-owner:[0-9a-f]{32}$/u.test(expectedPrincipalId) ||
    !integer(expectedRevision, 1) || !pinDigest(expectedPacketDigest) || !trustedPin(pin)) return;
  return { adoptionKey, expectedAttemptId, expectedPrincipalId, expectedAutomationId, expectedRevision, expectedPacketDigest, pin };
}

function validAt(pin: CovenPsycheCheckPin, at: unknown): at is string {
  return instant(at) && Date.parse(at) <= Date.now() && pin.validFrom <= at && (pin.validUntil === null || at < pin.validUntil);
}

export function authentic(value: Record<string, unknown>, domain: string, pin: CovenPsycheCheckPin): boolean {
  const { authentication: auth, integrity, ...body } = value;
  if (!object(auth) || Object.keys(auth).length !== 5 || auth.method !== 'ed25519' ||
    auth.keyId !== pin.keyId || auth.proofRef !== pin.proofRef || typeof auth.signature !== 'string' ||
    auth.signature.length !== 128 || !/^[0-9a-f]{128}$/u.test(auth.signature)) return false;
  const owned = snapshotAutomationJson(body);
  if (owned === undefined) return false;
  const hash = createHash('sha256').update('opencoven:' + domain + ':v1\0').update(canonicalAutomationJson(owned)).digest();
  const hex = hash.toString('hex');
  return auth.signedDigest === hex && same(integrity, reference(hex)) &&
    verify(null, hash, { key: Buffer.from(pin.publicKeyDerHex, 'hex'), format: 'der', type: 'spki' }, Buffer.from(auth.signature, 'hex'));
}

const CORRELATION = [
  'automationId', 'automationRevision', 'definitionDigest', 'occurrenceId',
  'occurrenceFenceGeneration', 'runId', 'attemptId', 'attemptNumber',
] as const;
const AUTHORITY = 'coven.automations.authority.v1';
const CAPABILITIES = { requested: ['analysis.read'], granted: ['analysis.read'], denied: [], degraded: [] };

function admission(value: unknown, expected: CovenPsycheCheckExpectation) {
  if (!object(value) || Object.keys(value).length !== 3 || digest(value) !== expected.expectedPacketDigest) return;
  const { executionBinding: binding, invocation, request } = value;
  const { pin } = expected;
  if (!object(binding) || !object(invocation) || !object(request) || !object(binding.base) ||
    !object(binding.runtime) || !object(binding.producer) || !object(binding.principal) || !object(binding.authorization) ||
    !object(binding.familiar) || !object(binding.integrity) || !validAt(pin, binding.decisionTimestamp) ||
    !authentic(binding, 'coven-automations-authority-binding', pin) || !authentic(invocation, 'coven-psyche-invocation', pin)) return;
  const base = binding.base;
  if (!exact(binding, [
    'approval', 'authentication', 'authorization', 'base', 'bindingId', 'capabilities', 'contextProjection',
    'decisionTimestamp', 'familiar', 'integrity', 'kind', 'principal', 'privacy', 'producer', 'profile', 'risk', 'runtime', 'threads', 'versions',
  ]) || !exact(invocation, [
    ...CORRELATION, 'audience', 'authentication', 'bindingDigest', 'integrity', 'invocationKey', 'producerInstance', 'profile',
    'requestDigest', 'workerEnrollment',
  ]) || !exact(base, [...CORRELATION, 'adoptionKey', 'occurrenceKey']) ||
    binding.kind !== 'AutomationExecutionBinding' || binding.profile !== AUTHORITY ||
    binding.producer.component !== 'coven-daemon' || binding.producer.instanceId !== pin.producerInstance ||
    binding.principal.principalId !== expected.expectedPrincipalId || !originalGrant(binding, binding.decisionTimestamp) ||
    !same(binding.risk, { riskClass: 'R0', sideEffectClass: 'local_read' }) || !same(binding.capabilities, CAPABILITIES) ||
    base.automationId !== expected.expectedAutomationId || base.automationRevision !== expected.expectedRevision ||
    base.attemptId !== expected.expectedAttemptId || base.adoptionKey !== expected.adoptionKey ||
    !receiptId(base.occurrenceId) || !receiptId(base.runId) || !integer(base.attemptNumber, 1) ||
    !integer(base.occurrenceFenceGeneration, 1) || !object(base.definitionDigest) ||
    invocation.profile !== CHECK_PROFILE || invocation.audience !== 'psyche.automation.v1' ||
    invocation.producerInstance !== pin.producerInstance || invocation.invocationKey !== expected.adoptionKey ||
    invocation.bindingDigest !== 'sha256:' + String(binding.integrity.value) ||
    !CORRELATION.every((k) => same(base[k], invocation[k]))) return;
  const descriptor = checkDescriptor(request, invocation, binding.runtime);
  if (descriptor) return { packet: value, invocation, binding, base, descriptor, decision: binding.decisionTimestamp };
}

type Admission = NonNullable<ReturnType<typeof admission>>;

function matchesEvidence(evidence: Record<string, unknown>, record: Admission, principal: string): boolean {
  const { binding, base } = record;
  if (!exact(evidence, [
    ...CORRELATION, 'approval', 'authentication', 'authorization', 'baseReceiptDigest', 'bindingDigest', 'bindingId',
    'capabilities', 'decisionTimestamp', 'familiar', 'integrity', 'kind', 'principalId', 'privacy', 'producer',
    'profile', 'receiptId', 'risk', 'runtime',
  ]) || evidence.profile !== AUTHORITY || evidence.kind !== 'AutomationReceiptAuthorityEvidence' ||
    evidence.principalId !== principal || !same(evidence.bindingDigest, binding.integrity) ||
    !same(evidence.capabilities, { ...CAPABILITIES, exercised: CAPABILITIES.granted }) ||
    !CORRELATION.every((k) => same(evidence[k], base[k])) ||
    !['approval', 'risk', 'bindingId', 'decisionTimestamp', 'producer', 'privacy'].every((k) =>
      Object.hasOwn(binding, k) && same(evidence[k], binding[k]))) return false;
  for (const [section, fields] of [
    ['runtime', ['runtimeId', 'descriptorVersion', 'descriptorDigest', 'capabilities']],
    ['authorization', ['operation', 'outcome', 'requestId', 'requestDigest', 'decisionId', 'decisionDigest', 'consumptionSnapshotDigest']],
    ['familiar', ['familiarRootId', 'identityRevisionId', 'declarationDigest', 'statusAtDecision', 'freshnessBoundSeconds',
      'freshnessPolicyVersion', 'validTime', 'verifiedAt', 'retirement', 'revocation']],
  ] as const) {
    const sidecar = evidence[section];
    const source = binding[section];
    if (!object(sidecar) || !object(source) || Object.keys(sidecar).length !== fields.length ||
      !fields.every((k) => Object.hasOwn(source, k) && same(sidecar[k], source[k]))) return false;
  }
  return true;
}

function observation(value: Record<string, unknown>, expected: CovenPsycheCheckExpectation): CovenPsycheCheckHistory | undefined {
  const { result } = value;
  if (Object.keys(value).length !== 5 || value.ok !== true || value.accepted !== true ||
    value.status !== 'completed' || !object(result) || Object.keys(result).length !== 2) return;
  const record = admission(result.packet, expected);
  if (!record) return;
  const summary = {
    historical: true, automationId: expected.expectedAutomationId, revision: expected.expectedRevision, attemptId: expected.expectedAttemptId,
  } as const;
  if (result.receipt === null) return Object.freeze({ ...summary, status: 'unsettled' });
  if (!object(result.receipt) || Object.keys(result.receipt).length !== 4) return;
  const { packet, baseReceipt: receipt, receiptEvidence: evidence, result: aggregate } = result.receipt;
  if (!same(packet, record.packet) || !isReceiptReadProjection(receipt) || !object(evidence) ||
    !validAt(expected.pin, receipt.producedAt) || record.decision > receipt.producedAt ||
    !authentic(evidence, 'coven-automations-authority-receipt-evidence', expected.pin) ||
    !matchesEvidence(evidence, record, expected.expectedPrincipalId)) return;
  const { integrity, ...body } = receipt;
  const baseDigest = reference(digest(body).slice(7));
  if (!same(integrity, { ...baseDigest, authentication: 'none' }) || !same(evidence.baseReceiptDigest, baseDigest) ||
    !same(receipt.resultDigest, reference(digest(aggregate).slice(7))) || receipt.receiptId !== evidence.receiptId ||
    !same(receipt.producer, record.binding.producer) || receipt.sideEffectClass !== 'local_read' ||
    receipt.authority?.principal.principalId !== expected.expectedPrincipalId || receipt.runtime?.runtimeId !== 'psyche' ||
    !same(receipt.runtime.capabilities, CAPABILITIES.granted) || !same(receipt.exercisedCapabilities, CAPABILITIES.granted) ||
    !CORRELATION.every((k) => same(receipt[k], record.base[k]))) return;
  const outcome = checkOutcome(aggregate, record.invocation, record.descriptor);
  if (!outcome || !same(receipt.outcome, outcome === 'succeeded'
    ? { disposition: 'succeeded', recoveryDisposition: 'not_required' }
    : { disposition: 'failed', recoveryDisposition: 'not_required',
      partialFailures: [{ step: 'verifier', reason: 'expectation_mismatch', recovered: false }] })) return;
  return Object.freeze({
    ...summary, status: 'settled', receiptId: receipt.receiptId, producedAt: receipt.producedAt, outcome,
  });
}

export function checkHistory(
  status: number, value: Record<string, unknown>, expected: CovenPsycheCheckExpectation,
): CovenPsycheCheckHistory | 'not_found' | 'authority_required' | undefined {
  if (status === 200) {
    try {
      return observation(value, expected);
    } catch {
      // Canonicalization and key errors never expose raw producer data.
      return undefined;
    }
  }
  if (value.ok !== false || value.accepted !== false || value.status !== 'rejected' || Object.keys(value).length !== 6 ||
    typeof value.reason !== 'string' || !object(value.error) || value.error.retryable !== false || value.error.httpStatus !== status) return;
  if (status === 404 && value.error.code === 'NOT_FOUND') return 'not_found';
  if (status === 403 && value.error.code === 'AUTHORITY_REQUIRED') return 'authority_required';
  return undefined;
}
