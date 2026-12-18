import {
  createCovenAutomationsClient, type CovenAutomationDefinitionReadRequest, type CovenPsycheCheckHistory,
} from '@opencoven/coven-client';
import type { OperationContext } from '@opencoven/sdk-core';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { definitionReadBytes } from '../packages/coven/src/automations-definitions.js';
import { checkAction, checkFixture, checkProfile } from './helpers/psyche-check.js';

function setup(reply: unknown, status = 200, actions = [checkAction]) {
  const transport = {
    capabilities: vi.fn<(context: OperationContext) => Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status: 200, body: Buffer.from(JSON.stringify({ capabilities: [{
        id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available', policy: 'allow', actions,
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

test.each([false, true])('returns only a historical signed result (failed=%s)', async (failed) => {
  const { expected, envelope, receipt } = checkFixture({ failed });
  const { client, transport } = setup(envelope);
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const observed = await client.lookupPsycheCheck(expected, { observer });
  expectTypeOf(observed).toEqualTypeOf<CovenPsycheCheckHistory>();
  expect(observed).toEqual({
    historical: true, status: 'settled', attemptId: expected.expectedAttemptId, automationId: expected.expectedAutomationId,
    revision: expected.expectedRevision, receiptId: receipt.baseReceipt.receiptId, producedAt: receipt.baseReceipt.producedAt,
    outcome: failed ? 'expectation_mismatch' : 'succeeded',
  });
  const wire = { action: checkAction, profile: checkProfile, adoptionKey: expected.adoptionKey };
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith(wire, transport.capabilities.mock.calls[0]?.[0]);
  expect(JSON.parse(definitionReadBytes(transport.readDefinitions.mock.calls[0]![0]).toString())).toEqual(wire);
  const metadata = JSON.stringify(observer.onEvent.mock.calls);
  expect(metadata).toContain('automations.lookupPsycheCheck');
  for (const secret of [expected.expectedPrincipalId, expected.adoptionKey, expected.expectedPacketDigest, expected.pin.keyId,
    expected.expectedAttemptId, receipt.packet.request.text, receipt.result.outputDigest]) expect(metadata).not.toContain(secret);
  expect(Object.isFrozen(observed)).toBe(true);
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test('an authenticated admission without a receipt remains unresolved and retains no verdict', async () => {
  const { expected, envelope, packet } = checkFixture();
  const { client } = setup({ ...envelope, result: { packet, receipt: null } });
  await expect(client.lookupPsycheCheck(expected)).resolves.toEqual({
    status: 'unsettled', historical: true, attemptId: expected.expectedAttemptId,
    automationId: expected.expectedAutomationId, revision: expected.expectedRevision,
  });
  packet.invocation.authentication.signature = '0'.repeat(128);
  await expect(setup({ ...envelope, result: { packet, receipt: null } }).client.lookupPsycheCheck(expected))
    .rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  'principal', 'attempt', 'assignment', 'outcome', 'profile', 'authorization', 'evidence', 'worker',
  'invocation', 'sidecar', 'ownerProof', 'workerIdentity', 'grant', 'timeline', 'revocation', 'receiptTime',
  'sensitive', 'runtime', 'bindingId', 'projection', 'version', 'approval', 'revision', 'manifest', 'embedding',
  'bindingSignature', 'invocationSignature',
] as const)(
  'an invalid %s with a matching packet digest cannot produce a historical verdict', async (crossed) => {
    const { expected, envelope } = checkFixture({ crossed });
    await expect(setup(envelope).client.lookupPsycheCheck(expected)).rejects.toMatchObject({ code: 'invalid_response' });
  },
);

test.each([
  'packet', 'event', 'binding', 'request', 'workers', 'result', 'base', 'sidecar', 'terminal', 'closure',
] as const)('rejects a changed %s', async (part) => {
  const { expected, envelope, packet, receipt } = checkFixture();
  switch (part) {
    case 'packet': receipt.packet.invocation.attemptId = 'another'; break;
    case 'event': packet.invocation.authentication.signature = '0'.repeat(128); break;
    case 'binding': packet.executionBinding.principal.principalId = 'other'; break;
    case 'request': packet.request.text = 'different'; break;
    case 'workers': receipt.result.workers.reverse(); break;
    case 'result': receipt.result.outputDigest = 'sha256:' + 'e'.repeat(64); break;
    case 'base': receipt.baseReceipt.producedAt = '2026-02-08T12:00:02.000Z'; break;
    case 'sidecar': receipt.receiptEvidence.authentication.signature = '0'.repeat(128); break;
    case 'terminal': receipt.receiptEvidence.integrity.value = 'f'.repeat(64); break;
    case 'closure': Object.assign(receipt, { protectedClosure: {} }); break;
  }
  await expect(setup(envelope).client.lookupPsycheCheck(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each(['pin', 'key', 'proof', 'producer', 'before', 'expired', 'packet', 'owner', 'attempt', 'automation', 'revision', 'adoption'])(
  'rejects a different or stale %s expectation', async (change) => {
    const { expected, envelope } = checkFixture();
    const pin = { ...expected.pin, validUntil: change === 'expired' ? '2026-02-08T12:00:01.000Z' : null };
    if (change === 'pin') pin.publicKeyDerHex = pin.publicKeyDerHex.slice(0, 24) + 'f'.repeat(64);
    if (change === 'key') pin.keyId = 'another-key';
    if (change === 'proof') pin.proofRef = 'another-proof';
    if (change === 'producer') pin.producerInstance = 'another';
    if (change === 'before') pin.validFrom = '2026-02-08T12:00:00.001Z';
    if (change === 'packet') expected.expectedPacketDigest = 'sha256:' + 'b'.repeat(64);
    if (change === 'owner') expected.expectedPrincipalId = 'principal:coven-local-owner:' + 'f'.repeat(32);
    if (change === 'attempt') expected.expectedAttemptId = 'another-attempt';
    if (change === 'automation') expected.expectedAutomationId = 'another';
    if (change === 'revision') expected.expectedRevision++;
    if (change === 'adoption') expected.adoptionKey = 'dispatch:other';
    await expect(setup(envelope).client.lookupPsycheCheck({ ...expected, pin })).rejects.toMatchObject({ code: 'invalid_response' });
  },
);

test('refuses missing, malformed, revoked or accessor-based trust before discovery', async () => {
  const { expected, envelope } = checkFixture();
  const { client, transport } = setup(envelope);
  const getter = vi.fn(() => expected.pin);
  for (const fields of [
    { adoptionKey: 'bad' }, { adoptionKey: expected.adoptionKey + '\n' }, { expectedRevision: 0 }, { expectedPrincipalId: '' },
    { expectedPacketDigest: 'unbound' }, { pin: null }, { additionalAuthority: true },
    { pin: { ...expected.pin, revokedAt: '2026-03-01T00:00:00.000Z' } },
    { pin: { ...expected.pin, publicKeyDerHex: 'ff' } },
    { pin: { ...expected.pin, validUntil: expected.pin.validFrom } },
    { pin: { ...expected.pin, role: 'another' } },
  ]) await expect(client.lookupPsycheCheck({ ...expected, ...fields } as typeof expected)).rejects.toMatchObject({ code: 'invalid_options' });
  await expect(client.lookupPsycheCheck(Object.defineProperty({ ...expected }, 'pin', { get: getter })))
    .rejects.toMatchObject({ code: 'invalid_options' });
  expect(getter).not.toHaveBeenCalled();
  expect(transport.capabilities).not.toHaveBeenCalled();
});

test('rechecks support and cancellation on each read, without falling back to another command', async () => {
  const { expected, envelope } = checkFixture();
  for (const actions of [[], [checkAction, checkAction], [checkAction + '.wrong']]) {
    const { client, transport } = setup(envelope, 200, actions);
    await expect(client.lookupPsycheCheck(expected)).rejects.toMatchObject({ code: 'capability_unsupported' });
    expect(transport.readDefinitions).not.toHaveBeenCalled();
  }
  const { client, transport } = setup(envelope);
  const abort = new AbortController();
  transport.readDefinitions.mockImplementationOnce(() => {
    abort.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(envelope)) });
  });
  await expect(client.lookupPsycheCheck(expected, { signal: abort.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test('enforces the dedicated byte cap, exact action and strict JSON while retaining the caller’s original pin', async () => {
  const { expected, envelope } = checkFixture({ input: '\u0001'.repeat(4_096) });
  const body = JSON.stringify(envelope);
  expect(Buffer.byteLength(body)).toBeGreaterThan(65_536);
  const call = setup(Buffer.from(body.padEnd(262_144))).client.lookupPsycheCheck(expected);
  const original = structuredClone(expected);
  expected.pin.keyId = 'changed';
  expected.expectedAttemptId = 'changed';
  await expect(call).resolves.toMatchObject({ status: 'settled' });
  for (const invalid of [
    Buffer.from(body.padEnd(262_145)), Buffer.from([255]), Buffer.from(body.replace('"ok":true', '"ok":false,"ok":true')),
    { ...envelope, action: 'other' }, { ...envelope, accepted: false }, { ...envelope, error: {} },
  ]) await expect(setup(invalid).client.lookupPsycheCheck(original)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([[404, 'NOT_FOUND', 'not_found'], [403, 'AUTHORITY_REQUIRED', 'authority_required']] as const)(
  'preserves an unresolved %s response without private details or retries', async (status, raw, code) => {
    const { expected } = checkFixture();
    const { client, transport } = setup({
      action: checkAction, status: 'rejected', accepted: false, ok: false, reason: 'private',
      error: { code: raw, httpStatus: status, message: 'secret', retryable: false },
    }, status);
    const error: unknown = await client.lookupPsycheCheck(expected).catch((value: unknown) => value);
    expect(error).toMatchObject({ code, retryable: false });
    expect(JSON.stringify(error)).not.toContain('private');
    expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  },
);

test('the read hook accepts only the exact profile, action and adoption key', () => {
  const wire = { action: checkAction, profile: checkProfile, adoptionKey: 'dispatch:one' };
  for (const request of [
    { ...wire, profile: checkProfile + '.other' }, { ...wire, confirm: true }, { ...wire, adoptionKey: 'bad' },
    { ...wire, action: 'coven.automations.psyche.reconcile.v1' },
  ]) expect(() => definitionReadBytes(request as CovenAutomationDefinitionReadRequest)).toThrow();
});

test('an unrevoked historical pin can attest earlier evidence after rotation', async () => {
  const { expected, envelope } = checkFixture();
  const retired = { ...expected.pin, validUntil: '2026-02-08T12:00:01.001Z' };
  const { client } = setup(envelope);
  await expect(client.lookupPsycheCheck({ ...expected, pin: retired })).resolves.toMatchObject({ status: 'settled', historical: true });
});
