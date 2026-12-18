import { canonicalAutomationJson, snapshotAutomationJson } from './automations-canonical-json.js';
import { exact } from './automations-psyche-authority.js';
import {
  authentic, checkExpectation, checkHistory, type CovenPsycheCheckExpectation, type CovenPsycheCheckHistory,
} from './automations-psyche-check.js';
import { digest, pinDigest } from './automations-psyche-outcome.js';
import { integer, object } from './automations-read-validation.js';
import { parsePolicyJson } from './policy-json.js';

export const REPORT_LOOKUP = 'coven.automations.psyche.report.lookup.v1';
export const REPORT_PROFILE = 'coven.psyche.disposable-report.v1';

export interface CovenPsycheReportRequest {
  readonly action: typeof REPORT_LOOKUP;
  readonly profile: typeof REPORT_PROFILE;
  readonly adoptionKey: string;
  readonly expectedFingerprint: string;
}

/** Original check bindings plus the independently retained finite agreement selection. */
export interface CovenPsycheReportExpectation extends CovenPsycheCheckExpectation {
  readonly expectedFingerprint: string;
  readonly expectedAgreementRevision: number;
}

/** The source digest covers what the owner sampled. The reporter's dependency claim is unverified. */
export type CovenPsycheReportHistory = CovenPsycheCheckHistory & {
  readonly fingerprint: string;
  readonly agreementRevision: number;
  readonly reportRevision: number;
  readonly sourceDigest: string;
  readonly reportedDependencies: string;
};

export function reportExpectation(value: unknown): CovenPsycheReportExpectation | undefined {
  const owned = snapshotAutomationJson(value);
  if (!object(owned)) return;
  const { expectedFingerprint, expectedAgreementRevision, ...admission } = owned;
  if (!pinDigest(expectedFingerprint) || !integer(expectedAgreementRevision, 1, 32)) return;
  const original = checkExpectation(admission);
  if (original) return { ...original, expectedFingerprint, expectedAgreementRevision };
}

// Count the root outcome at depth zero, including scalar leaves in the 16-level limit.
function bounded(value: unknown, depth = 0): boolean {
  return depth < 16 && (value === null || typeof value !== 'object' ||
    Object.values(value).every((child: unknown) => bounded(child, depth + 1)));
}

function matchesSource(packet: unknown, dependencies: string, revision: number, sourceDigest: string): boolean {
  if (!object(packet) || !object(packet.request) || typeof packet.request.text !== 'string') return false;
  const text = packet.request.text;
  const outcome = snapshotAutomationJson(parsePolicyJson(Buffer.from(text), 4_096, true));
  if (!object(outcome) || Object.keys(outcome).length === 0 || !bounded(outcome) ||
    canonicalAutomationJson(outcome) !== text) return false;
  const source = { dependencies, outcome, revision };
  return Buffer.byteLength(canonicalAutomationJson(source)) <= 4_096 && digest(source) === sourceDigest;
}

export function reportHistory(
  status: number, value: Record<string, unknown>, expected: CovenPsycheReportExpectation,
): CovenPsycheReportHistory | 'not_found' | 'authority_required' | undefined {
  if (status !== 200) {
    const failure = checkHistory(status, value, expected);
    return typeof failure === 'string' ? failure : undefined;
  }
  const { result } = value;
  if (!object(result) || !exact(result, ['packet', 'receipt', 'reportEvidence'])) return;
  const { packet, receipt, reportEvidence: proof } = result;
  // Reuse the complete original verifier without extending the v2 action's closed response.
  const check = checkHistory(status, { ...value, result: { packet, receipt } }, expected);
  if (!check || typeof check === 'string' || !object(proof) || !exact(proof, [
    'profile', 'agreement', 'agreementRevision', 'packetDigest', 'sourceDigest',
    'dependencies', 'revision', 'integrity', 'authentication',
  ]) || proof.profile !== REPORT_PROFILE || proof.agreement !== expected.expectedFingerprint ||
    proof.agreementRevision !== expected.expectedAgreementRevision || proof.packetDigest !== expected.expectedPacketDigest ||
    !pinDigest(proof.sourceDigest) || !pinDigest(proof.dependencies) || !integer(proof.revision, 1)) return;
  try {
    if (!authentic(proof, 'coven-psyche-disposable-report', expected.pin) ||
      !matchesSource(packet, proof.dependencies, proof.revision, proof.sourceDigest)) return;
  } catch {
    // Keep the private observation and signature out of public errors.
    return;
  }
  return Object.freeze({
    ...check, fingerprint: expected.expectedFingerprint, agreementRevision: expected.expectedAgreementRevision,
    reportRevision: proof.revision, sourceDigest: proof.sourceDigest, reportedDependencies: proof.dependencies,
  });
}
