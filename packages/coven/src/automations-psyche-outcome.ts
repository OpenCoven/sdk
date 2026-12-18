import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';

import { snapshotAutomationJson } from './automations-canonical-json.js';
import { automationJsonDigest } from './automations-integrity.js';
import { object } from './automations-read-validation.js';

export const CHECK_PROFILE = 'coven.psyche.two-lane-digest.v2';
const OPERATION = 'sha256-then-verify';
const WORKER_PROFILE = 'psyche.automation.worker-outcome.v1';
const READ_SCOPE = { kind: 'filesystem', root: 'project', path: 'psyche-input.txt', access: 'read', recursive: false } as const;

export function pinDigest(value: unknown): value is string {
  return typeof value === 'string' && value.length === 71 && /^sha256:[0-9a-f]{64}$/u.test(value);
}

export function digest(value: unknown): string {
  const captured = snapshotAutomationJson(value);
  if (captured === undefined) throw new TypeError('Invalid check evidence');
  return 'sha256:' + automationJsonDigest(captured);
}

export function reference(hash: string) {
  return { algorithm: 'sha256', canonicalization: 'jcs-rfc8785', value: hash };
}

function worker(value: unknown): value is { id: string; executableDigest: string } {
  return object(value) && Object.keys(value).length === 2 && typeof value.id === 'string' &&
    value.id.length > 0 && value.id.length <= 128 && /^[A-Za-z0-9._:-]+$/u.test(value.id) && pinDigest(value.executableDigest);
}

/** Rebuild the signed v2 descriptor. Only the digest worker can read one public project input. */
export function checkDescriptor(
  request: Record<string, unknown>, invocation: Record<string, unknown>, runtime: Record<string, unknown>,
) {
  const enrollment = invocation.workerEnrollment;
  if (!object(enrollment) || Object.keys(enrollment).length !== 2 ||
    !worker(enrollment.digest) || !worker(enrollment.verifier) || enrollment.digest.id === enrollment.verifier.id ||
    enrollment.digest.executableDigest === enrollment.verifier.executableDigest ||
    request.profile !== CHECK_PROFILE || request.operation !== OPERATION || Object.keys(request).length !== 4 ||
    typeof request.text !== 'string' || Buffer.byteLength(request.text) > 4_096 || !pinDigest(request.expectedDigest) ||
    invocation.requestDigest !== digest(request)) return;
  const workers = [
    { role: 'digest', enrollment: enrollment.digest, capabilities: ['analysis.read'], scopes: [READ_SCOPE] },
    { role: 'verifier', enrollment: enrollment.verifier, capabilities: [], scopes: [] },
  ] as const;
  const descriptor = { profile: CHECK_PROFILE, operation: OPERATION, runtime: 'psyche', maxTextBytes: 4_096, workers };
  if (Object.keys(runtime).length !== 5 || runtime.selectionRationale !== 'exact_requirement_match' ||
    runtime.runtimeId !== 'psyche' || runtime.descriptorVersion !== 'sha256-then-verify.2' ||
    !same(runtime.capabilities, ['analysis.read']) || !same(runtime.descriptorDigest, reference(digest(descriptor).slice(7)))) return;
  return { workers, text: request.text, expectedDigest: request.expectedDigest };
}

/** Recompute both assignments and their dependency from the authenticated invocation. */
export function checkOutcome(
  result: unknown, invocation: Record<string, unknown>, descriptor: NonNullable<ReturnType<typeof checkDescriptor>>,
): 'succeeded' | 'expectation_mismatch' | undefined {
  if (!object(result) || !Array.isArray(result.workers) || result.workers.length !== 2 || !object(invocation.integrity) ||
    typeof result.executionId !== 'string' || result.executionId.length !== 43 ||
    !/^psyche-execution:[0-7][0-9A-HJKMNP-TV-Z]{25}$/u.test(result.executionId)) return;
  const first: unknown = result.workers[0];
  const second: unknown = result.workers[1];
  if (!object(first) || !object(second) || !pinDigest(first.entryDigest) || !pinDigest(second.entryDigest) ||
    first.entryDigest === second.entryDigest) return;
  const { executionId } = result;
  const { producerInstance, attemptId, invocationKey, requestDigest, bindingDigest, profile } = invocation;
  const linked = { producerInstance, attemptId, invocationKey, requestDigest };
  const invocationDigest = invocation.integrity.value;
  const assignment = (index: 0 | 1, dependency: string | null) => digest({
    ...linked, profile, bindingDigest, executionId, invocationDigest, worker: descriptor.workers[index], dependency,
  });
  const outputDigest = 'sha256:' + createHash('sha256').update(descriptor.text).digest('hex');
  const mismatch = outputDigest !== descriptor.expectedDigest;
  const outcome = mismatch ? 'failed' : 'succeeded';
  const digestWorker = {
    profile: WORKER_PROFILE, role: 'digest', outcome: 'succeeded', outputDigest,
    assignmentDigest: assignment(0, null), entryDigest: first.entryDigest,
  };
  const assignmentDigest = assignment(1, digest(digestWorker));
  const verifier = {
    profile: WORKER_PROFILE, role: 'verifier', outcome, assignmentDigest, entryDigest: second.entryDigest,
    predecessorDigest: outputDigest,
    ...(mismatch ? { failure: {
      code: 'expectation_mismatch', expectedDigest: descriptor.expectedDigest, observedDigest: outputDigest,
    } } : { outputDigest }),
  };
  const aggregate = {
    ...linked, profile: 'psyche.automation.two-lane-result.v2', executionId, outputDigest, outcome, workers: [digestWorker, verifier],
    ...(mismatch ? { failedDependency: { role: 'verifier', assignmentDigest } } : {}),
  };
  if (same(aggregate, result)) return mismatch ? 'expectation_mismatch' : 'succeeded';
}
