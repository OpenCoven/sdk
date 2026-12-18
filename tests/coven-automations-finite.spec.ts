import { createHash } from 'node:crypto';

import {
  createCovenAutomationsClient,
  type CovenAutomationDefinitionReadRequest,
  type CovenFiniteRegistrationExpectation,
  type CovenFiniteRegistrationHistory,
  type CovenFiniteRegistrationStatus, type CovenFiniteRegistrationStatusExpectation,
} from '@opencoven/coven-client';
import type { OperationContext } from '@opencoven/sdk-core';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { definitionReadBytes } from '../packages/coven/src/automations-definitions.js';

const action = 'coven.automations.psyche.finite.lookup.v1';
const operation = '8d37c049-9a3f-4652-9dc4-94eb953b3485';
const fingerprint = 'sha256:' + 'a'.repeat(64);
const requestDigest = 'sha256:' + 'b'.repeat(64);
const at = '2026-12-15T18:30:02.000Z';
const expiresAt = '2026-12-15T18:35:02.000Z';

// Sorted JSON fields give the canonical bytes for this synthetic binding.
const binding = {
  candidate: { automationId: 'check', chain: [{ fingerprint, intent: 'first' }], expectedRevision: 1, operation },
  profile: 'coven.psyche.finite-registration.v1',
  project: 'private-project',
  projection: { pin: fingerprint, principal: 'private-owner' },
  readback: { fingerprint, profile: 'psyche.finite-readback.v1', status: 'historical', terms: { checks: 3 } },
  subject: { dispatch: { proof: 'private-proof' } },
  use: 'single_use',
  workspace: 'private-workspace',
};
const ticket = {
  operation, approvalId: 'approval:' + operation, decisionId: 'decision:request:' + operation + ':' + 'b'.repeat(16),
  actionDigest: 'sha256:' + createHash('sha256').update(JSON.stringify(binding)).digest('hex'),
};
const expected = { ticket, fingerprint } satisfies CovenFiniteRegistrationExpectation;
const requestEvent = {
  actor: 'threads_authority', approval_id: ticket.approvalId, event: 'request', request_digest: requestDigest,
  occurred_at: at, schema_version: 'opencoven.automation-approval-event/v1', from_state: 'required',
  to_state: 'requested', sequence: 1, approval_digest: null, consumption: null,
  event_id: 'event:' + ticket.approvalId + ':1', decision_digest: 'sha256:' + 'c'.repeat(64),
  previous_event_digest: null, occurrence_disposition: null, dispatch_disposition: 'not_applicable',
  execution_phase: 'not_applicable',
};
const event = {
  ...requestEvent,
  integrity: {
    alg: 'ed25519', key_id: 'test-signing-key', signature_b64: Buffer.alloc(64).toString('base64'),
    signed_digest: createHash('sha256').update('opencoven:automation-approval-event:v1\0')
      .update(JSON.stringify(requestEvent, Object.keys(requestEvent).sort())).digest('hex'),
  },
};
const pending = { status: 'pending', ticket, binding, event, expiresAt };
const withdrawn = { status: 'withdrawn', ticket };
const registered = { status: 'registered', ticket, fingerprint, at };

function envelope(result: unknown) {
  return { ok: true, accepted: true, action, status: 'completed', result };
}

function setup(reply: unknown = envelope(registered), status = 200, actions = [action]) {
  const transport = {
    capabilities: vi.fn<(context: OperationContext) => Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status: 200, body: Buffer.from(JSON.stringify({
        capabilities: [{
          id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available',
          policy: 'allow', actions, variantNegotiation: {
            version: 1, contractProfile: 'coven.automations.v1', description: 'Negotiation',
            supported: { triggers: [], conditions: [], actions: [], triggerPolicies: [], deliveryPolicies: [], retentionPolicies: [] },
            experimental: [], refused: [], negotiationRules: [],
          },
        }],
      })) }),
    readDefinitions: vi.fn<(request: CovenAutomationDefinitionReadRequest, context: OperationContext) =>
      Promise<{ status: number; body: Buffer }>>()
      .mockResolvedValue({ status, body: Buffer.isBuffer(reply) ? reply : Buffer.from(JSON.stringify(reply)) }),
    sendCommand: vi.fn<() => Promise<never>>(),
  };
  return { transport, client: createCovenAutomationsClient({ transport }) };
}

test.each([
  [pending, { status: 'pending', expiresAt, fingerprint }],
  [withdrawn, { status: 'withdrawn' }],
  [registered, { status: 'registered', fingerprint, at }],
] as const)('returns historical %o without approval or identity material', async (record, fields) => {
  const { client, transport } = setup(envelope(record));
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const recovered = await client.lookupFiniteRegistration(expected, { observer });
  expectTypeOf(recovered).toEqualTypeOf<CovenFiniteRegistrationHistory>();
  expect(recovered).toEqual({ ...fields, operation, historical: true });
  expect(Object.isFrozen(recovered)).toBe(true);
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith({ action, operation }, transport.capabilities.mock.calls[0]?.[0]);
  const request = transport.readDefinitions.mock.calls[0]![0];
  expect(Object.isFrozen(request)).toBe(true);
  expect(JSON.parse(definitionReadBytes(request).toString())).toEqual({ action, operation });
  expect(transport.sendCommand).not.toHaveBeenCalled();
  const metadata = JSON.stringify(observer.onEvent.mock.calls);
  expect(metadata).toContain('automations.lookupFiniteRegistration');
  for (const privateField of [operation, fingerprint, 'private-', ticket.decisionId, ticket.actionDigest]) {
    expect(metadata).not.toContain(privateField);
  }
  expect(await client.lookupFiniteRegistration(expected)).toEqual(recovered);
  expect(transport.capabilities).toHaveBeenCalledTimes(2);
});

test.each([
  null, {}, { ...expected, confirmRegistration: true }, { ...expected, fingerprint: 'unbound' },
  { ...expected, ticket: { ...ticket, extra: 0 } },
  ...['', operation.toUpperCase(), operation + '\n', '00000000-0000-0000-0000-000000000000'].map(
    (id) => ({ ...expected, ticket: { ...ticket, operation: id, approvalId: 'approval:' + id, decisionId: 'decision:request:' + id + ':' + 'b'.repeat(16) } }),
  ),
  { ...expected, ticket: { ...ticket, decisionId: 'decision:another' } },
  { ...expected, ticket: { ...ticket, actionDigest: 'sha256:' + 'x'.repeat(64) } },
  { ...expected, ticket: { ...ticket, approvalId: 'approval:other' } },
])('invalid caller binding rejects before discovery %#', async (input) => {
  const { client, transport } = setup();
  await expect(client.lookupFiniteRegistration(input as CovenFiniteRegistrationExpectation)).rejects.toMatchObject({ code: 'invalid_options' });
  expect(transport.capabilities).not.toHaveBeenCalled();
});

test('captures data before awaiting capabilities and refuses accessors without calling them', async () => {
  const { client } = setup();
  const mutable = structuredClone(expected);
  const response = client.lookupFiniteRegistration(mutable);
  mutable.ticket.operation = 'changed';
  mutable.fingerprint = 'changed';
  await expect(response).resolves.toMatchObject({ status: 'registered', operation });
  const getter = vi.fn(() => ticket);
  const withGetter = Object.defineProperty({ ...expected }, 'ticket', { get: getter });
  await expect(client.lookupFiniteRegistration(withGetter)).rejects.toMatchObject({ code: 'invalid_options' });
  expect(getter).not.toHaveBeenCalled();
});

test.each([
  { ...registered, ticket: { ...ticket, operation: 'different' } },
  { ...registered, ticket: { ...ticket, actionDigest: fingerprint } },
  { ...registered, ticket: { ...ticket, decisionId: ticket.decisionId.replace(/b{16}$/u, 'e'.repeat(16)) } },
  { ...registered, fingerprint: requestDigest },
  { ...registered, at: '2026-04-31T01:02:03.000Z' },
  { ...registered, at: at + 'x' },
  { ...registered, bundle: 'unexpected' },
  { ...withdrawn, fingerprint },
  { ...pending, expiresAt: 'soon' },
  { ...pending, expiresAt: '2026-12-15T18:35:02.001Z' },
  { ...pending, binding: { ...binding, subject: {} } },
  { ...pending, event: { ...event, approval_id: 'other' } },
  { ...pending, event: { ...event, request_digest: fingerprint } },
  { ...pending, event: { ...event, consumption: {} } },
  { ...pending, event: { ...event, decision_digest: requestDigest } },
  { ...pending, event: { ...event, integrity: undefined } },
  { ...pending, event: { ...event, integrity: { ...event.integrity, signature_b64: 'bad' } } },
  { ...pending, event: { ...event, integrity: { ...event.integrity, signed_digest: '0'.repeat(64) } } },
  { status: 'approved', ticket }, null,
])('fails closed on inconsistent history %#', async (record) => {
  await expect(setup(envelope(record)).client.lookupFiniteRegistration(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { ...envelope(pending), reason: 'private-reason' },
  { ...envelope(registered), action: action + '.legacy' },
  { ...envelope(registered), accepted: false },
  { ...envelope(registered), error: {} },
  Buffer.from(JSON.stringify(envelope(registered)).replace('"ok":true', '"ok":false,"ok":true')),
  Buffer.from([255]),
  Buffer.alloc(65_537, 32),
])('refuses malformed or contradictory envelopes %#', async (reply) => {
  await expect(setup(reply).client.lookupFiniteRegistration(expected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('an authority refusal leaves absence unresolved and discloses no producer detail', async () => {
  const { client, transport } = setup({
    ok: false, accepted: false, status: 'rejected', action, reason: 'private-reason',
    error: { code: 'AUTHORITY_REQUIRED', httpStatus: 403, message: 'private-message', retryable: false },
  }, 403);
  const error: unknown = await client.lookupFiniteRegistration(expected).catch((failure: unknown) => failure);
  expect(error).toMatchObject({ code: 'authority_required', retryable: false });
  expect(JSON.stringify(error)).not.toContain('private-');
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test('requires the exact advertised action on every read and observes cancellation', async () => {
  const { client, transport } = setup(envelope(registered), 200, [action + '.unsupported']);
  await expect(client.lookupFiniteRegistration(expected)).rejects.toMatchObject({ code: 'capability_unsupported' });
  await expect(client.lookupFiniteRegistration(expected, { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.readDefinitions).not.toHaveBeenCalled();
});

test('a duplicate advertisement or approval policy cannot enable a read', async () => {
  const duplicate = setup(envelope(registered), 200, [action, action]);
  await expect(duplicate.client.lookupFiniteRegistration(expected)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(duplicate.transport.readDefinitions).not.toHaveBeenCalled();
  const { client, transport } = setup();
  const source = await transport.capabilities({ signal: new AbortController().signal, deadline: undefined });
  transport.capabilities.mockResolvedValueOnce({ status: 200, body: Buffer.from(source.body.toString().replace('"allow"', '"requiresApproval"')) });
  await expect(client.lookupFiniteRegistration(expected)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(transport.readDefinitions).not.toHaveBeenCalled();
});

test('a response after cancellation cannot complete the read or trigger a retry', async () => {
  const { client, transport } = setup();
  const abort = new AbortController();
  transport.readDefinitions.mockImplementationOnce(() => {
    abort.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(envelope(registered))) });
  });
  await expect(client.lookupFiniteRegistration(expected, { signal: abort.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
});

test('the socket writer rejects extra fields and commands on this read path', () => {
  for (const request of [
    { action, operation, ticket }, { action, operation: 'bad' },
    { action: 'coven.automations.psyche.finite.approve.v1', ticket, confirmRegistration: true },
    Object.defineProperty({ action, operation }, 'operation', { get: () => operation }),
  ]) {
    expect(() => definitionReadBytes(request as CovenAutomationDefinitionReadRequest)).toThrow();
  }
});

const statusAction = 'coven.automations.psyche.finite.status.v1';
const principal = 'principal:coven-local-owner:' + 'a'.repeat(32);
const statusExpected = {
  ticket, expectedFingerprint: fingerprint, expectedPrincipalId: principal, expectedAutomationId: 'check',
  expectedRevision: 1, expectedStartMs: Date.parse('2026-12-15T18:00:00.000Z'), expectedExpiryMs: Date.parse(expiresAt),
  expectedCheckLimit: 3, expectedRepairLimit: 1,
} satisfies CovenFiniteRegistrationStatusExpectation;
const counters = { limit: 3, spent: 2, remaining: 1 };
const observed = {
  ...registered, automationId: 'check', revision: 1, observedAt: '2026-12-15T18:31:00.000Z', expiresAt,
  checks: counters, repairs: { limit: 1, spent: 0, remaining: 1 }, checksWithoutSettlement: 1,
};
const wire = { action: statusAction, ticket, expectedPrincipalId: principal, expectedFingerprint: fingerprint };

function statusEnvelope(result: unknown) {
  return { ...envelope(result), action: statusAction };
}

function statusSetup(record: unknown = observed) {
  return setup(statusEnvelope(record), 200, [statusAction]);
}

test.each([
  ['registered', {}],
  ['paused', {}],
  ['blocked', {}],
  ['check_budget_exhausted', { checks: { ...counters, spent: 3, remaining: 0 } }],
  ['expired', { observedAt: expiresAt }],
  ['not_started', { observedAt: '2026-12-14T18:15:00.000Z' }],
  ['superseded', { observedAt: expiresAt }],
  ['revoked', { observedAt: expiresAt }],
] as const)('returns the %s snapshot with its independent counters and unresolved charges', async (status, changes) => {
  const record = { ...observed, status, ...changes };
  const { client, transport } = statusSetup(record);
  const observer = { onEvent: vi.fn(), onObserverError: vi.fn() };
  const answer = await client.getFiniteRegistrationStatus(statusExpected, { observer });
  expectTypeOf(answer).toEqualTypeOf<CovenFiniteRegistrationStatus>();
  const { ticket: original, ...projection } = record;
  expect(answer).toEqual({ ...projection, operation: original.operation });
  expect([answer, answer.checks, answer.repairs].every(Object.isFrozen)).toBe(true);
  expect(transport.readDefinitions).toHaveBeenCalledExactlyOnceWith(wire, transport.capabilities.mock.calls[0]?.[0]);
  const sent = transport.readDefinitions.mock.calls[0]![0];
  if (sent.action !== statusAction) throw new Error('wrong action');
  expect(Object.isFrozen(sent.ticket)).toBe(true);
  expect(Object.getPrototypeOf(sent.ticket)).toBe(Object.prototype);
  expect(JSON.parse(definitionReadBytes(sent).toString())).toEqual(wire);
  expect(transport.sendCommand).not.toHaveBeenCalled();
  const metadata = JSON.stringify(observer.onEvent.mock.calls);
  expect(metadata).toContain('automations.getFiniteRegistrationStatus');
  for (const secret of [principal, fingerprint, ticket.decisionId, ticket.actionDigest, operation, expiresAt]) {
    expect(metadata).not.toContain(secret);
  }
});

test.each([
  { status: 'ok' }, { status: 'pending' }, { status: 'check_budget_exhausted' }, { status: 'expired' }, { status: 'not_started' },
  { status: 'paused', observedAt: expiresAt }, { observedAt: expiresAt }, { observedAt: 'yesterday' },
  { expiresAt: '2026-12-15T18:36:00.000Z' }, { at: expiresAt }, { at: '2026-12-15T17:30:02.000Z' },
  { checks: { ...counters, spent: 3, remaining: 0 } }, { checks: { ...counters, remaining: 2 } },
  { checks: { ...counters, spent: -1, remaining: 4 } }, { checks: { ...counters, remaining: 1.5 } },
  { checks: { limit: 4, spent: 3, remaining: 1 } }, { checks: { ...counters, private: true } },
  { repairs: { limit: 2, spent: 1, remaining: 1 } }, { repairs: { limit: 1, spent: 2, remaining: -1 } },
  { checksWithoutSettlement: 3 }, { checksWithoutSettlement: -1 }, { checksWithoutSettlement: 0.5 },
  { ticket: { ...ticket, actionDigest: fingerprint } }, { fingerprint: requestDigest },
  { automationId: 'other' }, { revision: 2 }, { approved: true }, { principal },
])('rejects an impossible or crossed lifecycle result %#', async (fields) => {
  const { client } = statusSetup({ ...observed, ...fields });
  await expect(client.getFiniteRegistrationStatus(statusExpected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  { expectedPrincipalId: 'owner' }, { expectedPrincipalId: principal + '\n' }, { expectedFingerprint: 'abc' },
  { expectedAutomationId: ' check' }, { expectedAutomationId: 'x'.repeat(4_097) }, { expectedRevision: 0 }, { expectedRevision: 33 },
  { expectedStartMs: statusExpected.expectedExpiryMs }, { expectedExpiryMs: Infinity },
  { expectedCheckLimit: 0 }, { expectedRepairLimit: -1 }, { expectedCheckLimit: 4_294_967_296 },
  { ticket: { ...ticket, operation: 'bad' } }, { confirmRevocation: true },
])('rejects an incomplete or ambiguous status expectation before capabilities %#', async (fields) => {
  const { client, transport } = statusSetup();
  await expect(client.getFiniteRegistrationStatus({ ...statusExpected, ...fields })).rejects.toMatchObject({ code: 'invalid_options' });
  expect(transport.capabilities).not.toHaveBeenCalled();
});

test.each([
  '', 'x'.repeat(97), 'invalid/id', 'invalid:id', 'middle\u0000control', 'line\nbreak', '.leading', '-leading', '_leading', 'é',
])('rejects malformed automation IDs even with an exact reply echo %#', async expectedAutomationId => {
  const { client, transport } = statusSetup({ ...observed, automationId: expectedAutomationId });
  await expect(client.getFiniteRegistrationStatus({ ...statusExpected, expectedAutomationId }))
    .rejects.toMatchObject({ code: 'invalid_options' });
  expect(transport.capabilities).not.toHaveBeenCalled();
  expect(transport.readDefinitions).not.toHaveBeenCalled();
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test.each(['0', 'A.a_-' + '9'.repeat(91)])('accepts the authority ID boundary %#', async expectedAutomationId => {
  const { client } = statusSetup({ ...observed, automationId: expectedAutomationId });
  await expect(client.getFiniteRegistrationStatus({ ...statusExpected, expectedAutomationId }))
    .resolves.toMatchObject({ automationId: expectedAutomationId });
});

test('retains the caller’s original terms and allows independent repair exhaustion', async () => {
  const { client } = statusSetup({ ...observed, repairs: { limit: 1, spent: 1, remaining: 0 } });
  const caller = structuredClone(statusExpected);
  const pendingRead = client.getFiniteRegistrationStatus(caller);
  caller.expectedRevision = 9;
  caller.ticket.decisionId = 'changed';
  await expect(pendingRead).resolves.toMatchObject({ status: 'registered', repairs: { remaining: 0 } });
});

test('history cannot enable status and an aborted status request cannot return another observation', async () => {
  const { client, transport } = setup();
  await expect(client.getFiniteRegistrationStatus(statusExpected)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(transport.readDefinitions).not.toHaveBeenCalled();
  const configured = statusSetup();
  const controller = new AbortController();
  configured.transport.readDefinitions.mockImplementationOnce(() => {
    controller.abort();
    return Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(statusEnvelope(observed))) });
  });
  await expect(configured.client.getFiniteRegistrationStatus(statusExpected, { signal: controller.signal })).rejects.toMatchObject({ code: 'aborted' });
  expect(configured.transport.readDefinitions).toHaveBeenCalledTimes(1);
});

test('keeps a missing, unconfirmed or changed registration unresolved without fallback', async () => {
  const { client, transport } = setup({
    ok: false, accepted: false, status: 'rejected', action: statusAction, reason: principal,
    error: { code: 'AUTHORITY_REQUIRED', httpStatus: 403, message: 'private', retryable: false },
  }, 403, [statusAction, action]);
  const error: unknown = await client.getFiniteRegistrationStatus(statusExpected).catch((failure: unknown) => failure);
  expect(error).toMatchObject({ code: 'authority_required', retryable: false });
  expect(JSON.stringify(error)).not.toContain(principal);
  expect(transport.readDefinitions).toHaveBeenCalledTimes(1);
  expect(transport.sendCommand).not.toHaveBeenCalled();
});

test.each([
  Buffer.alloc(16_385, 32),
  Buffer.from(JSON.stringify(statusEnvelope(observed)).replace('"revision":1', '"revision":1,"revision":1')),
  Buffer.from(JSON.stringify(statusEnvelope(observed)).replace('"revision":1', '"revision":1.0')),
  envelope(observed),
  { ...statusEnvelope(observed), error: { code: 'AUTHORITY_REQUIRED' } },
])('rejects malformed or contradictory status envelopes %#', async (reply) => {
  const { client } = setup(reply, 200, [statusAction]);
  await expect(client.getFiniteRegistrationStatus(statusExpected)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('the status writer rejects commands, extra properties and nested accessors without evaluating them', () => {
  const getter = vi.fn(() => ticket.operation);
  for (const request of [
    { ...wire, confirmRevocation: true }, { ...wire, expectedPrincipalId: 'bad' },
    { ...wire, action: 'coven.automations.psyche.finite.revoke.v1' },
    { ...wire, ticket: Object.defineProperty({ ...ticket }, 'operation', { get: getter }) },
  ]) {
    expect(() => definitionReadBytes(request as CovenAutomationDefinitionReadRequest)).toThrow();
  }
  expect(getter).not.toHaveBeenCalled();
});
