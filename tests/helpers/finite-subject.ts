import { createHash } from 'node:crypto';

export const subjectAction = 'coven.automations.psyche.finite.subject.v1';
export const subjectSelection = {
  automationId: 'sample.1', expectedRevision: 3, expectedReference: 'registration:v1:' + '4'.repeat(64),
};

const root = 'e'.repeat(32);
const digest = (v: unknown) => 'sha256:' + createHash('sha256').update(JSON.stringify(v, (_k, value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([k], [l]) => k < l ? -1 : k > l ? 1 : 0)) : value)).digest('hex');

// Use independent fixture hashing. Tests can keep both pins consistent while changing a field.
export function subjectRecord(dispatchFields: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) {
  const profile = 'psyche.finite-subject.v1';
  const dispatch = {
    automation: subjectSelection.automationId, revision: subjectSelection.expectedRevision, definition: digest('definition'),
    principal: 'principal:coven-local-owner:' + 'a'.repeat(32), proof: 'owner-grant:' + 'b'.repeat(64),
    root: 'familiar:' + root, identity: 'familiar-revision:' + root + ':1', declaration: digest('declaration'),
    audience: 'psyche.automation.v1', policy: 'familiar-freshness:v1', ceiling: 300, ...dispatchFields,
  };
  const subject = { dispatch, generation: 3, restrictions: digest('restrictions'), bundle: digest('bundle'), ...fields };
  const principal = digest([dispatch.audience, {
    principalId: dispatch.principal, authorizationProofRef: dispatch.proof, authenticationState: 'authenticated',
  }]);
  return {
    profile, status: 'observed', reference: subjectSelection.expectedReference, principal,
    familiar: digest([profile, subject]), checker: digest('enrollment'), subject,
  };
}

export function subjectEnvelope(result: unknown = subjectRecord()) {
  return { ok: true, action: subjectAction, accepted: true, status: 'completed', result };
}
