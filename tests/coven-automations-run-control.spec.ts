import {
  createCovenAutomationsClient,
  type CovenAutomationCommandContext,
  type CovenAutomationRunControlRequest,
} from '@opencoven/coven-client';
import { expect, test, vi } from 'vitest';
import { commandBytes } from '../packages/coven/src/automations-commands.js';

const ACTION = 'coven.automations.command.v1';
const CANCEL = 'occurrence.cancel.v1';
const RETRY = 'attempt.retry.v1';
const context: CovenAutomationCommandContext = {
  adoptionKey: 'adopt:run-control:0001', intent: 'Stop the stuck run.', principalId: 'principal:owner',
};
const cancelled = { occurrenceId: 'occ.notes-1', status: 'cancelled', reason: 'Stuck.', cancelledAt: '2026-12-28T09:00:00.000Z' };
const retried = {
  runId: 'run.notes-1', occurrenceId: 'occ.notes-1', attemptId: 'attempt.notes-2', attemptNumber: 2,
  priorDisposition: 'failed', status: 'planned', retriedAt: '2026-12-28T09:00:00.000Z',
};
const attempt = { runId: 'run.notes-1', priorAttemptNumber: 1, priorDisposition: 'failed' } as const;

// Run commands answer without a definition revision.
function committed(command: string, result: unknown, replayed = false) {
  return {
    ok: true, accepted: true, action: ACTION, status: 'completed',
    result: {
      schemaVersion: 'coven.automations.v1', command, adoptionKey: context.adoptionKey,
      outcome: replayed ? 'replayed' : 'committed', result,
      ...(replayed ? { replay: { firstCommittedAt: '2026-12-28T08:59:00.000Z' } } : {}),
    },
  };
}

function rejected(command: string, code: string, httpStatus: number, retryable = false) {
  const error = { code, httpStatus, message: 'names secret-id', retryable };
  return {
    ok: false, accepted: false, action: ACTION, status: 'rejected', reason: error.message, error,
    result: { schemaVersion: 'coven.automations.v1', command, adoptionKey: context.adoptionKey, outcome: 'rejected', error },
  };
}

function setup(body: unknown, status = 200, commands: readonly string[] = [CANCEL, RETRY]) {
  const advertisement = {
    capabilities: [{
      id: 'coven.automations', label: 'Automations', adapter: 'coven-daemon', status: 'available', policy: 'allow',
      actions: [ACTION, ...commands.map((command) => `coven.automations.${command}`)],
      variantNegotiation: {
        version: 1, contractProfile: 'coven.automations.v1', description: 'Negotiation',
        supported: { triggers: [], conditions: [], actions: [], triggerPolicies: [], deliveryPolicies: [], retentionPolicies: [] },
        experimental: [], refused: [], negotiationRules: [],
      },
    }],
  };
  const sendCommand = vi.fn((request: unknown) => {
    void request;
    return Promise.resolve({ status, body: Buffer.from(JSON.stringify(body)) });
  });
  const client = createCovenAutomationsClient({
    transport: {
      capabilities: () => Promise.resolve({ status: 200, body: Buffer.from(JSON.stringify(advertisement)) }),
      sendCommand,
    },
  });
  return { client, sendCommand };
}

const envelope = (command: string, payload: unknown) => ({
  action: ACTION,
  envelope: {
    schemaVersion: 'coven.automations.v1', command, adoptionKey: context.adoptionKey,
    origin: { principal: { principalId: 'principal:owner' }, channel: 'sdk' },
    intent: { statement: 'Stop the stuck run.' }, payload,
  },
});

test('cancelOccurrence sends one exact envelope and returns what Coven settled', async () => {
  const { client, sendCommand } = setup(committed(CANCEL, cancelled));
  await expect(client.cancelOccurrence('occ.notes-1', context, { reason: ' Stuck. ' })).resolves.toEqual({
    outcome: 'committed', command: CANCEL, adoptionKey: context.adoptionKey, result: cancelled,
  });
  expect(sendCommand).toHaveBeenCalledTimes(1);
  const request = sendCommand.mock.calls[0]![0] as CovenAutomationRunControlRequest;
  expect(request).toEqual(envelope(CANCEL, { occurrenceId: 'occ.notes-1', reason: 'Stuck.' }));
  expect(Object.isFrozen(request.envelope.payload)).toBe(true);
  expect(JSON.parse(commandBytes(request).toString())).toEqual(request);
});

test('retryAttempt names the exact failed attempt and returns the new one', async () => {
  const { client, sendCommand } = setup(committed(RETRY, retried, true));
  await expect(client.retryAttempt(attempt, context, { note: 'Disk space freed.' })).resolves.toEqual({
    outcome: 'replayed', command: RETRY, adoptionKey: context.adoptionKey, result: retried,
    replay: { firstCommittedAt: '2026-12-28T08:59:00.000Z' },
  });
  const request = sendCommand.mock.calls[0]![0] as CovenAutomationRunControlRequest;
  expect(request).toEqual(envelope(RETRY, { ...attempt, note: 'Disk space freed.' }));
  expect(JSON.parse(commandBytes(request).toString())).toEqual(request);
});

test.each([
  ['CANCEL_PENDING', 409, true], ['CANCEL_PENDING', 409, false], ['ILLEGAL_TRANSITION', 422, false], ['AUTHORITY_REQUIRED', 403, false],
] as const)('a %s (%i, retryable %s) refusal of a cancel is typed, without the message', async (code, status, retryable) => {
  const { client } = setup(rejected(CANCEL, code, status, retryable), status);
  await expect(client.cancelOccurrence('occ.notes-1', context)).resolves.toEqual({
    outcome: 'rejected', command: CANCEL, adoptionKey: context.adoptionKey, error: { code, retryable },
  });
});

test('Coven refuses to retry work whose outcome nobody knows', async () => {
  const { client } = setup(rejected(RETRY, 'AMBIGUOUS_RETRY_FORBIDDEN', 422), 422);
  await expect(client.retryAttempt(attempt, context)).resolves.toMatchObject({
    outcome: 'rejected', error: { code: 'AMBIGUOUS_RETRY_FORBIDDEN' },
  });
});

test.each([
  ['another occurrence', { ...cancelled, occurrenceId: 'occ.other-1' }],
  ['a status that is not an end', { ...cancelled, status: 'running' }],
  ['no result', null],
])('a cancel answer with %s is an unknown outcome', async (_name, result) => {
  const { client } = setup(committed(CANCEL, result));
  await expect(client.cancelOccurrence('occ.notes-1', context)).rejects.toMatchObject({ code: 'outcome_unknown' });
});

test.each([
  ['another run', { ...retried, runId: 'run.other-1' }],
  ['an attempt that is not newer', { ...retried, attemptNumber: 1 }],
  ['another prior outcome', { ...retried, priorDisposition: 'timed_out' }],
])('a retry answer with %s is an unknown outcome', async (_name, result) => {
  const { client } = setup(committed(RETRY, result));
  await expect(client.retryAttempt(attempt, context)).rejects.toMatchObject({ code: 'outcome_unknown' });
});

test('neither command is sent to a Coven that does not advertise it', async () => {
  const { client, sendCommand } = setup(committed(CANCEL, cancelled), 200, ['definition.pause.v1']);
  await expect(client.cancelOccurrence('occ.notes-1', context)).rejects.toMatchObject({ code: 'capability_unsupported' });
  await expect(client.retryAttempt(attempt, context)).rejects.toMatchObject({ code: 'capability_unsupported' });
  expect(sendCommand).not.toHaveBeenCalled();
});

test('invalid input is refused before any I/O', async () => {
  const { client, sendCommand } = setup(committed(CANCEL, cancelled));
  const invalid = { code: 'invalid_options' };
  await expect(client.cancelOccurrence('', context)).rejects.toMatchObject(invalid);
  await expect(client.cancelOccurrence('occ/1', context)).rejects.toMatchObject(invalid);
  await expect(client.cancelOccurrence('occ.notes-1', context, { reason: 'x'.repeat(501) })).rejects.toMatchObject(invalid);
  await expect(client.cancelOccurrence('occ.notes-1', { ...context, adoptionKey: 'short' })).rejects.toMatchObject(invalid);
  await expect(client.retryAttempt({ ...attempt, priorAttemptNumber: 0 }, context)).rejects.toMatchObject(invalid);
  await expect(client.retryAttempt({ ...attempt, priorDisposition: 'ambiguous' as 'failed' }, context)).rejects.toMatchObject(invalid);
  await expect(client.retryAttempt({ ...attempt, extra: 1 } as typeof attempt, context)).rejects.toMatchObject(invalid);
  expect(sendCommand).not.toHaveBeenCalled();
});

test('the built-in transports still refuse every other run command', () => {
  for (const command of ['occurrence.runNow.v1', 'occurrence.recover.v1', 'attempt.cancel.v1', 'run.cancel.v1']) {
    expect(() => commandBytes(envelope(command, { occurrenceId: 'occ.notes-1' }) as unknown as CovenAutomationRunControlRequest))
      .toThrow(expect.objectContaining({ code: 'invalid_options' }));
  }
  expect(() => commandBytes(envelope(CANCEL, { occurrenceId: 'occ.notes-1', runId: 'run.notes-1' }) as unknown as CovenAutomationRunControlRequest))
    .toThrow(expect.objectContaining({ code: 'invalid_options' }));
});
