import type { CovenFiniteRegistrationInspection, CovenFiniteRegistrationSelection } from '@opencoven/coven-client';

export const inspectAction = 'coven.automations.psyche.finite.inspect.v1';
export const selection = { automationId: 'private-routine', expectedRevision: 4 } satisfies CovenFiniteRegistrationSelection;

export const inspection = {
  automationId: selection.automationId, definitionRevision: 4, acceptedDefinitionRevision: 3, revision: 2,
  fingerprint: 'sha256:' + 'a'.repeat(64), previous: 'sha256:' + 'b'.repeat(64),
  at: '2026-12-15T18:00:03.000Z', startsAt: '2026-12-15T18:00:01.000Z',
  expiresAt: '2026-12-15T19:00:00.000Z', observedAt: '2026-12-15T18:15:00.000Z',
  status: 'blocked',
  checks: { limit: 3, spent: 2, remaining: 1 }, repairs: { limit: 0, spent: 0, remaining: 0 }, checksWithoutSettlement: 1,
  criteria: 'sha256:' + 'c'.repeat(64), scope: 'sha256:' + 'd'.repeat(64),
  triggers: 'sha256:' + 'e'.repeat(64), checker: 'sha256:' + 'f'.repeat(64),
  freshnessSeconds: 600, response: 'Propose',
} satisfies CovenFiniteRegistrationInspection;

export function envelope(result: unknown = inspection) {
  return { ok: true, accepted: true, action: inspectAction, status: 'completed', result };
}
