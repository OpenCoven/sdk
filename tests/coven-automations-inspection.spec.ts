import {
  createCovenAutomationsClient, type CovenAutomationDefinitionReadRequest, type CovenFiniteRegistrationInspection,
  type CovenFiniteRegistrationInspectionRequest, type CovenFiniteRegistrationSelection,
} from '@opencoven/coven-client';
import type { OperationContext } from '@opencoven/sdk-core';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { definitionReadBytes } from '../packages/coven/src/automations-definitions.js';
import { envelope, inspectAction as action, inspection, selection } from './helpers/finite-inspection.js';

const support = { actions: [action], policy: 'allow' };
function setup(reply: unknown = envelope(), status = 200, advertisement = support) {
  const transport = {
    capabilities: vi.fn<(context: OperationContext) => Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status: 200, body: Buffer.from(JSON.stringify({ capabilities: [{
        id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available', ...advertisement,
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

const prior = {
  ...inspection, acceptedDefinitionRevision: 1, revision: 1, previous: null, fingerprint: inspection.previous,
  status: 'superseded', checks: { limit: 3, spent: 3, remaining: 0 }, checksWithoutSettlement: 0, response: 'Observe',
} satisfies CovenFiniteRegistrationInspection;

test.each([
  [selection, inspection],
  [{ ...selection, agreementRevision: 2 }, inspection],
  [{ ...selection, agreementRevision: 1 }, prior],
  [{ ...selection, expectedRevision: 40, agreementRevision: 32 },
    { ...inspection, definitionRevision: 40, acceptedDefinitionRevision: 39, revision: 32, response: 'RequestAuthorization' }],
] as const)('selects the exact definition and agreement independently %#', async (expected, record) => {
  const { transport, client } = setup(envelope(record));
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const mutable: CovenFiniteRegistrationSelection = { ...expected };
  const pending = client.inspectFiniteRegistration(mutable, { observer });
  Object.assign(mutable, { automationId: 'changed', agreementRevision: 31 });
  const result = await pending;
  expectTypeOf(result).toEqualTypeOf<CovenFiniteRegistrationInspection>();
  expect(result).toEqual(record);
  const wire = { action, ...expected } satisfies CovenFiniteRegistrationInspectionRequest;
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith(wire, transport.capabilities.mock.calls[0]?.[0]);
  const request = transport.readDefinitions.mock.calls[0]![0];
  expect([request, result, result.checks, result.repairs].every(Object.isFrozen)).toBe(true);
  expect(JSON.parse(definitionReadBytes(request).toString())).toEqual(wire);
  expect(transport.sendCommand).not.toHaveBeenCalled();
  const metadata = JSON.stringify(observer.onEvent.mock.calls);
  expect(metadata).toContain('automations.inspectFiniteRegistration');
  for (const secret of [selection.automationId, record.fingerprint, record.checker, record.criteria]) expect(metadata).not.toContain(secret);
});

test.each([
  null, {}, { ...selection, expectedRevision: 0 }, { ...selection, expectedRevision: Number.MAX_SAFE_INTEGER + 1 },
  { ...selection, ticket: {} }, { ...selection, operation: 'another' }, { ...selection, action }, { ...selection, profile: 'other' },
  ...['', ' padded ', 'wrong/id', '.leading', '_leading', '-leading', 'middle\u0000control', 'id+suffix', 'line\n', 'é', 'a'.repeat(97), '\ud800', 'é'.repeat(2_049)].map(automationId => ({ ...selection, automationId })),
  ...[null, undefined, 0, -1, 1.25, '2', true, [2], 33, 256].map(agreementRevision => ({ ...selection, agreementRevision })),
])('invalid selection stops before discovery %#', async (input) => {
  const reply = { ...inspection, automationId: input && 'automationId' in input ? input.automationId : undefined };
  const { client, transport } = setup(envelope(reply));
  await expect(client.inspectFiniteRegistration(input as CovenFiniteRegistrationSelection)).rejects.toMatchObject({ code: 'invalid_options' });
  expect(transport.capabilities).not.toHaveBeenCalled();
  expect(transport.readDefinitions).not.toHaveBeenCalled();
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test('guard the raw writer and never inspect accessors or silently omit a supplied selection', async () => {
  const getter = vi.fn(() => 2);
  const unsafe = Object.defineProperty({ ...selection }, 'agreementRevision', { get: getter });
  const { client } = setup();
  await expect(client.inspectFiniteRegistration(unsafe)).rejects.toMatchObject({ code: 'invalid_options' });
  for (const request of [
    Object.defineProperty({ action, ...selection }, 'agreementRevision', { get: getter }),
    { action, ...selection, agreementRevision: null }, { action, ...selection, agreementRevision: undefined },
    { action, ...selection, operation: 'other' }, { action, ...selection, expectedRevision: -1 },
    { action: 'coven.automations.psyche.finite.revoke.v1', ...selection, confirmRevocation: true },
  ]) expect(() => definitionReadBytes(request as CovenAutomationDefinitionReadRequest)).toThrow();
  expect(getter).not.toHaveBeenCalled();
});

const earlier = '2026-12-15T18:00:00.000Z';
const spent = { limit: 1, spent: 1, remaining: 0 };
test.each([
  { status: 'registered', acceptedDefinitionRevision: 4, repairs: spent },
  { status: 'check_budget_exhausted', acceptedDefinitionRevision: 4, checks: spent },
  { status: 'paused', checks: spent }, { status: 'blocked', checks: spent },
  { status: 'not_started', observedAt: earlier }, { status: 'expired', observedAt: inspection.expiresAt },
  { status: 'revoked', observedAt: earlier }, { status: 'superseded', observedAt: inspection.expiresAt },
])('preserves lifecycle precedence at observation time %#', async fields => {
  const record = { ...inspection, ...fields };
  await expect(setup(envelope(record)).client.inspectFiniteRegistration(selection)).resolves.toEqual(record);
});

test.each([
  { automationId: 'other' }, { definitionRevision: 3 }, { acceptedDefinitionRevision: 0 }, { acceptedDefinitionRevision: 5 },
  { revision: 0 }, { revision: 33 }, { revision: 1 }, { previous: null }, { previous: inspection.fingerprint },
  { status: 'succeeded' }, { status: 'expired' }, { status: 'not_started' }, { status: 'check_budget_exhausted' },
  { status: 'registered', acceptedDefinitionRevision: 4, checks: spent }, { observedAt: earlier }, { observedAt: inspection.expiresAt },
  { startsAt: inspection.expiresAt }, { at: earlier }, { at: inspection.expiresAt }, { at: 'unknown' },
  { startsAt: '2026-02-30T18:00:00.000Z' }, { observedAt: 'soon' }, { expiresAt: inspection.at },
  { checks: { limit: 0, spent: 0, remaining: 0 } }, { checks: { ...spent, remaining: 1 } },
  { repairs: { ...spent, spent: -1, remaining: 2 } }, { checks: { ...spent, extra: true } }, { repairs: [] },
  { checksWithoutSettlement: 3 }, { checksWithoutSettlement: -1 }, { response: 'Apply' }, { freshnessSeconds: 0 },
  { freshnessSeconds: 4_294_967_296 }, { checks: { limit: 4_294_967_296, spent: 1, remaining: 4_294_967_295 } },
  ...['criteria', 'scope', 'triggers', 'checker', 'fingerprint', 'previous'].map(key => ({ [key]: 'sha256:' + 'A'.repeat(64) })),
  { ticket: 'private-ticket' }, { principal: 'private-owner' }, { input: 'private-text' }, { operation: 'private-operation' },
  ...Object.keys(inspection).map(key => ({ [key]: undefined })),
])('rejects crossed, missing or ambiguous fields %#', async fields => {
  await expect(setup(envelope({ ...inspection, ...fields })).client.inspectFiniteRegistration(selection))
    .rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { status: 'registered' }, { status: 'check_budget_exhausted', checks: spent },
  { response: 'Observe', repairs: { limit: 1, spent: 0, remaining: 1 } }, { response: 'Observe', repairs: spent },
])('rejects active state after a definition change or a repair allowance under Observe %#', async fields => {
  await expect(setup(envelope({ ...inspection, ...fields })).client.inspectFiniteRegistration(selection))
    .rejects.toMatchObject({ code: 'invalid_response' });
});

test('never substitutes the current agreement for a requested predecessor', async () => {
  const { client, transport } = setup();
  await expect(client.inspectFiniteRegistration({ ...selection, agreementRevision: 1 })).rejects.toMatchObject({ code: 'invalid_response' });
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
});

test('bounds both the selected ID and the 16 KiB envelope, and refuses an oversized projection', async () => {
  const automationId = 'a.-_' + 'x'.repeat(92);
  const result = { ...inspection, automationId };
  const body = Buffer.from(JSON.stringify(envelope(result)));
  const full = Buffer.concat([body, Buffer.alloc(16_384 - body.length, ' ')]);
  const current = { ...selection, automationId };
  await expect(setup(full).client.inspectFiniteRegistration(current)).resolves.toEqual(result);
  await expect(setup(Buffer.concat([full, Buffer.from(' ')])).client.inspectFiniteRegistration(current))
    .rejects.toMatchObject({ code: 'invalid_response' });
  const over = { ...result, response: 'é'.repeat(2_048) };
  expect(Buffer.byteLength(JSON.stringify(over))).toBeGreaterThan(4_096);
  await expect(setup(envelope(over)).client.inspectFiniteRegistration(current)).rejects.toMatchObject({ code: 'invalid_response' });
});

const rejected = {
  action, ok: false, accepted: false, status: 'rejected', reason: 'private-reason',
  error: { code: 'AUTHORITY_REQUIRED', httpStatus: 403, retryable: false, message: 'private-message' },
};
const compact = JSON.stringify(envelope());
test.each([
  [{ ...envelope(), action: action + '.v2' }, 200], [{ ...envelope(), event: {} }, 200], [envelope(null), 200],
  [{ ...envelope(), reason: 'other' }, 200], [envelope(), 403], [rejected, 200], [{ ...rejected, result: inspection }, 403],
  [{ ...rejected, error: { ...rejected.error, retryable: true } }, 403], [Buffer.from([255]), 200],
  [Buffer.from(compact.replace('"revision":2', '"revision":2,"revision":2')), 200],
  [Buffer.from(compact.replace('"revision":2', '"revision":2.0000000000000001')), 200],
] as const)('rejects ambiguous envelopes and nonintegral encodings %#', async (body, status) => {
  await expect(setup(body, status).client.inspectFiniteRegistration(selection)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('refuses stale, unbound or inaccessible records once, with no private metadata', async () => {
  const { client, transport } = setup(rejected, 403);
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const error: unknown = await client.inspectFiniteRegistration(selection, { observer }).catch((cause: unknown) => cause);
  expect(error).toMatchObject({ code: 'authority_required' });
  expect(JSON.stringify([error, observer.onEvent.mock.calls])).not.toContain('private-');
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test.each([
  { ...support, actions: ['coven.automations.psyche.finite.status.v1', 'coven.automations.psyche.finite.lookup.v1'] },
  { ...support, actions: [action, action] }, { ...support, policy: 'requiresApproval' },
])('requires one unambiguous exact advertisement and policy %#', async advertisement => {
  const { client, transport } = setup(envelope(), 200, advertisement);
  await expect(client.inspectFiniteRegistration(selection)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(transport.readDefinitions).not.toHaveBeenCalled();
});

test('rejects malformed advertised policies before any inspection request', async () => {
  const { client, transport } = setup(envelope(), 200, { ...support, policy: 'deny' });
  await expect(client.inspectFiniteRegistration(selection)).rejects.toMatchObject({ code: 'invalid_response' });
  expect(transport.readDefinitions).not.toHaveBeenCalled();
});

test('cancellation before and during inspection cannot return an observation', async () => {
  const { client, transport } = setup();
  await expect(client.inspectFiniteRegistration(selection, { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.capabilities).not.toHaveBeenCalled();
  const controller = new AbortController();
  transport.readDefinitions.mockImplementationOnce(() => {
    controller.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(envelope())) });
  });
  await expect(client.inspectFiniteRegistration(selection, { signal: controller.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
});
