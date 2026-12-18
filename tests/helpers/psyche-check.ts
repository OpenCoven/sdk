import { createHash, generateKeyPairSync, sign } from 'node:crypto';

import { createCovenAutomationsClient, type CovenAutomationDefinitionReadRequest } from '@opencoven/coven-client';
import type { OperationContext } from '@opencoven/sdk-core';
import { vi } from 'vitest';

// Synthetic authority and public data. No daemon key or retained receipt is part of this fixture.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const producer = { component: 'coven-daemon', implementationVersion: 'test', instanceId: 'local-authority' };
const principalId = 'principal:coven-local-owner:' + '1'.repeat(32);
const keyId = 'coven-local:dispatch-authority:' + 'a'.repeat(32);
const proofRef = 'coven-local:key-record:' + 'a'.repeat(32);
const pin = {
  producerInstance: producer.instanceId, keyId, proofRef, role: 'dispatch-authority' as const,
  publicKeyDerHex: publicKey.export({ type: 'spki', format: 'der' }).toString('hex'),
  validFrom: '2026-01-01T00:00:00.000Z', validUntil: null, revokedAt: null,
};

export const checkAction = 'coven.automations.psyche.lookup.v1';
export const checkProfile = 'coven.psyche.two-lane-digest.v2';
const decisionTimestamp = '2026-02-08T12:00:00.000Z';
const producedAt = '2026-02-08T12:00:01.000Z';
const adoptionKey = 'dispatch:private:4';
const scope = { kind: 'filesystem', root: 'project', path: 'psyche-input.txt', access: 'read', recursive: false };
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
function canonical(v: unknown): string {
  return JSON.stringify(v, (_key: string, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
    );
    return value;
  });
}
const hash = (v: unknown) => sha(canonical(v));
const hex = (value: string) => ({ algorithm: 'sha256', canonicalization: 'jcs-rfc8785', value });
const ref = (v: unknown) => hex(hash(v));
const digest = (v: unknown) => 'sha256:' + hash(v);
function seal<T extends object>(domain: string, value: T) {
  const body = canonical(value);
  const signedDigest = sha('opencoven:' + domain + ':v1\0' + body);
  const signature = sign(null, Buffer.from(signedDigest, 'hex'), privateKey).toString('hex');
  return { ...value, integrity: hex(signedDigest), authentication: { method: 'ed25519', keyId, proofRef, signedDigest, signature } };
}

export function checkFixture(option: {
  failed?: boolean;
  input?: string;
  crossed?: 'principal' | 'attempt' | 'assignment' | 'outcome' | 'profile' | 'authorization' | 'evidence' | 'worker' |
    'invocation' | 'sidecar' | 'ownerProof' | 'workerIdentity' | 'grant' | 'timeline' | 'revocation' | 'receiptTime' |
    'sensitive' | 'runtime' | 'bindingId' | 'projection' | 'version' | 'approval' | 'revision' | 'manifest' | 'embedding' |
    'bindingSignature' | 'invocationSignature';
} = {}) {
  const { failed = false, crossed } = option;
  const text = option.input ?? 'private digest input';
  const outputDigest = 'sha256:' + sha(text);
  const expectedDigest = failed ? 'sha256:' + sha('different') : outputDigest;
  const request = { profile: checkProfile, operation: 'sha256-then-verify', text, expectedDigest };
  const workerEnrollment = {
    digest: { id: 'qualify:digest:v2', executableDigest: digest('worker') },
    verifier: { id: crossed === 'workerIdentity' ? 'qualify:digest:v2' : 'qualify:verifier:v2', executableDigest: digest('verifier') },
  };
  const workers = [
    { role: 'digest', enrollment: workerEnrollment.digest, capabilities: ['analysis.read'], scopes: [scope] },
    { role: 'verifier', enrollment: workerEnrollment.verifier, capabilities: [], scopes: [] },
  ];
  const descriptorDigest = ref({ profile: checkProfile, runtime: 'psyche', operation: request.operation, maxTextBytes: 4096, workers });
  const runtime = { runtimeId: 'psyche', descriptorVersion: 'sha256-then-verify.2', descriptorDigest, capabilities: ['analysis.read'] };
  const familiar = {
    familiarRootId: 'familiar:one', identityRevisionId: 'familiar-revision:one:1', declarationDigest: ref('identity'),
    statusAtDecision: 'active', freshnessPolicyVersion: 'familiar-freshness:v1', freshnessBoundSeconds: 300,
    verifiedAt: decisionTimestamp, validTime: { notBefore: pin.validFrom, notAfter: '2026-02-08T12:05:00.000Z' },
    revocation: { checkedAt: decisionTimestamp, state: crossed === 'revocation' ? 'revoked' : 'not_revoked' }, retirement: { checkedAt: decisionTimestamp, state: 'not_retired' },
  };
  const authorization = {
    operation: 'automation.dispatch.scheduled', outcome: crossed === 'authorization' ? 'deny' : 'permit',
    requestId: 'request:one', decisionId: 'decision:one', requestDigest: ref('request'), decisionDigest: ref('decision'),
    consumptionSnapshotDigest: ref('consumption'),
  };
  const approval = { requirement: 'not_required', consumption: { state: crossed === 'approval' ? 'consumed' : 'not_required' }, scopeDigest: null, use: null, expiresAt: null, evidence: null };
  const shared = {
    profile: 'coven.automations.authority.v1', producer, decisionTimestamp, bindingId: crossed === 'bindingId' ? 'binding:another' : 'binding:attempt-run-one-1',
    privacy: { classification: 'operational', retention: 'authority_evidence_90d', redactionStatus: 'not_required', sensitiveMaterialIncluded: crossed === 'sensitive' },
    risk: { riskClass: 'R0', sideEffectClass: 'local_read' }, approval,
  };
  const correlation = {
    automationId: 'review', automationRevision: 1, occurrenceId: 'occurrence-one', runId: 'run-one', attemptId: 'attempt-run-one-1',
    occurrenceFenceGeneration: 1, attemptNumber: 1, definitionDigest: ref('definition'),
  };
  const capabilities = { requested: ['analysis.read'], granted: [crossed === 'grant' ? 'analysis.write' : 'analysis.read'], degraded: [], denied: [] };
  const executionBinding = seal('coven-automations-authority-binding', {
    ...shared, kind: 'AutomationExecutionBinding', base: { ...correlation, adoptionKey, occurrenceKey: 'schedule:one' },
    capabilities, runtime: { ...runtime, selectionRationale: crossed === 'runtime' ? 'unmatched' : 'exact_requirement_match' },
    principal: { principalId, authenticationState: 'authenticated', authorizationProofRef: crossed === 'ownerProof' ? 'unknown' : 'owner-grant:' + sha('grant') },
    familiar: { ...familiar, embodimentBindingId: 'embodiment:one', embodimentDigest: crossed === 'embedding' ? {} : ref('embodiment') },
    authorization: { ...authorization, issuedAt: decisionTimestamp, validFrom: decisionTimestamp,
      validUntil: crossed === 'timeline' ? decisionTimestamp : '2026-02-08T12:05:00.000Z', consumptionSnapshotId: 'snapshot:one', consumptionStoreRevision: crossed === 'revision' ? 0 : 1, nonce: 'nonce:one', replayState: 'fresh' },
    versions: { authorityProfile: shared.profile, baseProfile: crossed === 'version' ? 'unknown' : 'coven.automations.v1', policyDigest: ref('policy'),
      familiarProfile: 'familiar.embodiment_binding.v1', threadsProfile: 'automation-authority/1.0.0', policyVersion: 'coven-runtime-authority-policy:v1' },
    threads: { decisionDigest: authorization.decisionDigest, decisionId: authorization.decisionId,
      protectedSurfaceManifestId: 'manifest:one', protectedSurfaceManifestDigest: crossed === 'manifest' ? {} : ref('manifest') },
    contextProjection: { contextProjectionIds: crossed === 'projection' ? ['projection:other'] : [], memoryProjectionIds: [], projectId: 'project:one', workspaceId: 'workspace:one' },
  });
  const linked = {
    invocationKey: adoptionKey, attemptId: correlation.attemptId, producerInstance: pin.producerInstance,
    requestDigest: digest(request),
  };
  const pair = { ...linked, profile: checkProfile, bindingDigest: 'sha256:' + executionBinding.integrity.value };
  const invocation = seal('coven-psyche-invocation', {
    ...correlation, ...pair, audience: 'psyche.automation.v1', workerEnrollment,
    ...(crossed === 'invocation' ? { unrecognized: true } : {}),
    ...(crossed === 'attempt' ? { attemptId: 'another-attempt' } : {}),
    ...(crossed === 'profile' ? { profile: 'coven.psyche.two-lane-digest.v1' } : {}),
  });
  // Keep the digest expectation aligned so rejection must reach the signature checks.
  if (crossed === 'bindingSignature') executionBinding.authentication.signature = '0'.repeat(128);
  if (crossed === 'invocationSignature') invocation.authentication.signature = '0'.repeat(128);
  const packet = { request, invocation, executionBinding };
  const expected = {
    adoptionKey, expectedAttemptId: correlation.attemptId, expectedPrincipalId: principalId, expectedAutomationId: correlation.automationId,
    expectedRevision: correlation.automationRevision, expectedPacketDigest: digest(packet), pin: { ...pin },
  };
  const executionId = 'psyche-execution:01J00000000000000000000001';
  const worker = (index: number, dependency: string | null) =>
    digest({ ...pair, executionId, invocationDigest: invocation.integrity.value, worker: workers[index], dependency });
  const profile = 'psyche.automation.worker-outcome.v1';
  const first = {
    profile, role: 'digest', outcome: 'succeeded', outputDigest, assignmentDigest: worker(0, null), entryDigest: digest('entry-one'),
  };
  const assignmentDigest = worker(1, crossed === 'assignment' ? null : digest(first));
  const outcome = failed ? 'failed' : 'succeeded';
  const second = {
    profile, role: 'verifier', outcome, assignmentDigest, predecessorDigest: outputDigest,
    entryDigest: crossed === 'worker' ? first.entryDigest : digest('entry-two'),
    ...(failed ? { failure: { code: 'expectation_mismatch', expectedDigest, observedDigest: outputDigest } } : { outputDigest }),
  };
  const result = {
    ...linked, profile: 'psyche.automation.two-lane-result.v2', executionId, outputDigest, outcome, workers: [first, second],
    ...(failed ? { failedDependency: { role: 'verifier', assignmentDigest } } : {}),
  };
  const body = {
    ...correlation, schemaVersion: 'coven.automations.v1', producer, producedAt: crossed === 'receiptTime' ? pin.validFrom : producedAt, receiptId: 'receipt-one',
    authority: { principal: { principalId } }, runtime: { runtimeId: 'psyche', capabilities: ['analysis.read'] },
    resultDigest: ref(result), identity: { familiarId: 'test' }, sideEffectClass: 'local_read',
    privacy: { classification: 'operational', retention: { classification: 'standard' } }, exercisedCapabilities: ['analysis.read'],
    outcome: { disposition: crossed === 'outcome' ? 'failed' : outcome, recoveryDisposition: 'not_required',
      ...(failed ? { partialFailures: [{ step: 'verifier', reason: 'expectation_mismatch', recovered: false }] } : {}) },
  };
  const baseReceipt = { ...body, integrity: { ...ref(body), authentication: 'none' } };
  const receiptEvidence = seal('coven-automations-authority-receipt-evidence', {
    ...(crossed === 'sidecar' ? { privateEvidence: true } : {}),
    ...shared, ...correlation, kind: 'AutomationReceiptAuthorityEvidence', authorization, runtime, familiar,
    capabilities: { ...capabilities, exercised: ['analysis.read'] }, principalId: crossed === 'principal' ? 'other' : principalId,
    bindingDigest: executionBinding.integrity, baseReceiptDigest: ref(body), receiptId: crossed === 'evidence' ? 'other' : body.receiptId,
  });
  const receipt = { packet: structuredClone(packet), result, baseReceipt, receiptEvidence };
  return { expected, packet, receipt, envelope: { action: checkAction, accepted: true, ok: true, status: 'completed', result: { packet, receipt } } };
}

export function psycheRead(reply: unknown, status = 200, actions = [checkAction], policy = 'allow') {
  const transport = {
    capabilities: vi.fn<(context: OperationContext) => Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status: 200, body: Buffer.from(JSON.stringify({ capabilities: [{
        id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available', policy, actions,
        variantNegotiation: {
          version: 1, contractProfile: 'coven.automations.v1', description: 'Negotiation',
          supported: { triggers: [], conditions: [], actions: [], triggerPolicies: [], deliveryPolicies: [], retentionPolicies: [] },
          experimental: [], refused: [], negotiationRules: [],
        },
      }] })) }),
    readDefinitions: vi.fn<(request: CovenAutomationDefinitionReadRequest, context: OperationContext) =>
      Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status, body: Buffer.isBuffer(reply) ? reply : Buffer.from(JSON.stringify(reply)) }),
    sendCommand: vi.fn<() => Promise<never>>(),
  };
  return { client: createCovenAutomationsClient({ transport }), transport };
}

export const reportAction = 'coven.automations.psyche.report.lookup.v1';
export const reportProfile = 'coven.psyche.disposable-report.v1';
export const reportDomain = 'coven-psyche-disposable-report';
const expectedFingerprint = digest('original agreement');

export function reportSource(input: string, revision: number, dependencies = digest('claimed vector')) {
  return '{"dependencies":"' + dependencies + '","outcome":' + input + ',"revision":' + String(revision) + '}';
}

export function reportFixture(options: {
  input?: string;
  revision?: number;
  agreementRevision?: number;
  failed?: boolean;
  unsettled?: boolean;
  crossed?: NonNullable<Parameters<typeof checkFixture>[0]>['crossed'];
  evidence?: Record<string, unknown>;
  domain?: string;
} = {}) {
  const {
    input = '{"health":"private sample"}', revision = 7, agreementRevision = 2, failed = false,
    domain = reportDomain, crossed,
  } = options;
  const original = checkFixture({ input, failed, ...(crossed === undefined ? {} : { crossed }) });
  const expected = { ...original.expected, expectedFingerprint, expectedAgreementRevision: agreementRevision };
  const reportEvidence = seal(domain, {
    profile: reportProfile, agreement: expectedFingerprint, agreementRevision,
    packetDigest: expected.expectedPacketDigest, sourceDigest: 'sha256:' + sha(reportSource(input, revision)),
    dependencies: digest('claimed vector'), revision, ...options.evidence,
  });
  const result = { packet: original.packet, receipt: options.unsettled ? null : original.receipt, reportEvidence };
  return { expected, original, reportEvidence, envelope: { ...original.envelope, action: reportAction, result } };
}
