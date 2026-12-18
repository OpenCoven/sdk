import type {
  CovenAutomationDefinitionReadRequest, CovenPsycheReportHistory, CovenPsycheReportRequest,
} from '@opencoven/coven-client';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { definitionReadBytes } from '../packages/coven/src/automations-definitions.js';
import { checkAction, checkProfile, psycheRead, reportAction, reportFixture, reportProfile, reportSource } from './helpers/psyche-check.js';

const other = 'sha256:' + 'e'.repeat(64);
const setup = (reply: unknown, status = 200) => psycheRead(reply, status, [reportAction]);

test.each(['succeeded', 'expectation_mismatch', 'unsettled'])('returns only the signed historical sample for %s', async (outcome) => {
  const { expected, envelope, reportEvidence, original } = reportFixture({
    failed: outcome === 'expectation_mismatch', unsettled: outcome === 'unsettled',
  });
  const { client, transport } = setup(envelope);
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const result = await client.lookupPsycheReport(expected, { observer });
  expectTypeOf(result).toEqualTypeOf<CovenPsycheReportHistory>();
  expect(result).toEqual({
    historical: true, attemptId: expected.expectedAttemptId, automationId: expected.expectedAutomationId,
    revision: 1, fingerprint: expected.expectedFingerprint, agreementRevision: 2, reportRevision: 7,
    sourceDigest: reportEvidence.sourceDigest, reportedDependencies: reportEvidence.dependencies,
    ...(outcome === 'unsettled' ? { status: 'unsettled' } : {
      status: 'settled', outcome, receiptId: original.receipt.baseReceipt.receiptId, producedAt: original.receipt.baseReceipt.producedAt,
    }),
  });
  expect(Object.isFrozen(result)).toBe(true);
  const wire: CovenPsycheReportRequest = {
    action: reportAction, profile: reportProfile, adoptionKey: expected.adoptionKey, expectedFingerprint: expected.expectedFingerprint,
  };
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith(wire, transport.capabilities.mock.calls[0]?.[0]);
  expect(transport.sendCommand).not.toHaveBeenCalled();
  expect(JSON.parse(definitionReadBytes(wire).toString())).toEqual(wire);
  const meta = JSON.stringify(observer.onEvent.mock.calls);
  expect(meta).toContain('automations.lookupPsycheReport');
  for (const key of [expected.expectedPrincipalId, expected.expectedFingerprint, expected.adoptionKey,
    expected.pin.publicKeyDerHex, reportEvidence.dependencies, reportEvidence.authentication.signature, 'private sample']) {
    expect(meta).not.toContain(key);
  }
});

test('keeps the two lookup contracts disjoint and refuses extra wire fields', async () => {
  const { expected, envelope, original } = reportFixture();
  const { client } = psycheRead({ ...envelope, action: checkAction }, 200, [checkAction, reportAction]);
  await expect(client.lookupPsycheCheck(original.expected)).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(setup({ ...original.envelope, action: reportAction }).client.lookupPsycheReport(expected))
    .rejects.toMatchObject({ code: 'invalid_response' });
  const wire = { action: reportAction, profile: reportProfile, adoptionKey: expected.adoptionKey, expectedFingerprint: expected.expectedFingerprint };
  const getter = vi.fn(() => expected.expectedFingerprint);
  for (const bad of [
    { ...wire, profile: checkProfile }, { ...wire, expectedFingerprint: 'bad' }, { ...wire, adoptionKey: 'short' },
    { ...wire, expectedAgreementRevision: 2 }, { ...wire, action: checkAction }, { ...wire, pin: expected.pin },
    Object.defineProperty({ ...wire }, 'expectedFingerprint', { get: getter }),
  ]) expect(() => definitionReadBytes(bad as CovenAutomationDefinitionReadRequest)).toThrow();
  expect(getter).not.toHaveBeenCalled();
});

test('requires a closed original binding and selected agreement before discovery', async () => {
  const { expected, envelope } = reportFixture();
  const { client, transport } = setup(envelope);
  for (const change of [
    { expectedFingerprint: null }, { expectedFingerprint: other + '\n' }, { expectedFingerprint: other.toUpperCase() },
    { expectedAgreementRevision: 0 }, { expectedAgreementRevision: 33 }, { expectedAgreementRevision: 1.5 },
    { expectedPacketDigest: 'bad' }, { expectedPrincipalId: null }, { expectedRevision: 0 }, { adoptionKey: '' },
    { expectedAutomationId: '-bad' }, { additional: true }, { pin: { ...expected.pin, revokedAt: expected.pin.validFrom } },
  ]) await expect(client.lookupPsycheReport({ ...expected, ...change } as typeof expected))
    .rejects.toMatchObject({ code: 'invalid_options' });
  const getter = vi.fn(() => 2);
  await expect(client.lookupPsycheReport(Object.defineProperty({ ...expected }, 'expectedAgreementRevision', { get: getter })))
    .rejects.toMatchObject({ code: 'invalid_options' });
  expect(getter).not.toHaveBeenCalled();
  expect(transport.capabilities).not.toHaveBeenCalled();
});

test('requires one allowed report action without fallback or implicit retries', async () => {
  const { expected, envelope } = reportFixture();
  for (const [actions, policy] of [
    [[], 'allow'], [[checkAction], 'allow'], [[reportAction, reportAction], 'allow'], [[reportAction], 'requiresApproval'],
  ] as const) {
    const { client, transport } = psycheRead(envelope, 200, [...actions], policy);
    await expect(client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'capability_unsupported' });
    expect(transport.readDefinitions).not.toHaveBeenCalled();
    expect(transport.sendCommand).not.toHaveBeenCalled();
  }
  const malformed = psycheRead(envelope, 200, [reportAction], 'deny');
  await expect(malformed.client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'invalid_response' });
  expect(malformed.transport.readDefinitions).not.toHaveBeenCalled();
  const { client, transport } = setup(envelope);
  const abort = new AbortController();
  transport.readDefinitions.mockImplementationOnce(() => {
    abort.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(envelope)) });
  });
  await expect(client.lookupPsycheReport(expected, { signal: abort.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
});

test.each([
  ['bindingSignature'], ['invocationSignature'], ['principal'], ['assignment'], ['attempt'], ['authorization'],
  ['outcome'], ['worker'], ['approval'], ['sidecar'], ['runtime'], ['timeline'], ['ownerProof'],
] as const)('requires the complete signed original admission and result for %s', async (crossed) => {
  const { expected, envelope } = reportFixture({ crossed });
  await expect(setup(envelope).client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('refuses changes in any independently supplied binding', async () => {
  const { expected, envelope } = reportFixture();
  for (const change of [
    { expectedFingerprint: other }, { expectedAgreementRevision: 1 }, { expectedRevision: 2 }, { adoptionKey: 'dispatch:another' },
    { expectedPacketDigest: other }, { expectedPrincipalId: 'principal:coven-local-owner:' + 'a'.repeat(32) },
    { expectedAutomationId: 'another' }, { expectedAttemptId: 'attempt-a' }, { pin: { ...expected.pin, keyId: 'other' } },
  ]) await expect(setup(envelope).client.lookupPsycheReport({ ...expected, ...change })).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { profile: checkProfile }, { extra: true }, { agreement: other }, { agreementRevision: 1 },
  { packetDigest: other }, { dependencies: other }, { sourceDigest: other }, { revision: 1 },
  { dependencies: 'malformed' }, { revision: 0 }, { revision: Number.MAX_SAFE_INTEGER + 1 },
])('refuses even signed report inconsistencies %#', async (evidence) => {
  const { expected, envelope } = reportFixture({ evidence });
  await expect(setup(envelope).client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('refuses crossed packets, unverified signatures and changed source claims before and after settlement', async () => {
  for (const unsettled of [true, false]) {
    const { expected, envelope, reportEvidence } = reportFixture({ unsettled });
    const another = reportFixture({ input: '{"other":true}' });
    const { authentication } = reportEvidence;
    for (const replacement of [
      null, another.reportEvidence, reportFixture({ domain: 'coven-psyche-invocation' }).reportEvidence,
      { ...reportEvidence, revision: 8 }, { ...reportEvidence, integrity: {} },
      { ...reportEvidence, authentication: { ...authentication, keyId: 'another' } },
      { ...reportEvidence, authentication: { ...authentication, signature: '0'.repeat(128) } },
    ]) {
      const body = { ...envelope, result: { ...envelope.result, reportEvidence: replacement } };
      await expect(setup(body).client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'invalid_response' });
    }
  }
});

test.each([
  '{}', 'null', '[]', '{"x":1} ', '{"b":2,"a":1}', '{"x":1,"x":1}', '{"x":1,"\\u0078":1}', '{"x":-0}',
  '{"x":1e0}', '{"x":0.5}', '{"x":9007199254740992}', '{"x":-9007199254740992}', '{"x":"\\ud800"}',
  '{"x":' + '['.repeat(15) + '1' + ']'.repeat(15) + '}', '{"x":' + '['.repeat(15) + '{}' + ']'.repeat(15) + '}',
])('refuses malformed, noncanonical or excessive signed report content %#', async (input) => {
  const { expected, envelope } = reportFixture({ input });
  await expect(setup(envelope).client.lookupPsycheReport(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  '{"x":' + '['.repeat(14) + 'false' + ']'.repeat(14) + '}',
  '{"x":' + '['.repeat(14) + '{}' + ']'.repeat(14) + '}',
  '{"10":1,"2":2,"__proto__":[null,false,9007199254740991,-9007199254740991,"🍀"]}',
])('accepts bounded canonical JSON and independently selected revisions %#', async (input) => {
  const { expected, envelope } = reportFixture({ input, revision: Number.MAX_SAFE_INTEGER, agreementRevision: 32 });
  await expect(setup(envelope).client.lookupPsycheReport(expected)).resolves.toMatchObject({
    agreementRevision: 32, reportRevision: Number.MAX_SAFE_INTEGER, revision: 1, historical: true,
  });
});

test('limits the reconstructed source to 4,096 UTF-8 bytes including the reporter claim and revision', async () => {
  const prefix = '{"x":"🍀';
  const n = 4_096 - Buffer.byteLength(reportSource(prefix + '"}', 1));
  for (const plus of [0, 1]) {
    const input = prefix + 'a'.repeat(n + plus) + '"}';
    const { expected, envelope } = reportFixture({ input, revision: 1, agreementRevision: 1 });
    const result = setup(envelope).client.lookupPsycheReport(expected);
    if (plus === 0) await expect(result).resolves.toMatchObject({ agreementRevision: 1, reportRevision: 1 });
    else await expect(result).rejects.toMatchObject({ code: 'invalid_response' });
  }
});

test('snapshots expectations before discovery and rejects oversized or malformed envelopes', async () => {
  const { expected, envelope } = reportFixture();
  const wire = JSON.stringify(envelope);
  const original = structuredClone(expected);
  const result = setup(Buffer.from(wire.padEnd(262_144))).client.lookupPsycheReport(expected);
  expected.expectedFingerprint = other;
  expected.expectedAgreementRevision++;
  expected.pin.keyId = 'changed';
  await expect(result).resolves.toMatchObject({ agreementRevision: 2 });
  for (const reply of [
    Buffer.from(wire.padEnd(262_145)), Buffer.from([255]), Buffer.from(wire.replace('"revision":7', '"revision":7,"revision":7')),
    { ...envelope, action: checkAction }, { ...envelope, additions: {} }, { ...envelope, ok: false },
    { ...envelope, result: { ...envelope.result, additional: true } },
  ]) await expect(setup(reply).client.lookupPsycheReport(original)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([[404, 'NOT_FOUND', 'not_found'], [403, 'AUTHORITY_REQUIRED', 'authority_required']] as const)(
  'keeps %s unresolved and private', async (status, raw, code) => {
    const { expected } = reportFixture();
    const { client, transport } = setup({
      action: reportAction, status: 'rejected', accepted: false, ok: false, reason: 'private',
      error: { code: raw, httpStatus: status, message: 'secret', retryable: false },
    }, status);
    const error: unknown = await client.lookupPsycheReport(expected).catch((value: unknown) => value);
    expect(error).toMatchObject({ code, retryable: false });
    expect(JSON.stringify(error)).not.toMatch(/private|secret/u);
    expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
    expect(transport.sendCommand).not.toHaveBeenCalled();
  },
);
