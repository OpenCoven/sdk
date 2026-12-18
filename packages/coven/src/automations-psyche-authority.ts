import { isDeepStrictEqual as same } from 'node:util';

import { reference } from './automations-psyche-outcome.js';
import { integer, object } from './automations-read-validation.js';

export function opaqueId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 256 && /^[A-Za-z][A-Za-z0-9._:@-]*$/u.test(value);
}

function digestRef(value: unknown): boolean {
  return object(value) && typeof value.value === 'string' && /^[0-9a-f]{64}$/u.test(value.value) &&
    same(value, reference(value.value));
}

export function instant(value: unknown): value is string {
  return typeof value === 'string' && value.length === 24 && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
}

export function exact(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

const NO_APPROVAL = {
  requirement: 'not_required', consumption: { state: 'not_required' },
  scopeDigest: null, use: null, expiresAt: null, evidence: null,
};
const PRIVACY = {
  classification: 'operational', retention: 'authority_evidence_90d',
  redactionStatus: 'not_required', sensitiveMaterialIncluded: false,
};

// Only the owner-local scheduled binding emitted by Coven's trusted_authority producer.
function envelope(binding: Record<string, unknown>): boolean {
  const { base, versions, contextProjection: context, producer, principal, threads } = binding;
  return same(binding.approval, NO_APPROVAL) && same(binding.privacy, PRIVACY) &&
    object(base) && typeof base.attemptId === 'string' && binding.bindingId === 'binding:' + base.attemptId &&
    digestRef(base.definitionDigest) && typeof base.occurrenceKey === 'string' && base.occurrenceKey.length <= 320 &&
    /^[A-Za-z0-9][A-Za-z0-9._@:-]*$/u.test(base.occurrenceKey) &&
    object(versions) && Object.keys(versions).length === 6 &&
    versions.baseProfile === 'coven.automations.v1' && versions.authorityProfile === binding.profile &&
    versions.familiarProfile === 'familiar.embodiment_binding.v1' && versions.threadsProfile === 'automation-authority/1.0.0' &&
    versions.policyVersion === 'coven-runtime-authority-policy:v1' && digestRef(versions.policyDigest) &&
    object(context) && Object.keys(context).length === 4 && opaqueId(context.projectId) && opaqueId(context.workspaceId) &&
    same(context.contextProjectionIds, []) && same(context.memoryProjectionIds, []) &&
    object(producer) && Object.keys(producer).length === 3 && typeof producer.implementationVersion === 'string' &&
    producer.implementationVersion.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9.+_-]*$/u.test(producer.implementationVersion) &&
    object(principal) && Object.keys(principal).length === 3 && principal.authenticationState === 'authenticated' &&
    typeof principal.authorizationProofRef === 'string' && /^owner-grant:[0-9a-f]{64}$/u.test(principal.authorizationProofRef) &&
    object(threads) && Object.keys(threads).length === 4 &&
    opaqueId(threads.protectedSurfaceManifestId) && digestRef(threads.protectedSurfaceManifestDigest);
}

// Verify only the original decision-time conditions, without extrapolating permission to the present.
export function originalGrant(binding: Record<string, unknown>, decision: string): boolean {
  const { authorization, familiar, threads } = binding;
  if (!envelope(binding) || !object(authorization) || Object.keys(authorization).length !== 14 ||
    authorization.operation !== 'automation.dispatch.scheduled' || authorization.outcome !== 'permit' ||
    authorization.replayState !== 'fresh' || !opaqueId(authorization.requestId) || !digestRef(authorization.requestDigest) ||
    !opaqueId(authorization.nonce) || !opaqueId(authorization.consumptionSnapshotId) ||
    !digestRef(authorization.consumptionSnapshotDigest) || !integer(authorization.consumptionStoreRevision, 1) ||
    !object(threads) || !opaqueId(authorization.decisionId) || threads.decisionId !== authorization.decisionId ||
    !digestRef(authorization.decisionDigest) || !same(threads.decisionDigest, authorization.decisionDigest) ||
    !object(familiar) || Object.keys(familiar).length !== 12 || familiar.statusAtDecision !== 'active' ||
    !opaqueId(familiar.familiarRootId) || !opaqueId(familiar.identityRevisionId) || !opaqueId(familiar.embodimentBindingId) ||
    !opaqueId(familiar.freshnessPolicyVersion) || !digestRef(familiar.embodimentDigest) || !digestRef(familiar.declarationDigest)) return false;
  const { validTime, verifiedAt, freshnessBoundSeconds, revocation, retirement } = familiar;
  const { issuedAt, validFrom, validUntil } = authorization;
  return instant(issuedAt) && instant(validFrom) && instant(validUntil) && issuedAt <= validFrom &&
    validFrom <= decision && decision < validUntil && object(validTime) && Object.keys(validTime).length === 2 &&
    instant(validTime.notBefore) && validTime.notBefore <= decision && instant(validTime.notAfter) && decision < validTime.notAfter &&
    instant(verifiedAt) && verifiedAt <= decision && integer(freshnessBoundSeconds, 1, 300) &&
    Date.parse(decision) - Date.parse(verifiedAt) <= freshnessBoundSeconds * 1_000 &&
    object(revocation) && Object.keys(revocation).length === 2 &&
    revocation.state === 'not_revoked' && instant(revocation.checkedAt) && revocation.checkedAt <= decision &&
    object(retirement) && Object.keys(retirement).length === 2 &&
    retirement.state === 'not_retired' && instant(retirement.checkedAt) && retirement.checkedAt <= decision;
}
