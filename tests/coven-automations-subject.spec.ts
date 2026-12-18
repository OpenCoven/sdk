import {
  createCovenAutomationsClient, type CovenAutomationDefinitionReadRequest, type CovenFiniteSubjectObservation,
  type CovenFiniteSubjectRecord, type CovenFiniteSubjectRequest, type CovenFiniteSubjectSelection,
} from '@opencoven/coven-client';
import type { OperationContext } from '@opencoven/sdk-core';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { definitionReadBytes } from '../packages/coven/src/automations-definitions.js';
import { subjectAction, subjectEnvelope, subjectRecord, subjectSelection } from './helpers/finite-subject.js';

function setup(reply: unknown, status = 200, actions = [subjectAction], policy = 'allow') {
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
  return { transport, client: createCovenAutomationsClient({ transport }) };
}

test('preserves the unsigned observation and exact subject independently of the wire selection', async () => {
  const input: CovenFiniteSubjectSelection = { ...subjectSelection };
  const expected = subjectRecord();
  const { client, transport } = setup(subjectEnvelope(expected));
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const pending = client.observeFiniteSubject(input, { observer });
  Object.assign(input, { automationId: 'another', expectedRevision: 1, expectedReference: 'changed' });
  const result = await pending;
  expectTypeOf(result).toEqualTypeOf<CovenFiniteSubjectObservation>();
  expectTypeOf(result.observation).toEqualTypeOf<CovenFiniteSubjectRecord>();
  expect(result).toStrictEqual({ unsigned: true, observation: expected });
  expect([result, result.observation, result.observation.subject, result.observation.subject.dispatch].every(Object.isFrozen)).toBe(true);
  expect(JSON.stringify(result.observation)).toEqual(JSON.stringify(expected));
  const wire: CovenFiniteSubjectRequest = { action: subjectAction, ...subjectSelection };
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith(wire, transport.capabilities.mock.calls[0]?.[0]);
  expect(definitionReadBytes(wire).toString()).toBe(JSON.stringify(wire));
  expect(transport.sendCommand).not.toHaveBeenCalled();
  const metadata = JSON.stringify(observer.onEvent.mock.calls);
  expect(metadata).toContain('automations.observeFiniteSubject');
  for (const value of [subjectSelection.automationId, subjectSelection.expectedReference, expected.principal, expected.familiar,
    expected.checker, ...Object.values(expected.subject.dispatch).filter((v) => typeof v === 'string')]) {
    expect(metadata).not.toContain(value);
  }
});

test('keeps a different reported checker unsigned even when both domain pins agree', async () => {
  const changed = { ...subjectRecord(), checker: 'sha256:' + 'a'.repeat(64) };
  const { client } = setup(subjectEnvelope(changed));
  await expect(client.observeFiniteSubject(subjectSelection)).resolves.toStrictEqual({ unsigned: true, observation: changed });
});

test.each(['A', 'a._-2', 'X'.repeat(96)])('accepts the bounded identifier %s', async (automationId) => {
  const expectedRevision = Number.MAX_SAFE_INTEGER;
  const result = subjectRecord({ automation: automationId, revision: expectedRevision }, { generation: Number.MAX_SAFE_INTEGER });
  await expect(setup(subjectEnvelope(result)).client.observeFiniteSubject({ ...subjectSelection, automationId, expectedRevision }))
    .resolves.toMatchObject({ unsigned: true, observation: result });
});

test.each([
  { automationId: '' }, { automationId: 'x'.repeat(97) }, { automationId: 'x:y' }, { automationId: '_x' },
  { automationId: 'x\n' }, { expectedRevision: 0 }, { expectedRevision: -1 }, { expectedRevision: 1.5 },
  { expectedRevision: Number.MAX_SAFE_INTEGER + 1 }, { expectedReference: null }, { expectedReference: undefined },
  { expectedReference: subjectSelection.expectedReference + '\n' }, { expectedReference: 'registration:v1:' + 'A'.repeat(64) },
  { expectedReference: 'registration:v1:' + '0'.repeat(63) }, { expectedReference: 'sha256:' + 'a'.repeat(64) },
  { action: subjectAction }, { expectedPrincipalId: 'other' }, { extra: undefined },
])('refuses invalid or open caller selections before discovery %#', async (fields) => {
  const { client, transport } = setup(subjectEnvelope());
  await expect(client.observeFiniteSubject({ ...subjectSelection, ...fields } as CovenFiniteSubjectSelection))
    .rejects.toMatchObject({ code: 'invalid_options' });
  expect(transport.capabilities).not.toHaveBeenCalled();
  expect(transport.readDefinitions).not.toHaveBeenCalled();
});

test('does not evaluate getters or send additional fields through the read hook', async () => {
  const { client, transport } = setup(subjectEnvelope());
  const getter = vi.fn(() => subjectSelection.expectedReference);
  const accessor = Object.defineProperty({ ...subjectSelection }, 'expectedReference', { get: getter });
  await expect(client.observeFiniteSubject(accessor)).rejects.toMatchObject({ code: 'invalid_options' });
  const wire = { action: subjectAction, ...subjectSelection };
  for (const bad of [
    { ...wire, expectedReference: 'bad' }, { ...wire, extra: true }, { ...wire, expectedRevision: -1 },
    Object.defineProperty({ ...wire }, 'expectedReference', { get: getter }),
  ]) expect(() => definitionReadBytes(bad as CovenAutomationDefinitionReadRequest)).toThrow();
  expect(getter).not.toHaveBeenCalled();
  expect(transport.capabilities).not.toHaveBeenCalled();
});

test.each([
  { profile: 'psyche.finite-subject.v2' }, { status: 'accepted' }, { reference: 'registration:v1:' + '6'.repeat(64) },
  { principal: subjectRecord().familiar }, { familiar: subjectRecord().principal }, { checker: 'unknown' },
  { subject: null }, { subject: { ...subjectRecord().subject, restrictions: subjectRecord().subject.bundle } },
  { proof: 'private' }, { verified: true }, { signature: {} }, { signed: false },
])('rejects a changed owner record or inconsistent pin %#', async (change) => {
  const { client } = setup(subjectEnvelope({ ...subjectRecord(), ...change }));
  await expect(client.observeFiniteSubject(subjectSelection)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { automation: 'other' }, { revision: 4 }, { audience: 'other' }, { principal: 'owner' }, { proof: 'private' },
  { principal: 'principal:coven-local-owner:' + 'a'.repeat(31) }, { proof: 'owner-grant:' + 'b'.repeat(64) + '0' },
  { definition: 'sha256:' + 'F'.repeat(64) }, { declaration: '' }, { root: 'familiar:' + '0'.repeat(32) },
  { identity: 'familiar-revision:' + 'e'.repeat(32) + ':01' }, { identity: 'familiar-revision:' + 'e'.repeat(32) + ':-1' },
  { identity: 'familiar-revision:' + 'e'.repeat(32) + ':9223372036854775808' },
  { identity: 'familiar-revision:' + 'f'.repeat(32) + ':1' }, { policy: 'other' }, { ceiling: 301 }, { ceiling: 0 },
  { profile: 'other' }, { credential: 'private' },
])('refuses an invalid dispatch even when both public hashes have been recomputed %#', async (change) => {
  const { client } = setup(subjectEnvelope(subjectRecord(change)));
  await expect(client.observeFiniteSubject(subjectSelection)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { bundle: '' }, { restrictions: 'bad' }, { generation: 0 }, { generation: 1.5 },
  { generation: 2 ** 53 }, { entry: 'secret' }, { dispatch: null },
])('refuses unsupported owner fields despite a matching familiar hash %#', async (change) => {
  await expect(setup(subjectEnvelope(subjectRecord({}, change))).client.observeFiniteSubject(subjectSelection))
    .rejects.toMatchObject({ code: 'invalid_response' });
});

test('permits genesis and refuses stale or duplicated fields, malformed UTF-8 and oversized responses', async () => {
  const record = subjectRecord({ identity: 'familiar-revision:' + 'e'.repeat(32) + ':0' }, { generation: 1 });
  const valid = subjectEnvelope(record);
  const body = JSON.stringify(valid);
  await expect(setup(Buffer.from(body.padEnd(16_384))).client.observeFiniteSubject(subjectSelection))
    .resolves.toStrictEqual({ unsigned: true, observation: record });
  for (const reply of [
    Buffer.from(body.padEnd(16_385)), Buffer.from([255]), Buffer.from(body.replace('"ceiling":300', '"ceiling":100,"ceiling":300')),
    Buffer.from(body.replace('"ceiling":300', '"ceiling":3e2')), { ...valid, action: 'other' },
    { ...valid, status: 'approved' }, { ...valid, ok: false }, { ...valid, evidence: {} }, { ...valid, accepted: false },
  ]) await expect(setup(reply).client.observeFiniteSubject(subjectSelection)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('requires an exact allowed action without fallback, and preserves aborts', async () => {
  for (const actions of [[], [subjectAction, subjectAction], ['coven.automations.psyche.finite.inspect.v1']]) {
    const { transport, client } = setup(subjectEnvelope(), 200, actions);
    await expect(client.observeFiniteSubject(subjectSelection)).rejects.toMatchObject({ code: 'capability_unsupported' });
    expect(transport.readDefinitions).not.toHaveBeenCalled();
  }
  const restricted = setup(subjectEnvelope(), 200, [subjectAction], 'requiresApproval');
  await expect(restricted.client.observeFiniteSubject(subjectSelection)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(restricted.transport.readDefinitions).not.toHaveBeenCalled();
  const { client, transport } = setup(subjectEnvelope());
  const abort = new AbortController();
  transport.readDefinitions.mockImplementationOnce(() => {
    abort.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(subjectEnvelope())) });
  });
  await expect(client.observeFiniteSubject(subjectSelection, { signal: abort.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test('keeps owner refusal unresolved and private', async () => {
  const body = {
    action: subjectAction, status: 'rejected', accepted: false, ok: false, reason: 'private',
    error: { code: 'AUTHORITY_REQUIRED', httpStatus: 403, message: 'secret', retryable: false },
  };
  const { client, transport } = setup(body, 403);
  const err: unknown = await client.observeFiniteSubject(subjectSelection).catch((e: unknown) => e);
  expect(err).toMatchObject({ code: 'authority_required', retryable: false });
  expect(JSON.stringify(err)).not.toMatch(/private|secret/u);
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  await expect(setup({ ...body, result: subjectRecord() }, 403).client.observeFiniteSubject(subjectSelection))
    .rejects.toMatchObject({ code: 'invalid_response' });
});
